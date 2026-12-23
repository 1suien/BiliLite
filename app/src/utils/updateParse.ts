/**
 * 更新清单解析（本机构建 0.4.97）
 *
 * App 里更新源可以是两种 JSON：
 * 1. 本机清单 update.json（versionCode/versionName/apk/sha256/size/publishedAt/notes）；
 * 2. GitHub Releases API 的 releases/latest 响应（tag_name/assets/body/published_at）。
 *
 * 这里只做「纯文本 → 统一结构」的解析和版本比较，不碰网络/原生，方便单测。
 */

export interface ParsedUpdate {
  versionCode: number
  versionName: string
  apk: string
  sha256: string
  size: number
  publishedAt: string
  notes: string[]
}

function asString(v: unknown): string {
  return typeof v === 'string' ? v : ''
}

function asNumber(v: unknown): number {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

/** v0.4.96-restore → 0.4.96；0.4.96 → 0.4.96 */
export function normalizeVersion(name: string): string {
  return String(name || '')
    .trim()
    .replace(/^v/i, '')
    .replace(/-restore.*$/i, '')
    .replace(/-debug$/i, '')
}

/** 版本号按数字段比较；0.4.96 > 0.4.95，12 > 9（不会变成字符串比较） */
export function compareVersions(a: string, b: string): number {
  const pa = normalizeVersion(a).split(/[^\d]+/).filter(Boolean).map(Number)
  const pb = normalizeVersion(b).split(/[^\d]+/).filter(Boolean).map(Number)
  const len = Math.max(pa.length, pb.length)
  for (let i = 0; i < len; i++) {
    const x = pa[i] || 0
    const y = pb[i] || 0
    if (x !== y) return x > y ? 1 : -1
  }
  return 0
}

/**
 * 把 GitHub Release 的 body（markdown）压成「更新内容」列表（0.4.119 起弹窗里展示逐条要点）：
 * - 优先取列表项（`- ` / `* ` / `1. `），最多 6 条（Release 说明一般是「- 改动…」这种）；
 * - 没有列表项时才退回取普通短句；
 * - 跳过标题、纯版本行（`BiliLite v0.4.x`）、链接、以及下载/安装/校验/限制等章节的行。
 */
function notesFromBody(body: string): string[] {
  const bullets: string[] = []
  const plain: string[] = []
  for (const raw of String(body || '').split(/\r?\n/)) {
    const isBullet = /^\s*(?:[-*+]|\d+\.)\s+/.test(raw)
    if (/^\s*#{1,6}\s/.test(raw)) continue
    const text = raw
      .replace(/^\s*#{1,6}\s*/, '')
      .replace(/^\s*[-*+]\s+/, '')
      .replace(/^\s*\d+\.\s+/, '')
      .replace(/^\s*>\s?/, '')
      .replace(/\*\*/g, '')
      .replace(/`/g, '')
      .trim()
    if (!text || text.length >= 140) continue
    if (/^https?:\/\//i.test(text)) continue
    if (/^(下载|安装|校验|资产|已知限制|免责声明|免责)/.test(text)) continue
    if (/^BiliLite\s+v?\d/i.test(text)) continue
    if (/^[-\u2014\u2013·•\s]+$/.test(text)) continue
    if (isBullet) bullets.push(text)
    else plain.push(text)
  }
  return (bullets.length ? bullets : plain).slice(0, 6)
}

/** 本机清单 update.json */
export function parseManifestBody(raw: string): ParsedUpdate | null {
  let json: any
  try {
    json = JSON.parse(raw)
  } catch {
    return null
  }
  if (!json || typeof json !== 'object') return null
  const versionCode = asNumber(json.versionCode)
  const versionName = normalizeVersion(asString(json.versionName))
  const apk = asString(json.apk)
  if (!versionCode || !versionName || !apk) return null
  return {
    versionCode,
    versionName,
    apk,
    sha256: asString(json.sha256),
    size: asNumber(json.size),
    publishedAt: asString(json.publishedAt),
    notes: Array.isArray(json.notes) ? json.notes.map((n: unknown) => asString(n)).filter(Boolean).slice(0, 6) : [],
  }
}

/** GitHub Releases API：GET /repos/{owner}/{repo}/releases/latest */
export function parseGithubRelease(raw: string): ParsedUpdate | null {
  let json: any
  try {
    json = JSON.parse(raw)
  } catch {
    return null
  }
  if (!json || typeof json !== 'object') return null
  const tag = asString(json.tag_name) || asString(json.name)
  if (!tag) return null
  const versionName = normalizeVersion(tag)
  const assets: any[] = Array.isArray(json.assets) ? json.assets : []
  const pick = (list: any[]) =>
    list.find((a) => /bili.*\.apk$/i.test(asString(a && a.name)) && !/latest/i.test(asString(a && a.name))) ||
    list.find((a) => /\.apk$/i.test(asString(a && a.name)))
  const apkAsset = pick(assets)
  const apk = asString(apkAsset && apkAsset.browser_download_url)
  if (!versionName || !apk) return null
  const digest = asString(apkAsset && apkAsset.digest).replace(/^sha256:/i, '')
  return {
    versionCode: asNumber(json.versionCode), // GitHub 响应里没有，靠 versionName 比较
    versionName,
    apk,
    sha256: digest,
    size: asNumber(apkAsset && apkAsset.size),
    publishedAt: asString(json.published_at),
    notes: notesFromBody(asString(json.body)),
  }
}

/** 自动识别两种格式 */
export function parseUpdateBody(raw: string): ParsedUpdate | null {
  return parseManifestBody(raw) || parseGithubRelease(raw)
}

/** 远端是否比当前新：优先 versionCode（本机清单），否则按 versionName 比 */
export function isNewer(
  remote: { versionCode?: number; versionName?: string },
  current: { versionCode: number; versionName: string },
): boolean {
  const rc = Number(remote.versionCode) || 0
  if (rc > 0 && current.versionCode > 0) return rc > current.versionCode
  const rv = normalizeVersion(String(remote.versionName || ''))
  if (!rv) return false
  const cv = normalizeVersion(current.versionName)
  if (!cv) return true
  return compareVersions(rv, cv) > 0
}
