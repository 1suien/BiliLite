/**
 * 登录态：二维码登录、登录态恢复、退出
 * 还原自 auth-xc-Bm95F.js
 */
import { defineStore } from 'pinia'
import { bili } from '@/bridge'
import type { User } from '@/types'

export interface QrState {
  url: string
  key: string
  status: 'idle' | 'loading' | 'waiting' | 'scanned' | 'expired' | 'success' | 'error'
  message: string
  /** 失败时的明细（第几次、耗时、原始错误），0.4.98 起显示在弹窗里方便排查 */
  detail: string
}

const EMPTY_QR: QrState = { url: '', key: '', status: 'idle', message: '', detail: '' }

/** 二维码最多试几次；每次给的总超时（毫秒） */
const QR_ATTEMPTS = [12000, 20000, 30000]

function isTimeout(e: any): boolean {
  const msg = String((e && e.message) || '')
  return (e && e.name === 'AbortError') || /请求已取消|超时|timeout/i.test(msg)
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms))
}

export const useAuthStore = defineStore('auth', {
  state: () => ({
    ready: false,
    user: null as User | null,
    qr: { ...EMPTY_QR } as QrState,
    polling: false,
  }),
  getters: {
    loggedIn: (s) => !!(s.user && s.user.mid),
    avatar: (s) => (s.user && s.user.face) || '',
  },
  actions: {
    async restore() {
      try {
        const res = await bili.auth.restore()
        this.user = res.user || null
      } catch {
        this.user = null
      }
      this.ready = true
      return this.user
    },
    async logout() {
      try {
        await bili.auth.logout()
      } catch {}
      this.user = null
      this.qr = { ...EMPTY_QR }
    },
    async startQr() {
      this.qr = { url: '', key: '', status: 'loading', message: '正在生成二维码…', detail: '' }
      for (let i = 0; i < QR_ATTEMPTS.length; i++) {
        const timeout = QR_ATTEMPTS[i]
        this.qr.status = 'loading'
        this.qr.detail = ''
        this.qr.message =
          i === 0
            ? '正在生成二维码…'
            : `网络有点慢，正在重试（第 ${i + 1} 次，最多 ${QR_ATTEMPTS.length} 次）…`
        const startedAt = Date.now()
        try {
          const res = await bili.auth.qrGenerate({ timeout })
          this.qr = { url: res.url, key: res.qrcodeKey, status: 'waiting', message: '请用 B 站 App 扫码', detail: '' }
          this.poll()
          return
        } catch (e: any) {
          const ms = Date.now() - startedAt
          const last = i === QR_ATTEMPTS.length - 1
          if (last) {
            this.qr = {
              url: '',
              key: '',
              status: 'error',
              message: isTimeout(e)
                ? `连不上 B 站登录服务：网络超时（已重试 ${QR_ATTEMPTS.length} 次）`
                : e.message || '二维码生成失败',
              detail: `第 ${i + 1} 次 · ${(ms / 1000).toFixed(1)}s · ${e && e.name ? e.name : 'Error'}${
                e && e.message ? ' · ' + e.message : ''
              }`,
            }
            return
          }
          await sleep(700 * (i + 2))
        }
      }
    },
    stopPoll() {
      this.polling = false
    },
    async poll() {
      if (this.polling) return
      this.polling = true
      const key = this.qr.key
      // 每 2.2s 轮询一次；二维码被替换/关闭时自动退出
      while (
        this.polling &&
        this.qr.key === key &&
        this.qr.status !== 'success' &&
        (await new Promise((r) => setTimeout(r, 2200)), !(!this.polling || this.qr.key !== key))
      ) {
        try {
          const res = await bili.auth.qrPoll(key, { timeout: 20000 })
          this.qr.status = res.status
          if (res.status === 'scanned') this.qr.message = '已扫码，请在手机上确认'
          if (res.status === 'expired') {
            this.qr.message = '二维码已过期，请刷新'
            break
          }
          if (res.status === 'success') {
            this.user = res.user || null
            this.qr.message = '登录成功'
            if (!this.user) {
              try {
                await this.restore()
              } catch {}
            }
            break
          }
        } catch (e: any) {
          this.qr.status = 'error'
          this.qr.message = isTimeout(e) ? '查询扫码结果超时，请点「刷新二维码」重试' : e.message || '轮询失败'
          this.qr.detail = isTimeout(e) ? `轮询超时 · ${e && e.name ? e.name : 'Error'}` : ''
          break
        }
      }
      this.polling = false
    },
  },
})
