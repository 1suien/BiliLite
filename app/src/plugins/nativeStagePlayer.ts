/**
 * 0.4.112：嵌入式原生 ExoPlayer 适配器。
 *
 * 把「原生 ExoPlayer 画面垫在网页播放区下面」的做法包成和 dash.ts 一样的 DashPlayer 接口，
 * VideoView 里的控制条/笔记/分P/续播/进度落库都不用改：
 *  - load() 从 playurl 里挑 AVC 主线路 + 备份线路，交给原生 embedStart；
 *  - 每 250ms 读 embedGetState()，换算成 onTime/onDuration/onBuffer/onState/onEnded/onError；
 *  - play/pause/seek/倍速/音量/静音都转成 embed* 调用；
 *  - 位置同步：监听 scroll（捕获）/ resize / ResizeObserver，把播放区 getBoundingClientRect 同步给原生。
 *
 * 原生侧出错（线路全挂/启动失败）→ 抛错或 onError，由 VideoView 切回网页播放器（0.4.112 保底）。
 */
import type { DashLoadOptions, DashPlayer, DashPlayerHooks } from '@/player/dash'
import { nativePlayer, type NativeEmbedRect, type NativeEmbedState } from './nativePlayer'

const POLL_MS = 250

interface PickedSources {
  videoUrls: string[]
  audioUrls: string[]
}

/** 从 playurl 里选线路：AVC 优先（ExoPlayer 兼容最好），其次 HEVC/AV1；音频取带宽最高；主线路 + 备份去重 */
export function pickNativeSources(src: any): PickedSources | null {
  if (!src) return null
  const urlsOf = (track: any): string[] => {
    if (!track) return []
    const out: string[] = []
    const main = track.baseUrl || track.url || ''
    if (main) out.push(String(main))
    const backups = Array.isArray(track.backup)
      ? track.backup
      : Array.isArray(track.backupUrl)
        ? track.backupUrl
        : []
    for (const b of backups) {
      if (b && !out.includes(String(b))) out.push(String(b))
    }
    return out
  }
  if (!src.videos || !src.videos.length) {
    return src.url ? { videoUrls: [String(src.url)], audioUrls: [] } : null
  }
  const all = src.videos.slice().sort((a: any, b: any) => (b.id || 0) - (a.id || 0))
  const avc = all.filter((t: any) => /^avc1/i.test(String(t.codecs || '')))
  const want = Number(src.quality) || 0
  const pool = avc.length ? avc : all
  const v = pool.find((t: any) => t.id === want) || pool[0] || all[0]
  const a = (src.audios || []).slice().sort((x: any, y: any) => Number(y.bandwidth || 0) - Number(x.bandwidth || 0))[0]
  const videoUrls = urlsOf(v)
  if (!videoUrls.length) return null
  return { videoUrls, audioUrls: urlsOf(a) }
}

/**
 * 当前页面背景色（喂给原生容器，让 WebView 透明的地方和页面底色一致）。
 *
 * 0.4.113：不能只读 body 的 computed backgroundColor —— 进嵌入播放时 body 已经被
 * html.native-video-on 改成 transparent（rgba(0, 0, 0, 0)），老实现会把它解析成
 * #000000 交给原生，于是页面 body 露出的地方整片黑（用户反馈「背景是黑的」）。
 * 现在优先读主题变量 --bg（#f6f6f7 / #0a0a0b），并忽略全透明结果。
 */
export function pageBg(): string {
  try {
    const varBg = String(getComputedStyle(document.documentElement).getPropertyValue('--bg') || '').trim()
    if (/^#[0-9a-f]{6}$/i.test(varBg)) return varBg.toLowerCase()
    const raw = String(getComputedStyle(document.body).backgroundColor || '').trim()
    const m = raw.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?\s*\)/i)
    if (m) {
      const alpha = m[4] === undefined ? 1 : Number(m[4])
      if (alpha > 0.01) {
        const hex = (n: string) => Math.max(0, Math.min(255, parseInt(n, 10))).toString(16).padStart(2, '0')
        return '#' + hex(m[1]) + hex(m[2]) + hex(m[3])
      }
    }
    if (/^#[0-9a-f]{3,8}$/i.test(raw)) return raw
  } catch {}
  return '#0d0e12'
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

export interface CreateNativeStageOptions {
  video: HTMLVideoElement
  stage: HTMLElement | null
  hooks?: DashPlayerHooks
  /** 0.4.113：页面底色（调用方在加 native-video-on 之前先算好传进来；不传则现算） */
  bg?: string
}

export function createNativeStagePlayer(opts: CreateNativeStageOptions): DashPlayer | null {
  const nat = nativePlayer()
  if (!nat || typeof nat.embedStart !== 'function') return null
  const hooks = opts.hooks || {}
  const stage = opts.stage

  let destroyed = false
  let started = false
  let polling: ReturnType<typeof setInterval> | null = null
  let raf = 0
  let ro: ResizeObserver | null = null
  let lastRectKey = ''
  let lastBufPct = -1
  let lastState = ''
  let pausedState = true
  let errSeen = ''
  let pollBusy = false

  const rectNow = (): NativeEmbedRect => {
    const r = stage
      ? stage.getBoundingClientRect()
      : ({ left: 0, top: 0, width: 0, height: 0 } as DOMRect)
    return {
      x: Math.round(r.left),
      y: Math.round(r.top),
      w: Math.round(r.width),
      h: Math.round(r.height),
    }
  }

  const pushRect = (force = false) => {
    if (destroyed || !started || !stage || !nat.embedSetRect) return
    const r = rectNow()
    const key = `${r.x},${r.y},${r.w},${r.h}`
    if (!force && key === lastRectKey) return
    lastRectKey = key
    try {
      Promise.resolve(nat.embedSetRect(r)).catch(() => {})
    } catch {}
  }

  const onViewportChange = () => {
    if (destroyed) return
    if (raf) return
    raf = requestAnimationFrame(() => {
      raf = 0
      pushRect()
    })
  }

  const emitState = (st: NativeEmbedState | null | undefined) => {
    if (destroyed || !st) return
    const err = String(st.error || '')
    if (err) {
      if (err !== errSeen) {
        errSeen = err
        hooks.onError?.(new Error(err))
      }
      return
    }
    const dur = Number(st.duration) || 0
    const pos = Math.max(0, Number(st.position) || 0)
    pausedState = !st.playWhenReady
    if (dur > 0) {
      hooks.onDuration?.(dur)
      hooks.onTime?.(pos, dur)
    } else {
      hooks.onTime?.(pos, 0)
    }
    if (dur > 0) {
      const bufEnd = Math.max(0, Number(st.buffered) || 0)
      const pct = Math.min(100, (bufEnd / dur) * 100)
      if (Math.abs(pct - lastBufPct) >= 1) {
        lastBufPct = pct
        hooks.onBuffer?.(pct)
      }
    }
    let state = 'paused'
    if (st.ended) state = 'ended'
    else if (st.isPlaying) state = 'playing'
    else if (st.playWhenReady) state = 'waiting'
    if (state !== lastState) {
      lastState = state
      if (state === 'playing') {
        hooks.onState?.('playing')
      } else if (state === 'waiting') {
        hooks.onState?.('waiting', '缓冲中…')
      } else if (state === 'paused') {
        hooks.onState?.('paused')
      } else {
        hooks.onState?.('ended')
      }
      if (state === 'ended') hooks.onEnded?.()
    }
  }

  const poll = async () => {
    if (destroyed || !nat.embedGetState || pollBusy) return
    pollBusy = true
    try {
      const st = await nat.embedGetState()
      emitState(st)
    } catch {
      // 瞬时失败忽略，下一拍再读
    } finally {
      pollBusy = false
    }
  }

  const stopPolling = () => {
    if (polling) clearInterval(polling)
    polling = null
  }
  const startPolling = () => {
    stopPolling()
    polling = setInterval(() => {
      void poll()
    }, POLL_MS)
  }

  const api: DashPlayer & { readonly pausedNow: boolean } = {
    media: opts.video,
    get pausedNow() {
      return pausedState
    },

    async load(src: any, o: DashLoadOptions = {}): Promise<void> {
      const picked = pickNativeSources(src)
      if (!picked) throw new Error('没有可用的原生播放地址')
      const at = Math.max(0, Number(o.startTime) || 0)
      errSeen = ''
      errSeen = ''
      lastState = ''
      lastBufPct = -1
      pausedState = true
      try {
        await nat.embedStart!({
          videoUrl: picked.videoUrls[0],
          videoUrls: picked.videoUrls,
          audioUrl: picked.audioUrls[0] || '',
          audioUrls: picked.audioUrls,
          title: '',
          at,
          rate: 1,
          volume: typeof o.volume === 'number' ? o.volume : 1,
          muted: !!o.muted,
          autoplay: o.autoplay !== false,
          rect: rectNow(),
          bg: opts.bg || pageBg(),
        })
      } catch (e: any) {
        throw new Error(String((e && e.message) || e || '原生播放启动失败'))
      }
      if (destroyed) {
        try {
          await nat.embedStop?.()
        } catch {}
        return
      }
      started = true
      lastRectKey = ''
      startPolling()
      try {
        window.addEventListener('scroll', onViewportChange, true)
      } catch {}
      try {
        window.addEventListener('resize', onViewportChange)
      } catch {}
      if (stage && typeof ResizeObserver !== 'undefined') {
        try {
          ro = new ResizeObserver(onViewportChange)
          ro.observe(stage)
        } catch {}
      }
      pushRect(true)
      if (o.autoplay === false) {
        try {
          await nat.embedPause?.()
        } catch {}
      }
      // 等原生侧给出第一份状态（或报错），最多 2.5 秒；超时没报错就当成功（画面可能稍后出来）
      const deadline = Date.now() + 2500
      for (;;) {
        if (destroyed) return
        await sleep(80)
        try {
          const st = await nat.embedGetState!()
          if (st && String(st.error || '')) throw new Error(String(st.error))
          if (
            st &&
            (Number(st.duration) > 0 ||
              Number(st.position) > 0 ||
              st.playWhenReady ||
              st.isPlaying ||
              st.ended)
          ) {
            emitState(st)
            break
          }
        } catch (e: any) {
          throw e instanceof Error ? e : new Error(String((e && e.message) || e))
        }
        if (Date.now() > deadline) break
      }
      if (destroyed) return
    },

    play() {
      pausedState = false
      try {
        Promise.resolve(nat.embedPlay?.()).catch(() => {})
      } catch {}
    },
    pause() {
      pausedState = true
      try {
        Promise.resolve(nat.embedPause?.()).catch(() => {})
      } catch {}
    },
    seek(sec: number) {
      try {
        Promise.resolve(nat.embedSeek?.({ sec: Math.max(0, Number(sec) || 0) })).catch(() => {})
      } catch {}
    },
    requestSeek(sec: number) {
      this.seek(sec)
    },
    setVolume(v: number) {
      try {
        Promise.resolve(nat.embedSetVolume?.({ volume: Math.max(0, Math.min(1, Number(v) || 0)) })).catch(() => {})
      } catch {}
    },
    setMuted(muted: boolean) {
      try {
        Promise.resolve(nat.embedSetMuted?.({ muted: !!muted })).catch(() => {})
      } catch {}
    },
    setRate(v: number) {
      try {
        Promise.resolve(nat.embedSetRate?.({ rate: Math.max(0.25, Number(v) || 1) })).catch(() => {})
      } catch {}
    },
    destroy() {
      if (destroyed) return
      destroyed = true
      started = false
      stopPolling()
      try {
        window.removeEventListener('scroll', onViewportChange, true)
      } catch {}
      try {
        window.removeEventListener('resize', onViewportChange)
      } catch {}
      try {
        ro?.disconnect()
      } catch {}
      ro = null
      if (raf) {
        try {
          cancelAnimationFrame(raf)
        } catch {}
        raf = 0
      }
      try {
        Promise.resolve(nat.embedStop?.()).catch(() => {})
      } catch {}
    },
  }
  return api
}
