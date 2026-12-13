/**
 * 软件内更新状态（0.4.66；0.4.97 起支持 GitHub Release，修「应用内无法更新」）
 *
 * 流程：启动 6 秒后静默检查一次 → 有新版显示底部更新条 → 下载（进度）→ 校验 sha256 → 拉起系统安装器。
 * 频控：每 24h 最多自动检查一次；「稍后」24h 内不再弹；「忽略此版本」该版本不再弹。
 *
 * 更新源（0.4.97）：
 * - 默认 GitHub Releases API：`https://api.github.com/repos/1suien/BiliLite/releases/latest`
 *   （0.4.66 默认的 `http://127.0.0.1:3080/dl/update.json` 只在出包这台电脑上有效，
 *    平板上的 127.0.0.1 指向平板自己 → 永远「检查失败 / 已是最新版」，这就是「应用内无法更新」的根因）；
 * - 也兼容原来的本机清单格式（`/dl/update.json`），可在设置里改成任意清单地址；
 * - 第一源失败时自动再试一次本机 `/dl/update.json`（电脑上预览时可用）。
 */
import { defineStore } from 'pinia'
import { ref } from 'vue'
import { updateNative, type UpdateInfo } from '@/plugins/update'
import { isNewer, parseUpdateBody } from '@/utils/updateParse'

const SOURCE_KEY = 'study-bili-update-source'
const LAST_KEY = 'study-bili-update-last'
const SKIP_KEY = 'study-bili-update-skip'
const AUTO_KEY = 'study-bili-update-auto'
/** 上次检查时 App 的 versionCode：版本一变（刚装完新版）就清掉 24h 频控，立刻重查 */
const LAST_VER_KEY = 'study-bili-update-last-ver'

/** 默认更新源：GitHub Releases（平板/手机上都能访问，不依赖出包电脑） */
export const DEFAULT_UPDATE_SOURCE = 'https://api.github.com/repos/1suien/BiliLite/releases/latest'
/** 本机清单（旧默认源，作为兜底；只在能访问出包电脑时有效） */
export const LOCAL_MANIFEST_SOURCE = 'http://127.0.0.1:3080/dl/update.json'
/** 浏览器打不开时的兜底页 */
export const RELEASE_PAGE = 'https://github.com/1suien/BiliLite/releases/latest'
const DAY = 6 * 60 * 60 * 1000

export const useUpdateStore = defineStore('update', () => {
  const current = ref('')
  const currentCode = ref(0)
  const latest = ref<UpdateInfo | null>(null)
  const checking = ref(false)
  const downloading = ref(false)
  const progress = ref({ received: 0, total: 0 })
  const error = ref('')
  const visible = ref(false)
  const source = ref(localStorage.getItem(SOURCE_KEY) || DEFAULT_UPDATE_SOURCE)
  const auto = ref(localStorage.getItem(AUTO_KEY) !== '0')
  let started = false

  function saveSource(v: string) {
    source.value = v.trim() || DEFAULT_UPDATE_SOURCE
    localStorage.setItem(SOURCE_KEY, source.value)
  }

  function setAuto(v: boolean) {
    auto.value = v
    localStorage.setItem(AUTO_KEY, v ? '1' : '0')
  }

  async function loadCurrent() {
    const nat = updateNative()
    if (!nat) return
    try {
      const info = await nat.current()
      current.value = info.versionName
      currentCode.value = info.versionCode
    } catch {}
  }

  /** 按顺序试的清单地址：用户配置 →（默认源不是它时）本机兜底 */
  function candidates(): string[] {
    const list = [source.value]
    if (source.value !== LOCAL_MANIFEST_SOURCE) list.push(LOCAL_MANIFEST_SOURCE)
    return list
  }

  /** 手动/自动检查；返回是否有新版本 */
  async function check(force = false): Promise<boolean> {
    const nat = updateNative()
    if (!nat) {
      error.value = '当前环境不支持应用内更新（浏览器预览）'
      return false
    }
    if (!currentCode.value) await loadCurrent()
    if (checking.value) return !!latest.value
    if (!force) {
      const last = Number(localStorage.getItem(LAST_KEY) || 0)
      if (Date.now() - last < DAY) return false
    }
    checking.value = true
    error.value = ''
    const errors: string[] = []
    try {
      for (const url of candidates()) {
        try {
          const raw = await nat.check({ url })
          const body = typeof raw === 'string' ? raw : (raw && (raw as any).body) || ''
          const info = parseUpdateBody(String(body || ''))
          if (!info) {
            errors.push('清单格式不认识')
            continue
          }
          if (info.versionCode === Number(localStorage.getItem(SKIP_KEY) || 0) && info.versionCode > 0) {
            latest.value = null
            visible.value = false
            localStorage.setItem(LAST_KEY, String(Date.now()))
            return false
          }
          if (localStorage.getItem(SKIP_KEY) === info.versionName) {
            latest.value = null
            visible.value = false
            localStorage.setItem(LAST_KEY, String(Date.now()))
            return false
          }
          if (!isNewer(info, { versionCode: currentCode.value, versionName: current.value })) {
            latest.value = null
            visible.value = false
            localStorage.setItem(LAST_KEY, String(Date.now()))
            return false
          }
          latest.value = { ...info }
          visible.value = true
          localStorage.setItem(LAST_KEY, String(Date.now()))
          return true
        } catch (e: any) {
          errors.push(String((e && e.message) || e))
        }
      }
      const uniq = Array.from(new Set(errors))
      error.value = uniq.length ? `检查更新失败：${uniq.slice(0, 2).join('；')}` : '检查更新失败'
      return false
    } finally {
      checking.value = false
    }
  }

  async function downloadAndInstall() {
    const nat = updateNative()
    if (!nat || !latest.value || downloading.value) return
    downloading.value = true
    error.value = ''
    progress.value = { received: 0, total: latest.value.size || 0 }
    let remove: any = null
    try {
      remove = await nat.addListener('updateProgress', (p) => {
        progress.value = { received: p.received || 0, total: p.total || progress.value.total }
      })
      const apk = await nat.download({
        url: latest.value.apk,
        sha256: latest.value.sha256,
        name: `BiliLite-${latest.value.versionName}-debug.apk`,
      })
      const r = await nat.install({ path: apk.path })
      if (r && r.needPermission) {
        error.value = '请在系统设置里允许「安装未知应用」，再点一次更新'
      } else {
        visible.value = false
      }
    } catch (e: any) {
      error.value = String((e && e.message) || e)
    } finally {
      try {
        remove && remove.remove && remove.remove()
      } catch {}
      downloading.value = false
    }
  }

  function later() {
    visible.value = false
  }

  function skip() {
    if (latest.value) localStorage.setItem(SKIP_KEY, latest.value.versionName || String(latest.value.versionCode))
    visible.value = false
  }

  /**
   * App 挂载后调用：6 秒后自动检查（不抢开屏/首屏时间）。
   * - 装完新版本（versionCode 变了）会清掉频控立刻重查，避免「刚更新完又提示」或「更新后一直不检查」；
   * - 失败最多补查 2 次（30 秒 / 2 分钟），网络抖动也能弹出来（0.4.71）。
   */
  async function init() {
    if (started) return
    started = true
    try {
      await loadCurrent()
    } catch {}
    try {
      const lastVer = Number(localStorage.getItem(LAST_VER_KEY) || 0)
      if (currentCode.value && lastVer && lastVer !== currentCode.value) {
        localStorage.removeItem(LAST_KEY)
        // 刚装了新版本：自动检查回到默认开启（之前关掉的话这次也恢复），保证能自己弹出更新
        if (localStorage.getItem(AUTO_KEY) === '0') {
          localStorage.setItem(AUTO_KEY, '1')
          auto.value = true
        }
      }
      if (currentCode.value) localStorage.setItem(LAST_VER_KEY, String(currentCode.value))
    } catch {}
    if (!auto.value) return
    const delays = [6000, 30000, 120000]
    const tryOnce = async (i: number) => {
      if (i >= delays.length) return
      window.setTimeout(
        async () => {
          if (visible.value) return
          await check(false).catch(() => {})
          if (!visible.value && error.value) tryOnce(i + 1)
        },
        i === 0 ? delays[0] : delays[i] - delays[i - 1],
      )
    }
    tryOnce(0)
  }

  return {
    current,
    currentCode,
    latest,
    checking,
    downloading,
    progress,
    error,
    visible,
    source,
    auto,
    init,
    check,
    loadCurrent,
    downloadAndInstall,
    later,
    skip,
    saveSource,
    setAuto,
  }
})
