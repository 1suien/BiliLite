/**
 * 数据备份的本地快照与可见副本（本机 0.4.104）
 *
 * - 快照：把当前全量数据（所有表 + 设置 + 番茄）写成 JSON，存在 App 私有目录
 *   `files/backups/`（安卓原生用 Filesystem Directory.Data；浏览器预览落 localStorage），
 *   最多保留 7 份，超出按时间删最旧的。
 * - 可见副本：每天自动快照 / 手动备份时，额外往系统「下载/BiliLite/」写一份
 *   （安卓经 BackupStore 原生插件走 MediaStore，浏览器预览写 localStorage），最多留 14 份，
 *   方便 WPS / 网盘 / 文件管理器直接找到备份文件。
 * - 触发：打开 App 时若今天还没拍过就自动拍一份（autoSnapshotIfNeeded）；
 *   导入 / 恢复前各拍一份（before-import / before-restore）；设置页「立即备份」（manual）。
 */
import { Capacitor } from '@capacitor/core'
import { bili } from '@/bridge'
import { collectBackup, describeBackup, applyBackup, applyBackupPrefs } from './backup'

export type SnapReason = 'auto' | 'manual' | 'before-import' | 'before-restore' | 'before-reset'

export interface SnapshotInfo {
  name: string
  reason: SnapReason
  at: number
  bytes: number
  total: number
  version: string
  counts: Record<string, number>
}

export interface PublicCopyInfo {
  name: string
  size: number
  at: number
}

const DIR = 'backups'
/** 通知设置页刷新快照 / 可见副本列表（备份动作可能发生在 App 启动、导入等别处） */
export function notifyBackupChanged() {
  try {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('bili:backup-changed'))
  } catch {
    /* 忽略 */
  }
}
const SNAP_KEEP = 7
const PUBLIC_KEEP = 14
const LS_SNAPS = 'study-bili-snapshots'
const LS_LAST_AUTO = 'study-bili-snap-last-auto'
const LS_PUBLIC = 'study-bili-public-backups'

export const SNAP_REASON_LABELS: Record<SnapReason, string> = {
  auto: '每日自动',
  manual: '手动',
  'before-import': '导入前',
  'before-restore': '恢复前',
  'before-reset': '重置前',
}

function isNative(): boolean {
  return Capacitor.isNativePlatform()
}

/** 2026-12-15-10-30-00 */
function stampOf(d: Date): string {
  return d.toISOString().slice(0, 19).replace(/[:T]/g, '-')
}

function todayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

async function appVersion(): Promise<string> {
  try {
    const res = await bili.ping()
    const v = res && res.version ? String(res.version) : ''
    if (v) return v
  } catch {
    /* 忽略：取不到版本号不影响备份 */
  }
  // 浏览器预览里 mock 桥不报版本号：用当前构建版本兜底，保证文件名与 payload.version 一致
  return '0.4.104'
}

async function buildPayload(): Promise<any> {
  const [{ useSettingsStore }, { useAuthStore }] = await Promise.all([
    import('@/stores/settings'),
    import('@/stores/auth'),
  ])
  const settings = useSettingsStore()
  const auth = useAuthStore()
  const version = await appVersion()
  return collectBackup({
    version,
    settings: JSON.parse(JSON.stringify(settings.settings || {})),
    user: auth.loggedIn ? { mid: auth.user.mid, uname: auth.user.uname } : null,
  })
}

function metaOf(payload: any, name: string, reason: SnapReason, at: number, text: string): SnapshotInfo {
  const desc = describeBackup(payload)
  const counts: Record<string, number> = {}
  for (const r of desc.rows) counts[r.name] = r.count
  return {
    name,
    reason,
    at,
    bytes: byteLength(text),
    total: desc.total,
    version: String(payload.version || 'unknown'),
    counts,
  }
}

function byteLength(text: string): number {
  try {
    return new TextEncoder().encode(text).length
  } catch {
    return text.length
  }
}

/* ------------------------------ 快照存储 ------------------------------ */

function readWebSnaps(): { info: SnapshotInfo; text: string }[] {
  try {
    const raw = localStorage.getItem(LS_SNAPS)
    const arr = raw ? JSON.parse(raw) : []
    return Array.isArray(arr) ? arr.filter((x) => x && x.info && typeof x.text === 'string') : []
  } catch {
    return []
  }
}

function writeWebSnaps(list: { info: SnapshotInfo; text: string }[]) {
  try {
    localStorage.setItem(LS_SNAPS, JSON.stringify(list))
  } catch {
    /* 存储满：忽略 */
  }
}

async function nativeListNames(): Promise<string[]> {
  try {
    const { Filesystem, Directory } = await import('@capacitor/filesystem')
    const res = await Filesystem.readdir({ path: DIR, directory: Directory.Data })
    return (res.files || [])
      .map((f: any) => String(f.name || ''))
      .filter((n: string) => n.endsWith('.json'))
  } catch {
    return []
  }
}

async function nativeRead(name: string): Promise<string | null> {
  try {
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
    const res = await Filesystem.readFile({ path: `${DIR}/${name}`, directory: Directory.Data, encoding: Encoding.UTF8 })
    return String(res.data ?? '')
  } catch {
    return null
  }
}

async function nativeWrite(name: string, text: string): Promise<boolean> {
  try {
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
    await Filesystem.writeFile({
      path: `${DIR}/${name}`,
      data: text,
      directory: Directory.Data,
      encoding: Encoding.UTF8,
      recursive: true,
    })
    return true
  } catch {
    return false
  }
}

async function nativeDelete(name: string): Promise<void> {
  try {
    const { Filesystem, Directory } = await import('@capacitor/filesystem')
    await Filesystem.deleteFile({ path: `${DIR}/${name}`, directory: Directory.Data })
  } catch {
    /* 忽略 */
  }
}

/** 列出本机快照（新的在前） */
export async function listSnapshots(): Promise<SnapshotInfo[]> {
  if (!isNative()) {
    return readWebSnaps()
      .map((x) => x.info)
      .sort((a, b) => b.at - a.at)
  }
  const names = (await nativeListNames()).sort().reverse()
  const out: SnapshotInfo[] = []
  for (const name of names.slice(0, SNAP_KEEP * 2)) {
    const text = await nativeRead(name)
    if (!text) continue
    try {
      const payload = JSON.parse(text)
      const m = /^snap-(\d{4})-(\d{2})-(\d{2})-(\d{2})-(\d{2})-(\d{2})-(auto|manual|before-import|before-restore|before-reset)\.json$/.exec(
        name,
      )
      const at = m
        ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])).getTime()
        : Number(payload.exportedAt ? Date.parse(payload.exportedAt) : 0) || Date.now()
      const reason = (m ? m[7] : payload?.meta?.reason || 'manual') as SnapReason
      out.push(metaOf(payload, name, reason, at, text))
    } catch {
      /* 坏文件跳过 */
    }
  }
  return out.sort((a, b) => b.at - a.at)
}

/** 读一份快照的原始 payload */
export async function readSnapshot(name: string): Promise<any | null> {
  if (!isNative()) {
    const hit = readWebSnaps().find((x) => x.info.name === name)
    return hit ? JSON.parse(hit.text) : null
  }
  const text = await nativeRead(name)
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

async function pruneSnapshots() {
  if (!isNative()) {
    const list = readWebSnaps().sort((a, b) => b.info.at - a.info.at)
    if (list.length > SNAP_KEEP) writeWebSnaps(list.slice(0, SNAP_KEEP))
    return
  }
  const names = (await nativeListNames()).sort().reverse()
  for (const name of names.slice(SNAP_KEEP)) await nativeDelete(name)
}

/* ------------------------------ 可见副本 ------------------------------ */

function readWebPublic(): (PublicCopyInfo & { text?: string })[] {
  try {
    const raw = localStorage.getItem(LS_PUBLIC)
    const arr = raw ? JSON.parse(raw) : []
    return Array.isArray(arr) ? arr.filter((x) => x && x.name) : []
  } catch {
    return []
  }
}

function writeWebPublic(list: (PublicCopyInfo & { text?: string })[]) {
  try {
    localStorage.setItem(LS_PUBLIC, JSON.stringify(list))
  } catch {
    /* 忽略 */
  }
}

/** 列出「下载/BiliLite」里的自动副本（新的在前） */
export async function listPublicCopies(): Promise<PublicCopyInfo[]> {
  if (!isNative()) {
    return readWebPublic()
      .map(({ name, size, at }) => ({ name, size, at }))
      .sort((a, b) => b.at - a.at)
  }
  try {
    const res = await bili.backup.listPublic?.()
    return ((res && res.items) || []).slice().sort((a, b) => Number(b.at) - Number(a.at)) as PublicCopyInfo[]
  } catch {
    return []
  }
}

async function prunePublicCopies() {
  if (!isNative()) {
    const list = readWebPublic().sort((a, b) => b.at - a.at)
    if (list.length > PUBLIC_KEEP) writeWebPublic(list.slice(0, PUBLIC_KEEP))
    return
  }
  try {
    const items = await listPublicCopies()
    for (const it of items.slice(PUBLIC_KEEP)) await bili.backup.deletePublic?.(it.name)
  } catch {
    /* 忽略 */
  }
}

/** 写一份「下载/BiliLite」可见副本；返回文件路径或 null */
export async function writePublicCopy(text: string, version: string, at = Date.now()): Promise<{ path: string; name: string } | null> {
  const name = `bililite-backup-v${version}-${stampOf(new Date(at))}.json`
  try {
    if (!isNative()) {
      const list = readWebPublic().filter((x) => x.name !== name)
      list.push({ name, size: byteLength(text), at, text })
      writeWebPublic(list.sort((a, b) => b.at - a.at))
      notifyBackupChanged()
      return { path: `Download/BiliLite/${name}`, name }
    }
    if (!bili.backup.savePublic) return null
    const res = await bili.backup.savePublic(name, text)
    await prunePublicCopies()
    notifyBackupChanged()
    return { path: res.path || `Download/BiliLite/${name}`, name: res.name || name }
  } catch {
    return null
  }
}

/* ------------------------------ 对外动作 ------------------------------ */

/**
 * 立刻拍一份本机快照
 *
 * - `payload` 不传则现收集（全表 + 设置 + 番茄）
 * - `copyPublic` 默认：auto / manual 会顺带往「下载/BiliLite」写一份可见副本
 * - 数据一条都没有（`total === 0`）时跳过，返回 null
 */
export async function takeSnapshot(
  reason: SnapReason,
  opts: { payload?: any; copyPublic?: boolean } = {},
): Promise<SnapshotInfo | null> {
  const payload = opts.payload || (await buildPayload())
  const desc = describeBackup(payload)
  if (desc.total === 0) return null
  const at = Date.now()
  const version = String(payload.version || 'unknown')
  const name = `snap-${stampOf(new Date(at))}-${reason}.json`
  const text = JSON.stringify(payload)
  const info = metaOf(payload, name, reason, at, text)
  if (isNative()) {
    const ok = await nativeWrite(name, text)
    if (!ok) return null
  } else {
    const list = readWebSnaps().filter((x) => x.info.name !== name)
    list.push({ info, text })
    writeWebSnaps(list)
  }
  await pruneSnapshots()
  const withPublic = opts.copyPublic ?? (reason === 'auto' || reason === 'manual')
  if (withPublic) await writePublicCopy(text, version, at)
  notifyBackupChanged()
  return info
}

/** 每天首次打开 App 时自动拍一份；今天已拍过则跳过 */
export async function autoSnapshotIfNeeded(): Promise<SnapshotInfo | null> {
  try {
    const today = todayKey()
    if (localStorage.getItem(LS_LAST_AUTO) === today) return null
    const info = await takeSnapshot('auto')
    if (info) localStorage.setItem(LS_LAST_AUTO, today)
    return info
  } catch {
    return null
  }
}

/**
 * 用一份快照恢复：先自动拍一份「恢复前」快照，再把所有表与设置整体替换成快照内容。
 * 调用方负责 `learn.init(true)` 与刷新页面。
 */
export async function restoreSnapshot(
  name: string,
): Promise<{ total: number; keys: string[]; settingsPatch: Record<string, any> } | null> {
  const payload = await readSnapshot(name)
  if (!payload) return null
  try {
    await takeSnapshot('before-restore')
  } catch {
    /* 拍不上也继续恢复 */
  }
  const res = await applyBackup(payload, 'replace')
  const prefRes = applyBackupPrefs(payload, 'replace')
  notifyBackupChanged()
  return { total: res.total, keys: prefRes.keys, settingsPatch: prefRes.settingsPatch }
}

/** 生成一份有意义的导出文件名 */
export function backupFileName(version: string, d = new Date()): string {
  return `bililite-backup-v${version}-${stampOf(d)}.json`
}
