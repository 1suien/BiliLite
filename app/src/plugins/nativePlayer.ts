/**
 * 原生播放器桥（本机 0.4.72）：把 B 站 DASH 的视频/音频地址交给原生 ExoPlayer 全屏播放。
 * 0.4.111：作为默认播放内核（进播放页自动打开原生全屏页），也支持传主线路 + 备份线路列表
 * （PlayerActivity 里主线路出错会自动换下一条）与错误回传（失败时回落到网页播放器）。
 * 浏览器/mock 环境没有这个插件，返回 null，页面据此隐藏「原生播放」按钮；
 * 浏览器测试可在页面里注入 `window.__mockNativePlayer` 模拟原生插件（见 check-native111.mjs）。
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

interface NativePlayerApi {
  open(options: OpenNativePlayerOptions): Promise<OpenNativePlayerResult>
}

const NativePlayer = registerPlugin<NativePlayerApi>('NativePlayer')

export function nativePlayer(): NativePlayerApi | null {
  if (Capacitor.isNativePlatform()) return NativePlayer
  const mock = (window as any).__mockNativePlayer
  if (mock && typeof mock.open === 'function') return mock as NativePlayerApi
  return null
}
