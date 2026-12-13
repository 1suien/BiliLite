/**
 * 软件内更新（0.4.66；0.4.97 起支持 GitHub Release 清单）
 *
 * 浏览器 / mock 环境下没有这个插件，所有调用都会静默跳过；
 * 验收脚本可以注入 `window.__biliUpdateTransport` 顶替原生实现（仅测试用）。
 */
import { Capacitor, registerPlugin } from '@capacitor/core'

export interface UpdateInfo {
  versionCode: number
  versionName: string
  apk: string
  sha256: string
  size: number
  publishedAt: string
  notes: string[]
}

export interface UpdatePluginApi {
  current(): Promise<{ versionCode: number; versionName: string }>
  /** 原生 GET 清单，返回响应正文（JSON 字符串），由 JS 解析两种格式 */
  check(options: { url: string }): Promise<{ body: string }>
  download(options: { url: string; sha256?: string; name?: string }): Promise<{ path: string; size: number }>
  install(options: { path: string }): Promise<{ needPermission: boolean }>
  addListener(event: 'updateProgress', cb: (p: { received: number; total: number }) => void): Promise<any>
}

const Update = registerPlugin<UpdatePluginApi>('Update')

export function updateNative(): UpdatePluginApi | null {
  const injected = (globalThis as any).__biliUpdateTransport
  if (injected) return injected as UpdatePluginApi
  return Capacitor.isNativePlatform() ? Update : null
}
