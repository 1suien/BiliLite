/**
 * 原生播放器桥（本机 0.4.72）：把 B 站 DASH 的视频/音频地址交给原生 ExoPlayer。
 * 0.4.111：全屏播放页（手动「原生播放」按钮）+ 线路列表 + 错误回传。
 * 0.4.112：嵌入式播放——原生画面垫在网页播放区下面（WebView 变透明），网页控制条/笔记/分P 都在上面；
 *          新增 embedStart / embedSetRect / embedPlay / embedPause / embedSeek / embedSetRate /
 *          embedSetVolume / embedSetMuted / embedGetState / embedStop。
 * 浏览器/mock 环境没有这个插件，返回 null；浏览器测试可注入 `window.__mockNativePlayer` 模拟原生插件
 * （见 check-embedded112.mjs）。
 */
import { Capacitor, registerPlugin } from '@capacitor/core'

export interface OpenNativePlayerOptions {
  videoUrl: string
  audioUrl?: string
  /** 视频线路列表（主线路 + 备份）；主线路失败时原生页自动试下一条（0.4.111） */
  videoUrls?: string[]
  /** 音频线路列表（主线路 + 备份）（0.4.111） */
  audioUrls?: string[]
  title?: string
  /** 从第几秒开始播 */
  at?: number
  rate?: number
}

export interface OpenNativePlayerResult {
  /** 退出时的播放进度（秒） */
  position: number
  /** 播放失败原因（空 = 正常退出/播放过）；非空时网页播放器接手（0.4.111） */
  error?: string
}

/** 0.4.112：嵌入式原生画面的位置/大小（CSS px，相对 WebView 视口，即页面 getBoundingClientRect） */
export interface NativeEmbedRect {
  x: number
  y: number
  w: number
  h: number
}

export interface NativeEmbedStartOptions {
  videoUrl: string
  videoUrls?: string[]
  audioUrl?: string
  audioUrls?: string[]
  title?: string
  at?: number
  rate?: number
  volume?: number
  muted?: boolean
  autoplay?: boolean
  rect: NativeEmbedRect
  /** 页面 body 背景色（#rrggbb）：WebView 透明区域露原生容器背景时用，避免透明漏成白/黑 */
  bg?: string
}

export interface NativeEmbedState {
  ok?: boolean
  /** 当前播放位置（秒） */
  position: number
  /** 总时长（秒；0 = 未知） */
  duration: number
  /** 已缓冲到的位置（秒） */
  buffered: number
  isPlaying: boolean
  playWhenReady: boolean
  ended: boolean
  error: string
}

export interface NativePlayerApi {
  open(options: OpenNativePlayerOptions): Promise<OpenNativePlayerResult>
  embedStart?(options: NativeEmbedStartOptions): Promise<NativeEmbedState | void>
  embedSetRect?(rect: NativeEmbedRect): Promise<void>
  embedPlay?(): Promise<void>
  embedPause?(): Promise<void>
  embedSeek?(options: { sec: number }): Promise<void>
  embedSetRate?(options: { rate: number }): Promise<void>
  embedSetVolume?(options: { volume: number }): Promise<void>
  embedSetMuted?(options: { muted: boolean }): Promise<void>
  embedGetState?(): Promise<NativeEmbedState>
  embedStop?(): Promise<void>
}

const NativePlayer = registerPlugin<NativePlayerApi>('NativePlayer')

export function nativePlayer(): NativePlayerApi | null {
  if (Capacitor.isNativePlatform()) return NativePlayer
  const mock = (window as any).__mockNativePlayer
  if (mock && (typeof mock.open === 'function' || typeof mock.embedStart === 'function')) {
    return mock as NativePlayerApi
  }
  return null
}
