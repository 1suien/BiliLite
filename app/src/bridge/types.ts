/**
 * window.bili 的类型契约（渲染层 <-> 数据层）
 *
 * 这些签名是从原 APK 的 index-B576k3Hi.js（桌面桥代理）与
 * index-jTHZJced.js（安卓桥实现）反推得到的，两个平台完全一致。
 */
import type {
  CommentItem,
  CommentsResult,
  FavFolder,
  FavResource,
  SubtitleTrack,
  UpCardInfo,
  User,
  VideoCard,
  VideoDetail,
  VideoPage,
  PlayUrl,
  DanmakuItem,
} from '@/types'

export interface QrGenerateResult {
  url: string
  qrcodeKey: string
}

export interface QrPollResult {
  status: 'waiting' | 'scanned' | 'expired' | 'success' | 'error'
  message?: string
  user?: User | null
}

/** 登录网络诊断的一行结果（0.4.98 起：扫码登录连不上时给用户看的） */
export interface AuthDiagnoseRow {
  name: string
  ok: boolean
  ms: number
  detail: string
}

export interface RestoreResult {
  loggedIn: boolean
  user: User | null
  stale?: boolean
  message?: string
}

export interface Paged<T> {
  items: T[]
  total?: number
  page?: number
  hasMore?: boolean
}

export interface LatestResult {
  items: VideoCard[]
  errors?: { mid: number | string; message: string }[]
}

export interface FavFoldersResult {
  created: FavFolder[]
  collected: FavFolder[]
}

/** 收藏夹内容条目（fav:resources 的 medias 元素，字段名来自 B 站接口原样） */
export interface FavResourceItem {
  id?: number
  aid?: number
  bvid: string
  title: string
  cover: string
  intro?: string
  duration?: number
  /** 收藏时间（秒级时间戳） */
  favTime?: number
  pubtime?: number
  upper?: string
  upperMid?: number
  cntInfo?: { play?: number }
  /** 兼容别名（types.ts 的 FavResource 命名） */
  upName?: string
  upMid?: number
  pubdate?: number
  view?: number
}

/**
 * fav:resources 的真实返回：`{ info, medias, hasMore }`。
 * 为兼容 types.ts 的 `Paged<FavResource>` 写法，桥里额外挂了 items/page/total。
 */
export interface FavResourcesResult {
  info?: {
    id?: number
    title?: string
    mediaCount?: number
    media_count?: number
    cover?: string
  }
  medias: FavResourceItem[]
  hasMore?: boolean
  items?: FavResourceItem[]
  page?: number
  total?: number
}

export interface LocalPickResult {
  entries?: any[]
  canceled?: boolean
  dir?: string
  truncated?: boolean
}

export interface WbiBridge {
  platform?: string
  ping(): Promise<any>
  auth: {
    restore(): Promise<RestoreResult>
    qrGenerate(opts?: { timeout?: number }): Promise<QrGenerateResult>
    qrPoll(key: string, opts?: { timeout?: number }): Promise<QrPollResult>
    diagnose?(): Promise<AuthDiagnoseRow[]>
    logout(): Promise<any>
  }
  home: {
    feed(page?: number): Promise<Paged<VideoCard>>
    popular(page?: number): Promise<Paged<VideoCard>>
  }
  search: {
    videos(keyword: string, page?: number, order?: string): Promise<Paged<VideoCard>>
    ups(keyword: string, page?: number): Promise<Paged<any>>
  }
  video: {
    view(bvid: string): Promise<VideoDetail>
    pages(bvid: string): Promise<VideoPage[]>
    playurl(bvid: string, cid: any, qn: number): Promise<PlayUrl>
    /** 单文件下载地址（0.4.20） */
    downloadUrl?(bvid: string, cid: any, qn?: number): Promise<{ url: string; size: number; quality: number; format: string; acceptQuality: number[] }>
    related(bvid: string): Promise<VideoCard[]>
    danmaku(cid: any, segment?: number): Promise<{ items: DanmakuItem[]; count: number; segment?: number }>
    online(bvid: string, cid: any): Promise<{ total: number; count: number }>
    subtitle(bvid: string, cid: any): Promise<{ list: SubtitleTrack[] }>
    sendDanmaku(payload: any): Promise<any>
    /** 评论列表（0.4.36） */
    comments?(aid: number, opts?: { pn?: number; ps?: number; sort?: 'hot' | 'new' }): Promise<CommentsResult>
    /** 楼中楼（0.4.36） */
    commentReplies?(aid: number, root: number, opts?: { pn?: number; ps?: number }): Promise<CommentsResult>
    /** 发表评论 / 回复（0.4.38） */
    addComment?(payload: { aid: number; message: string; root?: number; parent?: number }): Promise<{ rpid: number; message: string }>
  }
  up: {
    info(mid: any): Promise<UpCardInfo>
    videos(mid: any, pn?: number, keyword?: string): Promise<Paged<VideoCard>>
    resolve(query: string): Promise<{ mid: number; name?: string }>
    latest(mids: (string | number)[], perUp?: number): Promise<LatestResult>
    followings(pn?: number, ps?: number): Promise<Paged<any>>
  }
  fav: {
    folders(): Promise<FavFoldersResult>
    resources(mediaId: any, pn?: number): Promise<FavResourcesResult>
  }
  settings: {
    get(): Promise<any>
    patch(patch: any): Promise<any>
  }
  sys: {
    openExternal(url: string): Promise<any>
    pickFile(): Promise<any>
    revealPath(path: string): Promise<any>
    pickSubtitle(): Promise<string[]>
    readSubtitle(path: string): Promise<{ path: string; name: string; size: number; bytes: Uint8Array }>
    pathForFile(file?: any): string
  }
  backup: {
    write(dir: string, name: string, text: string): Promise<string>
    /** 本机 0.4.104：写到系统「下载/BiliLite/」可见目录（安卓走 MediaStore） */
    savePublic?(name: string, text: string): Promise<{ path: string; name?: string }>
    /** 列出「下载/BiliLite/」里的自动备份副本 */
    listPublic?(): Promise<{ items: { name: string; size: number; at: number }[] }>
    deletePublic?(name: string): Promise<boolean>
  }
  /** 本机定制 0.4.21：原生 TTS 朗读 */
  speech?: {
    speak(text: string, rate?: number): Promise<{ ok: boolean; reason?: string; rate?: number }>
    stop(): Promise<any>
    status(): Promise<{ ready: boolean; failed?: boolean; engine?: string | null; lang?: string | null; error?: string | null }>
    /** 打开系统「文字转语音」设置页（0.4.88） */
    openSettings?(): Promise<any>
    /** 列出设备上安装的 TTS 引擎（0.4.90 朗读自检） */
    engines?(): Promise<{ engines: { pkg: string; isDefault: boolean }[] }>
    /** 逐个引擎试读一句，找出能出声的那个（0.4.90） */
    selfTest?(): Promise<{ ok: boolean; engine?: string; reason?: string; tried?: any[] }>
  }
  local: {
    pickFiles(): Promise<LocalPickResult>
    pickFolder(): Promise<LocalPickResult>
    /** 安卓原生导入（0.4.15）：复制到 App 私有目录，条目可持久播放 */
    pickNative?(): Promise<LocalPickResult>
    /** 把 URL 下载到 App 私有目录（0.4.20） */
    download?(options: { url: string; name?: string; referer?: string }): Promise<{ id: string; path: string; name: string; size: number; mtime: number; [key: string]: any }>
    /** 原生下载进度（0.4.20），返回取消订阅函数 */
    onDownloadProgress?(cb: (p: { received: number; total: number; name?: string }) => void): Promise<() => void>
    /** 取「分享 / 用其他应用打开」过来的文件（0.4.15） */
    sharedPending?(): Promise<LocalPickResult>
    diagnose?(): Promise<any>
    /** 按绝对路径还原条目（0.4.15） */
    probe?(paths: string[]): Promise<{ entries: any[]; missing: string[] }>
    /** 删除私有目录里的导入文件（0.4.15） */
    discard?(path: string): Promise<any>
    /** 私有目录占用（0.4.15） */
    storageInfo?(): Promise<{ dir: string; count: number; bytes: number }>
    register(paths: string[]): Promise<{ entries: any[]; missing: string[] }>
    remove(id: string, path?: string): Promise<any>
    reveal(path: string): Promise<any>
  }
}
