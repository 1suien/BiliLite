<script setup lang="ts">
/**
 * 设置页：外观 / 播放 / 数据 / 提醒 / 关于
 * 还原自 SettingsView-oeXwRCVu.js（scope data-v-77fffa58）
 *
 * 本机定制：安卓上「数据」区不显示备份目录（导出位置由系统「保存到」面板决定）；
 * 0.4.14 新增「提醒」区：测试通知 / 通知设置，排查系统通知不响。
 */
import { computed, onMounted, onUnmounted, ref } from 'vue'
import Icon from '@/components/Icon.vue'
import { bili } from '@/bridge'
import { db } from '@/db'
import { ACCENTS, useSettingsStore } from '@/stores/settings'
import { nativeNotifySupported, openReminderChannelSettings, testReminderNotification } from '@/bridge/notify'
import { useAuthStore } from '@/stores/auth'
import { useLearnStore } from '@/stores/learn'
import { RELEASE_PAGE, useUpdateStore } from '@/stores/update'
import { useUiStore } from '@/stores/ui'
import { applyBackup, applyBackupPrefs, collectBackup, describeBackup, normalizePayload } from '@/utils/backup'
import { withTimeout } from '@/utils/withTimeout'
import {
  backupFileName,
  listPublicCopies,
  listSnapshots,
  readSnapshot,
  restoreSnapshot,
  SNAP_REASON_LABELS,
  takeSnapshot,
  writePublicCopy,
  type PublicCopyInfo,
  type SnapshotInfo,
} from '@/utils/snapshots'

/**
 * 清晰度映射（还原自 quality-gN7BsY4u.js）。
 * 播放器另有一份同样的表，本页只用它画「默认清晰度」按钮，故就近定义。
 */
const QUALITY_LABELS: Record<number, string> = {
  6: '240P',
  16: '360P',
  32: '480P',
  64: '720P',
  74: '720P60',
  80: '1080P',
  100: '智能修复',
  112: '1080P+',
  116: '1080P60',
  120: '4K',
  125: 'HDR',
  126: '杜比视界',
  127: '8K',
}
/** 从高到低的展示顺序 */
const QUALITY_ORDER = [127, 126, 125, 120, 116, 112, 100, 80, 74, 64, 32, 16, 6]

const settings = useSettingsStore()
const ui = useUiStore()
const auth = useAuthStore()
const learn = useLearnStore()

/** 设置对象（原实现里是 n.settings） */
const conf = computed(() => settings.settings)

/** 正在写备份 */
const busy = ref(false)

/** 本机构建版本兜底（真实版本号以桥上报为准，见 dataVersion） */
const DATA_VERSION = '0.4.117'

/** 数据概览：各表条数与总条数（进页面时刷新） */
const overview = ref<{ rows: { label: string; count: number }[]; total: number } | null>(null)

async function loadOverview() {
  try {
    const payload = await collectBackup({ version: dataVersion.value })
    const rows = Object.entries(payload.meta.counts)
      .filter(([, n]) => n > 0)
      .map(([name, count]) => ({
        label:
          (
            {
              progress: '进度',
              daily: '每日时长',
              notes: '笔记',
              shelf: '清单',
              focus: '专注',
              habits: '习惯',
              habitLogs: '习惯记录',
              collect: '收藏',
              books: '书籍',
              marks: '标记',
              locals: '本地视频',
            } as Record<string, string>
          )[name] || name,
        count,
      }))
    const total = rows.reduce((sum, r) => sum + r.count, 0)
    overview.value = { rows, total }
  } catch {
    overview.value = null
  }
}
/** 桥上报的版本号 */
const version = ref('')
const dataVersion = computed(() => version.value || DATA_VERSION)

/** 本机快照（自动 / 手动 / 导入前 / 恢复前）与「下载/BiliLite」里的自动副本列表 */
const snaps = ref<SnapshotInfo[]>([])
const publicCopies = ref<PublicCopyInfo[]>([])
const snapBusy = ref(false)
const snapBusyId = ref('')

/** 导入确认弹层（先预览每类条数，再选合并 / 覆盖） */
const importState = ref<{
  name: string
  payload: any
  rows: { label: string; count: number }[]
  total: number
  prefs: string[]
} | null>(null)
const importMode = ref<'merge' | 'replace'>('merge')

function snapTime(at: number) {
  const d = new Date(at)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

function snapSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

async function loadSnaps() {
  try {
    snaps.value = await listSnapshots()
  } catch {
    snaps.value = []
  }
  try {
    publicCopies.value = await listPublicCopies()
  } catch {
    publicCopies.value = []
  }
}

/** 手动拍一份本机快照（0.4.105 起不自动备份，也不自动写下载目录副本） */
async function snapshotNow() {
  if (snapBusy.value) return
  snapBusy.value = true
  try {
    const info = await takeSnapshot('manual')
    if (!info) {
      ui.err('还没有可备份的数据：先看几段视频 / 记点笔记再来')
      return
    }
    ui.ok(`已备份 ${info.total} 条数据：${snapTime(info.at)} · ${snapSize(info.bytes)}`)
    await loadSnaps()
  } catch (e: any) {
    ui.err(e.message || '备份失败')
  } finally {
    snapBusy.value = false
  }
}

/** 用一份本机快照恢复（覆盖模式；0.4.105 起不会自动预拍当前数据） */
async function restoreFromSnapshot(s: SnapshotInfo) {
  if (snapBusy.value) return
  const yes = await ui.confirm(
    '恢复这份备份？',
    `${snapTime(s.at)} · ${SNAP_REASON_LABELS[s.reason] || s.reason} · ${s.total} 条（${snapSize(s.bytes)}）\n\n会把当前全部数据与设置整体替换成这份快照；不会自动备份当前数据，如需保留请先点「立即备份」。`,
    '恢复',
  )
  if (!yes) return
  snapBusy.value = true
  snapBusyId.value = s.name
  try {
    const payload = await readSnapshot(s.name)
    if (!payload) {
      ui.err('这份快照读不出来（文件可能损坏）')
      return
    }
    const res = await restoreSnapshot(s.name)
    // 快照里的设置（主题/强调色/备份开关等）也要写回：restoreSnapshot 只负责算出补丁
    if (res && Object.keys(res.settingsPatch || {}).length) {
      await settings.patch(res.settingsPatch).catch(() => {})
    }
    await learn.init(true).catch(() => {})
    ui.ok(`已恢复到 ${snapTime(s.at)} 的备份（${res ? res.total : s.total} 条）`)
    setTimeout(() => location.reload(), 900)
  } catch (e: any) {
    ui.err(e.message || '恢复失败')
  } finally {
    snapBusy.value = false
    snapBusyId.value = ''
  }
}
/** 软件内更新（0.4.66） */
const upd = useUpdateStore()
const sourceInput = ref(upd.source)

/** 开屏展示时机（本机 0.4.69） */
const SPLASH_MODES = [
  { key: 'every', label: '每次进入' },
  { key: 'cold', label: '仅冷启动' },
  { key: 'off', label: '关闭' },
] as const

/** 强调色预设列表：{ key, label, dark, light } */
const accentList = Object.keys(ACCENTS).map((key) => ({ key, ...ACCENTS[key] }))

/** 可选清晰度（只保留有中文名的） */
const qualityList = computed(() =>
  QUALITY_ORDER.filter((qn) => QUALITY_LABELS[qn]).map((qn) => ({ qn, label: QUALITY_LABELS[qn] })),
)

/** 取该强调色在当前主题下的色值 */
function accentColorOf(item: { dark: string; light: string }) {
  return conf.value.theme === 'light' ? item.light : item.dark
}

/** 色块上的勾/文字该用黑还是白（亮度阈值 0.6） */
function fgOn(color: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(color)
  if (!m) return '#ffffff'
  const v = parseInt(m[1], 16)
  const luma =
    (0.299 * ((v >> 16) & 255) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255)) / 255
  return luma > 0.6 ? '#0a0a0b' : '#ffffff'
}

/** 当前强调色（自定义 hex 或预设色） */
const accentValue = computed(() => {
  const raw = String(conf.value.accent || 'mono')
  if (/^#[0-9a-f]{6}$/i.test(raw)) return raw.toLowerCase()
  const item = ACCENTS[raw] || ACCENTS.mono
  return conf.value.theme === 'light' ? item.light : item.dark
})

/** 当前强调色是不是自定义 hex */
const isCustomAccent = computed(() => /^#[0-9a-f]{6}$/i.test(String(conf.value.accent || '')))

/** 手填色值：不合法就还原输入框并提示 */
function onAccentInput(e: Event) {
  const el = e.target as HTMLInputElement
  const val = String(el.value || '').trim()
  if (!/^#[0-9a-f]{6}$/i.test(val)) {
    el.value = accentValue.value
    ui.err('请填 6 位十六进制色值，例如 #7fd68a')
    return
  }
  settings.patch({ accent: val.toLowerCase() })
}

function setTheme(theme: 'dark' | 'light') {
  settings.patch({ theme })
}

/** 音量滑杆（0~1） */
function onVolumeInput(e: Event) {
  settings.patch({ playerVolume: Number((e.target as HTMLInputElement).value) })
}

/** 选备份目录 */
async function pickBackupDir() {
  try {
    const dir = await bili.sys.pickFile()
    if (!dir) return
    settings.patch({ backupPath: dir })
    ui.ok('备份目录已设置')
  } catch (e: any) {
    ui.err(e.message)
  }
}

/** 导出 JSON 备份：进度 / 每日时长 / 笔记 / 清单 */
async function exportBackup() {
  // 本机构建 0.4.13：安卓上没有「备份目录」这个概念（0.4.6 起那整行已隐藏），
  // 导出位置由 bridge/android.ts 的 backup:write 决定（Documents，失败退 Cache），
  // 再弹系统「保存到」面板让用户自己选，所以这里不能拿 backupPath 做前置检查。
  if (!isAndroid.value && !conf.value.backupPath) {
    ui.err('请先选择备份目录')
    return
  }
  busy.value = true
  // 0.4.106：按阶段记录进度/失败原因——无论哪一步失败或超时，都要让按钮恢复可点并说清卡在哪
  let stage = '打包数据'
  try {
    // 本机 0.4.104：全量备份（全部表 + 设置 + 番茄，不含登录态与本地视频文件本体）
    const ver = dataVersion.value
    const payload = await collectBackup({
      version: ver,
      settings: conf.value as any,
      user: auth.loggedIn ? { mid: auth.user.mid, uname: auth.user.uname } : null,
    })
    const name = backupFileName(ver)
    const text = JSON.stringify(payload, null, 2)
    let path = ''
    if (isAndroid.value) {
      stage = '写入「下载/BiliLite」'
      // 安卓：优先写到系统「下载/BiliLite/」（MediaStore，文件管理 / WPS / 网盘都能看到）；
      // 写不进/超时会返回 null，下面自动回退到「存 App 缓存 + 弹系统保存到面板」
      const pub = await writePublicCopy(text, ver)
      if (pub) path = pub.path + '（文件管理 → 下载 → BiliLite 里能看到）'
    }
    if (!path) {
      stage = '写入备份文件'
      // 0.4.106：这一路（Filesystem + Share 面板）同样不能让按钮无限等
      path = await withTimeout(
        bili.backup.write(conf.value.backupPath || 'documents', name, text),
        9000,
        '写入备份文件',
      )
    }
    ui.ok('已写入：' + path)
    loadSnaps()
  } catch (e: any) {
    ui.err('导出失败（' + stage + '）：' + String((e && e.message) || e || '未知错误'))
  } finally {
    busy.value = false
  }
}

/** 在文件管理器里打开备份目录 */
function openBackupDir() {
  if (!conf.value.backupPath) {
    ui.err('还没有选择备份目录')
    return
  }
  bili.sys.revealPath(conf.value.backupPath).catch((e: any) => ui.err(e.message))
}

/** 是否安卓：安卓没有真正的目录选择，导出位置由系统「保存到」面板决定 */
const isAndroid = computed(() => bili.platform === 'android')

/** 导入备份用的隐藏 file input 与进度标记 */
const importEl = ref<HTMLInputElement | null>(null)
const importing = ref(false)

function pickImportFile() {
  importEl.value?.click()
}

/**
 * 把备份数据合并进本地库。
 * 合并规则：进度同 key 取 updatedAt 较新、每日时长同一天取较大值、清单同 bvid 取较新、笔记按 bvid+cid+at+text 去重补齐。
 */
async function mergeBackup(payload: any) {
  const added = { progress: 0, daily: 0, notes: 0, shelf: 0 }

  if (Array.isArray(payload.progress)) {
    for (const row of payload.progress) {
      if (!row || !row.key || !row.bvid) continue
      const key = String(row.key)
      const old = await db.progress.get(key)
      if (!old || (Number(row.updatedAt) || 0) > (Number(old.updatedAt) || 0)) {
        await db.progress.put({ ...row, key })
        added.progress++
      }
    }
  }

  if (Array.isArray(payload.daily)) {
    for (const row of payload.daily) {
      if (!row || !row.date) continue
      const date = String(row.date)
      const old = await db.daily.get(date)
      const next = {
        date,
        seconds: Math.max(Number(old?.seconds) || 0, Number(row.seconds) || 0),
        videos: Math.max(Number(old?.videos) || 0, Number(row.videos) || 0),
      }
      if (!old || next.seconds !== old.seconds || next.videos !== old.videos) {
        await db.daily.put(next)
        added.daily++
      }
    }
  }

  if (Array.isArray(payload.shelf)) {
    for (const row of payload.shelf) {
      if (!row || !row.bvid) continue
      const bvid = String(row.bvid)
      const old = await db.shelf.get(bvid)
      if (!old || (Number(row.at) || 0) >= (Number(old.at) || 0)) {
        await db.shelf.put({ ...row, bvid })
        added.shelf++
      }
    }
  }

  if (Array.isArray(payload.notes)) {
    const exist = await db.notes.toArray()
    const seen = new Set(
      exist.map(
        (n) => `${n.bvid}|${Number(n.cid) || 0}|${Number(n.at) || 0}|${String(n.text || '')}`,
      ),
    )
    for (const row of payload.notes) {
      if (!row || !row.bvid) continue
      const bvid = String(row.bvid)
      const cid = Number(row.cid) || 0
      const at = Number(row.at) || Date.now()
      const stamp = `${bvid}|${cid}|${at}|${String(row.text || '')}`
      if (seen.has(stamp)) continue
      await db.notes.add({ ...row, bvid, cid, at })
      seen.add(stamp)
      added.notes++
    }
  }

  return added
}

/** 选一份导出的 JSON 备份 → 确认 → 合并恢复 */
async function onImportFile(e: Event) {
  const el = e.target as HTMLInputElement
  const file = el.files && el.files[0]
  el.value = ''
  if (!file) return
  if (!/\.json$/i.test(file.name)) return ui.err('请选择 .json 备份文件')
  if (file.size > 32 * 1024 * 1024) return ui.err('备份文件太大（上限 32MB）')

  let payload: any
  try {
    payload = JSON.parse(await file.text())
  } catch {
    return ui.err('备份文件不是合法 JSON')
  }
  if (!payload || payload.app !== 'study-bili') {
    return ui.err('这不是 BiliLite 的学习数据备份（缺少 app 标记）')
  }
  const desc = describeBackup(payload)
  if (!desc.hasData) return ui.err('备份文件里没有可恢复的数据')

  importMode.value = 'merge'
  importState.value = {
    name: file.name,
    payload,
    rows: desc.rows.map((r) => ({ label: r.label, count: r.count })),
    total: desc.total,
    prefs: desc.prefs,
  }
}

/** 关闭导入弹层 */
function closeImport() {
  if (importing.value) return
  importState.value = null
}

/** 按所选模式执行导入（合并 = 保留本机较新数据、设置不被覆盖；覆盖 = 全部换成备份里的） */
async function doImport() {
  const st = importState.value
  if (!st || importing.value) return
  const mode = importMode.value
  importing.value = true
  try {
    // 弹层里的 payload 被 Vue 包成了响应式代理：IndexedDB 的 structured clone 不认 Proxy，
    // 解包失败会报「could not be cloned」→ 这里先转成纯对象再交给备份逻辑
    const payload = JSON.parse(JSON.stringify(st.payload))
    const res = await applyBackup(payload, mode)
    const prefsRes = applyBackupPrefs(payload, mode, conf.value as any)
    if (Object.keys(prefsRes.settingsPatch).length) {
      await settings.patch(prefsRes.settingsPatch).catch(() => {})
    }
    const labelOf: Record<string, string> = {
      progress: '进度',
      daily: '每日时长',
      notes: '笔记',
      shelf: '清单',
      focus: '专注',
      habits: '习惯',
      habitLogs: '习惯记录',
      collect: '收藏',
      books: '书籍',
      noteFolders: '笔记文件夹',
      noteDocs: '独立笔记',
      quoteFavs: '名句收藏',
      locals: '本地视频',
      marks: '视频标记',
      subs: '本地字幕',
      checkins: '打卡记录',
      upTime: '追更进度',
      ups: '关注 UP',
      upgroups: 'UP 分组',
      collectfolders: '收藏夹',
      bookmarks: '书签',
      highlights: '划线',
    }
    const parts = Object.entries(res.added).map(([name, n]) => `${labelOf[name] || name} +${n}`)
    const prefPart = prefsRes.keys.length ? `设置（${prefsRes.keys.join(' / ')}）` : ''
    // 强制重读缓存，再刷新页面让专注/习惯都按新数据重画
    await learn.init(true).catch(() => {})
    ui.ok(
      mode === 'replace'
        ? `已按备份覆盖：${parts.length ? parts.join(' · ') : `共替换 ${res.total} 条`}${prefPart ? ' · ' + prefPart : ''}`
        : parts.length
          ? `已合并：${parts.join(' · ')}${prefPart ? ' · ' + prefPart : ''}`
          : `已导入：没有新增记录（${st.total} 条已在本地）`,
    )
    importState.value = null
    const changed = res.total > 0 || Object.keys(prefsRes.settingsPatch).length > 0 || mode === 'replace'
    if (changed) setTimeout(() => location.reload(), 900)
  } catch (err: any) {
    ui.err(err.message || '恢复失败')
  } finally {
    importing.value = false
  }
}

/** 立刻发一条系统通知，验证「弹不弹 / 响不响」 */
const notifyBusy = ref(false)
async function testNotify() {
  if (notifyBusy.value) return
  notifyBusy.value = true
  try {
    const res = await testReminderNotification()
    if (res.ok) ui.ok('已发一条测试通知：切到桌面/锁屏看看弹不弹、响不响')
    else if (res.error === 'unsupported') ui.err('测试通知只在安卓 APK 里生效（浏览器预览没有系统通知）')
    else if (res.error === 'denied') ui.err('通知权限被拒绝了：去系统设置里给 BiliLite 打开通知')
    else ui.err('发测试通知失败：' + (res.error || '未知原因'))
  } finally {
    notifyBusy.value = false
  }
}

/** 跳到系统里这条「到点提醒」通道的设置页（Android 8+） */
async function openNotifySettings() {
  if (!nativeNotifySupported()) {
    ui.err('通知设置只在安卓 APK 里可用')
    return
  }
  const res = await openReminderChannelSettings()
  if (!res.ok) ui.err('打不开系统通知设置，请到「系统设置 → 应用 → BiliLite → 通知」里手动调整')
}

/** 恢复默认设置（只重置播放/外观，不动学习数据） */
function resetSettings() {
  ui.confirm('恢复默认设置？', '播放、外观设置会回到初始值，学习数据不受影响。').then((yes) => {
    if (!yes) return
    settings.patch({
      theme: 'dark',
      accent: 'mono',
      defaultQuality: 80,
      autoNext: true,
      seekStep: 5,
      playerVolume: 0.8,
      hideDanmakuArea: true,
      autoMark: true,
      autoCheckin: true,
      exitMini: true,
      playerEngine: 'auto',
    })
    ui.ok('已恢复默认设置')
  })
}

/** 手动检查更新 */
async function manualCheck() {
  const has = await upd.check(true)
  if (has) ui.toast(`发现新版本 ${upd.latest?.versionName || ''}`, 'info', 3000)
  else if (upd.error) ui.err(upd.error)
  else ui.ok('已是最新版本')
}

function saveSource() {
  upd.saveSource(sourceInput.value)
  sourceInput.value = upd.source
  ui.ok('更新地址已保存')
}

const onBackupChanged = () => {
  void loadSnaps()
}

onMounted(() => {
  window.addEventListener('bili:backup-changed', onBackupChanged)
  void loadOverview()
  void loadSnaps()
  upd.loadCurrent().catch(() => {})
  sourceInput.value = upd.source
  settings.init()
  learn.init().catch(() => {})
  // 版本号来自数据桥
  bili
    .ping()
    .then((res) => {
      if (res && res.version) version.value = String(res.version)
    })
    .catch(() => {})
})
onUnmounted(() => {
  window.removeEventListener('bili:backup-changed', onBackupChanged)
})
</script>

<template>
  <div>
    <div class="page-head">
      <h1>设置</h1>
      <p>全部设置保存在本机，卸载前建议在「数据」里导出一份。</p>
    </div>

    <section class="panel" style="margin-bottom: 16px">
      <h2 class="sec">外观</h2>
      <div class="field">
        <label>主题</label>
        <div class="row" style="gap: 8px">
          <button class="chip" :class="{ on: conf.theme === 'dark' }" @click="setTheme('dark')">
            <Icon name="moon" :size="13" /> 深色
          </button>
          <button class="chip" :class="{ on: conf.theme === 'light' }" @click="setTheme('light')">
            <Icon name="sun" :size="13" /> 浅色
          </button>
        </div>
      </div>
      <div class="field">
        <label>强调色</label>
        <div class="row" style="gap: 8px; flex-wrap: wrap">
          <button
            v-for="a in accentList"
            :key="a.key"
            class="swatch"
            :class="{ on: conf.accent === a.key }"
            :style="{ background: accentColorOf(a), color: fgOn(accentColorOf(a)) }"
            :title="a.label + ' · ' + accentColorOf(a)"
            :aria-label="a.label"
            @click="settings.patch({ accent: a.key })"
          >
            <Icon v-if="conf.accent === a.key" name="check" :size="15" />
          </button>
          <input
            class="input mono accent-hex"
            :class="{ custom: isCustomAccent }"
            :value="accentValue"
            :title="isCustomAccent ? '自定义色值' : '当前预设：' + conf.accent"
            placeholder="#rrggbb"
            aria-label="自定义强调色"
            @change="onAccentInput"
          />
        </div>
        <p class="hint">
          点色板换预设；也可以直接填 6 位十六进制色值（如 #7fd68a）改成自定义色。
        </p>
      </div>
      <div class="field">
        <label>开屏展示</label>
        <div class="row" style="gap: 8px; flex-wrap: wrap">
          <button
            v-for="m in SPLASH_MODES"
            :key="m.key"
            class="chip"
            :class="{ on: (conf.splashMode || 'every') === m.key }"
            @click="settings.patch({ splashMode: m.key })"
          >
            {{ m.label }}
          </button>
        </div>
        <p class="hint">
          开屏是最少 2 秒的那张「It's never too late to learn」，点击/按键可跳过；「每次进入」在从后台回来（离开 ≥ 60 秒）时也会展示。
        </p>
      </div>
    </section>

    <section class="panel" style="margin-bottom: 16px">
      <h2 class="sec">播放</h2>
      <div class="field">
        <label>默认清晰度</label>
        <div class="row" style="gap: 8px; flex-wrap: wrap">
          <button
            v-for="q in qualityList"
            :key="q.qn"
            class="chip"
            :class="{ on: conf.defaultQuality === q.qn }"
            @click="settings.patch({ defaultQuality: q.qn })"
          >
            {{ q.label }}
          </button>
        </div>
        <p class="hint">未登录时 B 站只给到 360P，登录后可用 1080P；4K / HDR 需要大会员。</p>
      </div>
      <div class="field">
        <label>自动连播下一 P</label>
        <button class="chip" :class="{ on: conf.autoNext }" @click="settings.patch({ autoNext: !conf.autoNext })">
          {{ conf.autoNext ? '已开启' : '已关闭' }}
        </button>
      </div>
      <div class="field">
        <label>退出播放页缩成小圆</label>
        <button
          class="chip"
          data-exit-mini
          :class="{ on: conf.exitMini !== false }"
          @click="settings.patch({ exitMini: conf.exitMini === false })"
        >
          {{ conf.exitMini === false ? '已关闭' : '已开启' }}
        </button>
        <p class="hint">
          开启：离开播放页时视频缩成右下角小圆并暂停，点小圆回来继续看；关闭：直接退出播放页（进度照常保存，下次打开从上次位置续播）。
        </p>
      </div>
      <div class="field">
        <label>播放内核</label>
        <div class="row" style="gap: 8px; flex-wrap: wrap" data-player-engine>
          <button
            class="chip"
            data-player-engine-opt="auto"
            :class="{ on: (conf.playerEngine || 'auto') !== 'web' }"
            @click="settings.patch({ playerEngine: 'auto' })"
          >
            自动（原生优先）
          </button>
          <button
            class="chip"
            data-player-engine-opt="web"
            :class="{ on: conf.playerEngine === 'web' }"
            @click="settings.patch({ playerEngine: 'web' })"
          >
            仅网页播放器
          </button>
        </div>
        <p class="hint">
          自动（默认）：安卓上把原生 ExoPlayer 嵌进播放区播放——画面用原生硬解（起播快、拖动准、走原生 HTTP 头），控制条 / 字幕 / 笔记 / 分P / 简介仍由网页提供；加载失败会自动回退网页播放器。选「仅网页播放器」就不用原生内核（保留小窗、字幕、页面内切清晰度等全部网页功能）；操作行的「原生播放」按钮仍可全屏打开原生页。
        </p>
      </div>
      <div class="field">
        <label>快进 / 快退步长</label>
        <div class="row" style="gap: 8px">
          <button
            v-for="step in [3, 5, 10, 15]"
            :key="step"
            class="chip"
            :class="{ on: conf.seekStep === step }"
            @click="settings.patch({ seekStep: step })"
          >
            {{ step }} 秒
          </button>
        </div>
      </div>
      <div class="field">
        <label>默认音量（{{ Math.round(conf.playerVolume * 100) }}%）</label>
        <input
          type="range"
          min="0"
          max="1"
          step="0.05"
          style="width: 240px"
          :value="conf.playerVolume"
          @input="onVolumeInput"
        />
      </div>
      <div class="field">
        <label>自动标记完成</label>
        <button class="chip" :class="{ on: conf.autoMark }" @click="settings.patch({ autoMark: !conf.autoMark })">
          {{ conf.autoMark ? '已开启' : '已关闭' }}
        </button>
        <p class="hint">播放超过 95% 时把该 P 记成「已完成」。</p>
      </div>
      <div class="field">
        <label>自动打卡</label>
        <button
          class="chip"
          :class="{ on: conf.autoCheckin }"
          @click="settings.patch({ autoCheckin: !conf.autoCheckin })"
        >
          {{ conf.autoCheckin ? '已开启' : '已关闭' }}
        </button>
        <p class="hint">
          开启后观看满 5 分钟自动完成当天打卡；学习页的「连续签到」卡就按这些记录算。
        </p>
      </div>
    </section>

    <section class="panel" style="margin-bottom: 16px">
      <h2 class="sec">数据</h2>
      <div v-if="!isAndroid" class="field">
        <label>备份目录</label>
        <div class="row" style="gap: 8px">
          <input class="input mono grow" :value="conf.backupPath || '（未设置）'" readonly />
          <button class="btn" @click="pickBackupDir">
            <Icon name="folder" :size="14" /> 选择
          </button>
          <button class="btn ghost" :disabled="!conf.backupPath" @click="openBackupDir">
            <Icon name="external" :size="14" /> 打开
          </button>
        </div>
      </div>
      <div v-else class="field">
        <label>备份位置</label>
        <p class="hint" data-backup-hint>
          安卓上不用先选目录：点「导出全部数据」会把备份写到「文件管理 → 下载 → BiliLite」，
          WPS / 网盘能直接找到；写不进去时会退到 App 缓存并弹出系统「保存到」面板。
          「立即备份」只存在本机 App 里（不上传到下载目录），最近保留 7 份。
        </p>
      </div>
      <div class="field">
        <div v-if="overview" class="hint" style="margin-bottom: 8px">
          本地数据：{{ overview.rows.map((r) => r.label + ' ' + r.count).join(' · ') || '（暂无）'
          }}（共 {{ overview.total }} 条）
        </div>
        <label>导出全部数据</label>
        <div class="row" style="gap: 8px">
          <button class="btn primary" :disabled="busy" @click="exportBackup">
            <span v-if="busy" class="spinner" />
            <Icon v-else name="down" :size="14" /> 导出全部数据
          </button>
          <span class="hint">
            内容：全部表（进度 / 笔记 / 专注 / 习惯 / 收藏 …）+ 设置 + 番茄，不含登录态
          </span>
        </div>
      </div>
      <div class="field">
        <label>导入全部数据</label>
        <div class="row" style="gap: 8px">
          <button class="btn" :disabled="importing" @click="pickImportFile">
            <span v-if="importing" class="spinner" />
            <Icon v-else name="folder" :size="14" /> 导入全部数据…
          </button>
          <span class="hint">选一份导出的 .json：先预览每类条数，再合并导入；旧版备份也能导。</span>
        </div>
        <input
          ref="importEl"
          type="file"
          accept=".json,application/json"
          style="display: none"
          @change="onImportFile"
        />
      </div>
      <div class="field">
        <label>本机备份</label>
        <div class="row" style="gap: 8px; flex-wrap: wrap; align-items: center">
          <button class="btn" :disabled="snapBusy" data-backup-now @click="snapshotNow">
            <span v-if="snapBusy" class="spinner" />
            <Icon v-else name="archive" :size="14" /> 立即备份
          </button>
          <span class="hint" data-snap-hint>
            不会自动备份：只有点「立即备份」才会拍一份本机快照，保留最近 7 份，随时可回滚。
          </span>
        </div>
        <div v-if="!snaps.length" class="hint" style="grid-column: 2; margin-top: 8px" data-snap-empty>
          还没有备份：点「立即备份」拍一份。
        </div>
        <div v-else class="snap-list" style="grid-column: 2" data-snap-list>
          <div v-for="s in snaps" :key="s.name" class="snap-row" data-snapshot-item>
            <div class="snap-main">
              <b>{{ snapTime(s.at) }}</b>
              <span class="chip mini">{{ SNAP_REASON_LABELS[s.reason] || s.reason }}</span>
              <span class="hint" style="margin: 0">{{ s.total }} 条 · {{ snapSize(s.bytes) }}</span>
            </div>
            <button
              class="btn sm ghost"
              :disabled="snapBusy"
              data-snapshot-restore
              @click="restoreFromSnapshot(s)"
            >
              {{ snapBusyId === s.name ? '恢复中…' : '恢复' }}
            </button>
          </div>
        </div>
        <div class="hint" style="grid-column: 2; margin-top: 8px" data-public-copies>
          <template v-if="publicCopies.length">
            「下载/BiliLite」里已有 {{ publicCopies.length }} 份备份副本（最新 {{ snapTime(publicCopies[0].at) }}）
          </template>
          <template v-else>「下载/BiliLite」里还没有备份副本（点「导出全部数据」会写一份）</template>
        </div>
      </div>
      <div class="field">
        <label>恢复默认</label>
        <button class="btn ghost" @click="resetSettings">
          <Icon name="refresh" :size="14" /> 重置设置
        </button>
      </div>
    </section>

    <section class="panel" style="margin-bottom: 16px">
      <h2 class="sec">提醒</h2>
      <div class="field">
        <label>系统通知</label>
        <div class="row" style="gap: 8px; flex-wrap: wrap">
          <button class="btn" :disabled="notifyBusy" @click="testNotify">
            <Icon name="bell" :size="14" /> 测试通知
          </button>
          <button class="btn ghost" @click="openNotifySettings">
            <Icon name="external" :size="14" /> 通知设置
          </button>
        </div>
        <p class="hint">
          到点提醒在应用内会弹右下角卡片；装成 APK 后还会发系统通知（应用在后台 / 锁屏也能看到，带提示音）。
          没声音时先点「测试通知」，再去「通知设置」确认这条「到点提醒」是开着声音的。
        </p>
      </div>
      <div class="field">
        <label>提醒位置</label>
        <p class="hint">应用内卡片贴在屏幕最右下角；卡片出现时右下角的刷新浮钮会先让位。</p>
      </div>
    </section>

    <section class="panel">
      <h2 class="sec">关于</h2>
      <p class="about-line">
        <b>BiliLite</b>
        <span class="ver mono">v{{ version || '—' }}</span>
        <span class="muted">· Electron + Vue 3 · 本地优先</span>
      </p>
      <div class="field">
        <label>软件更新</label>
        <div class="row" style="gap: 8px; flex-wrap: wrap; align-items: center">
          <button class="btn sm" :disabled="upd.checking" @click="manualCheck">
            {{ upd.checking ? '检查中…' : '检查更新' }}
          </button>
          <span class="muted" style="font-size: 12px">
            {{ upd.latest ? `最新 ${upd.latest.versionName}` : '已是最新版本' }}
          </span>
          <button v-if="upd.latest" class="btn sm ghost" @click="upd.visible = true">查看更新</button>
        </div>
        <div class="row" style="grid-column: 2; gap: 8px; margin-top: 10px; align-items: center">
          <button class="btn sm" :class="{ primary: upd.auto }" @click="upd.setAuto(!upd.auto)">
            {{ upd.auto ? '自动检查：开' : '自动检查：关' }}
          </button>
          <input v-model="sourceInput" class="input" placeholder="更新清单地址" style="flex: 1; min-width: 220px" />
          <button class="btn sm" @click="saveSource">保存地址</button>
        </div>
        <p class="hint">
          默认更新源是 GitHub Releases（`api.github.com/repos/1suien/BiliLite/releases/latest`），平板连网就能查到；
          也可以改成任意本机清单地址（`.../dl/update.json`）。检查失败时点下面按钮直接去网页下载安装。
        </p>
        <div class="row" style="grid-column: 2; gap: 8px; margin-top: 8px; flex-wrap: wrap">
          <button class="btn sm ghost" @click="bili.sys.openExternal(RELEASE_PAGE).catch(() => {})">
            在浏览器打开下载页
          </button>
          <button class="btn sm ghost" @click="upd.check(true)">重新检查</button>
        </div>
        <p v-if="upd.error" class="hint" style="color: var(--danger)">上次检查失败：{{ upd.error }}</p>
        <p class="hint">
        </p>
      </div>
      <p class="hint" style="line-height: 1.8">
        界面与交互参考开源项目
        <a href="#" @click.prevent="bili.sys.openExternal('https://github.com/ywmoyue/biliuwp-lite').catch(() => {})">biliuwp-lite / BiliLite</a>
        的「学习专注」思路重新实现。<br />
        本软件仅用于个人学习用途，不提供任何下载、破解或绕过大会员能力；所有视频、音频均直接来自 B
        站官方接口，版权归原作者所有。<br />
        登录凭证（Cookie）用系统 DPAPI 加密后保存在本机，不会上传到任何第三方服务器。
      </p>
    </section>

    <!-- 导入确认：先看每类条数，再选合并 / 覆盖（本机 0.4.104） -->
    <div v-if="importState" class="overlay" @click.self="closeImport">
      <div class="modal" style="max-width: 520px" data-import-modal>
        <h3>导入这份备份？</h3>
        <p class="muted" style="font-size: 12.5px; line-height: 1.7">
          {{ importState.name }}<br />
          {{ importState.rows.map((r) => r.label + ' ' + r.count + ' 条').join(' · ') || '（没有业务数据）' }}
          <template v-if="importState.prefs.length"> · 含{{ importState.prefs.join(' / ') }}</template>
          <br />
          <span class="hint" style="display: block; margin-top: 4px">
            注意：本地视频只备份清单，视频文件本体不在备份里（恢复后可能需要重新导入文件）。
          </span>
        </p>
        <div class="import-modes">
          <button
            class="import-mode"
            :class="{ on: importMode === 'merge' }"
            data-import-mode="merge"
            @click="importMode = 'merge'"
          >
            <b>合并（推荐）</b>
            <span>同一条取较新 / 较大值，不删除本机记录；设置保留本机，只补本机没有的键</span>
          </button>
          <button
            class="import-mode"
            :class="{ on: importMode === 'replace' }"
            data-import-mode="replace"
            @click="importMode = 'replace'"
          >
            <b>覆盖</b>
            <span>清空本机全部数据与设置，整体替换成这份备份（不会自动备份当前数据）</span>
          </button>
        </div>
        <div class="row" style="justify-content: flex-end; gap: 8px; margin-top: 14px">
          <button class="btn ghost" :disabled="importing" data-import-cancel @click="closeImport">取消</button>
          <button class="btn primary" :disabled="importing" data-import-go @click="doImport">
            <span v-if="importing" class="spinner" />
            {{ importMode === 'replace' ? '覆盖导入' : '合并导入' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.sec {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  letter-spacing: 0.04em;
  color: var(--t2);
  margin-bottom: 14px;
}
.sec:before {
  content: "";
  width: 3px;
  height: 13px;
  border-radius: 2px;
  background: var(--brand);
}
.swatch {
  display: inline-grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: 2px solid var(--line-strong);
  cursor: pointer;
  padding: 0;
  transition:
    transform 0.1s,
    box-shadow 0.13s,
    border-color 0.13s;
}
.swatch:hover {
  transform: scale(1.06);
}
.swatch.on {
  border-color: transparent;
  box-shadow:
    0 0 0 2px var(--card),
    0 0 0 4px var(--brand);
}
.accent-hex {
  width: 118px;
  font-size: 12px;
}
.accent-hex.custom {
  border-color: var(--brand-line);
  color: var(--brand);
}
.about-line {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 0 0 10px;
  font-size: 15px;
}
.about-line .ver {
  font-size: 12px;
  color: var(--t3);
}
.hint {
  font-size: 12px;
  color: var(--t3);
  margin-top: 6px;
}
.snap-list {
  margin-top: 10px;
  border: 1px solid var(--line);
  border-radius: 10px;
  overflow: hidden;
}
.snap-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  border-bottom: 1px solid var(--line);
}
.snap-row:last-child {
  border-bottom: 0;
}
.snap-main {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  min-width: 0;
  flex-wrap: wrap;
  font-size: 12.5px;
}
.snap-main .b,
.snap-main b {
  font-family: var(--mono, ui-monospace, monospace);
  font-weight: 600;
}
.chip.mini {
  font-size: 11px;
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid var(--line-strong);
  color: var(--t2);
  background: var(--card-hover);
}
.import-modes {
  display: grid;
  gap: 8px;
  margin-top: 12px;
}
.import-mode {
  display: flex;
  flex-direction: column;
  gap: 3px;
  text-align: left;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--line-strong);
  background: var(--card-hover);
  color: var(--t1);
  cursor: pointer;
  font: inherit;
}
.import-mode span {
  font-size: 12px;
  color: var(--t3);
  line-height: 1.55;
}
.import-mode.on {
  border-color: var(--brand);
  background: var(--brand-soft);
}
.import-mode.on b {
  color: var(--brand);
}
</style>
