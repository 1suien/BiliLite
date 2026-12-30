/**
 * 0.4.124 验收：画面横滑调进度（含斜向起手容忍、touch 兜底、点按/双击、直链模式）
 *
 * 背景：用户反馈手机/平板上「视频左右滑动无法调进度」。原实现用第一个超过 10px 的
 * 采样点一锤定音（|dx| > |dy| ? seek : ignore），真机手指稍微斜一点就被判成竖向滑动
 * → 整次手势失效，松手还按「点按」把视频暂停。另外 web/durl 直链模式下 seek 会走
 * restartAt→openDash 抛「没有可用的视频轨」，把播放重置回 0。
 *
 * 本脚本用 CDP 触摸事件（真实 touch 路径）验证：
 *  A. 原生嵌入式（mock 原生插件，记录 embedSeek 调用）：
 *     1 水平横滑 → 提示浮层 + seek 到目标位置 + 时间文本变化
 *     2 斜向起手（竖向分量更大但横向也明显）→ 仍能横滑 seek
 *     3 纯竖向拖动 → 不 seek（不误触）
 *     4 点按 → 播放/暂停切换
 *     5 合成 TouchEvent（不经过 pointer 事件）→ touch 兜底也能 seek
 *     6 触摸双击 → 左/右半屏 ±seekStep
 *  B. 网页直链（webm，无 DASH 轨）：
 *     7 横滑 → <video> 时间真正前进、不重置为 0 不暂停、无错误提示
 *  C. 全程无真实 console error
 *
 * 用法：node tools/browser/check-seekgesture.mjs [--port 4259] [--headed]
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const APP = resolve(ROOT, 'app')
const args = process.argv.slice(2)
const getArg = (name, def) => {
  const i = args.indexOf(name)
  return i >= 0 && args[i + 1] ? args[i + 1] : def
}
const PORT = Number(getArg('--port', '4259'))
const BASE = `http://127.0.0.1:${PORT}/`
const HEADED = args.includes('--headed')
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

function browserEnv() {
  const env = { ...process.env }
  const libDir = resolve(ROOT, 'tools/browser/chromium-libs/root/usr/lib/aarch64-linux-gnu')
  const fontConf = resolve(ROOT, 'tools/browser/fonts.conf')
  if (existsSync(libDir)) env.LD_LIBRARY_PATH = [libDir, env.LD_LIBRARY_PATH, '/usr/lib/aarch64-linux-gnu'].filter(Boolean).join(':')
  if (existsSync(fontConf)) {
    env.FONTCONFIG_FILE = fontConf
    env.FONTCONFIG_PATH = resolve(ROOT, 'tools/browser')
  }
  env.HOME = env.HOME || '/tmp/pw-home'
  return env
}

const INIT = (native) => {
  // 20 秒彩色 canvas 采样 → 实时转成 webm 直链（只用于网页直链模式）
  const media = (async () => {
    const c = document.createElement('canvas')
    c.width = 320
    c.height = 180
    const g = c.getContext('2d')
    let i = 0
    const timer = setInterval(() => {
      i++
      g.fillStyle = `hsl(${(i * 24) % 360},70%,42%)`
      g.fillRect(0, 0, 320, 180)
      g.fillStyle = '#fff'
      g.font = 'bold 28px sans-serif'
      g.fillText('seek ' + i, 20, 100)
    }, 100)
    const stream = c.captureStream(10)
    const rec = new MediaRecorder(stream)
    const chunks = []
    rec.ondataavailable = (e) => {
      if (e.data && e.data.size) chunks.push(e.data)
    }
    const stopped = new Promise((r) => (rec.onstop = r))
    rec.start()
    await new Promise((r) => setTimeout(r, 12000))
    rec.stop()
    clearInterval(timer)
    await stopped
    return URL.createObjectURL(new Blob(chunks, { type: 'video/webm' }))
  })()
  window.__probeMedia = media
  window.__seekCalls = []
  window.__nativeCalls = []
  window.__probeNative = native
  window.__gestureErrors = []
  addEventListener('error', (e) => window.__gestureErrors.push(String(e.message || e)))
  const E = { pwr: false, base: 0, t0: 0, rate: 1, stopped: true }
  const now = () => performance.now()
  const posNow = () => (E.pwr ? E.base + ((now() - E.t0) / 1000) * E.rate : E.base)
  const state = () => ({
    ok: !E.stopped,
    position: posNow(),
    duration: 0,
    buffered: posNow() + 5,
    isPlaying: E.pwr,
    playWhenReady: E.pwr,
    ended: false,
    error: '',
    rate: E.rate,
    volume: 1,
    muted: false,
  })
  if (native) {
    window.__mockNativePlayer = {
      open: async () => ({ position: 0, error: '' }),
      embedStart: async (o) => {
        E.stopped = false
        E.base = Number(o.at) || 0
        E.t0 = now()
        E.rate = Number(o.rate) || 1
        E.pwr = o.autoplay !== false
        window.__nativeCalls.push('start')
        return state()
      },
      embedSetRect: async () => ({}),
      embedSetRate: async (o) => {
        E.rate = Number(o.rate) || 1
        E.t0 = now()
        E.base = posNow()
        return state()
      },
      embedSetVolume: async () => ({}),
      embedSetMuted: async () => ({}),
      embedPlay: async () => {
        E.base = posNow()
        E.t0 = now()
        E.pwr = true
        window.__nativeCalls.push('play')
        return state()
      },
      embedPause: async () => {
        E.base = posNow()
        E.pwr = false
        window.__nativeCalls.push('pause')
        return state()
      },
      embedSeek: async (o) => {
        const sec = Number(o.sec) || 0
        window.__seekCalls.push(sec)
        E.base = sec
        E.t0 = now()
        return state()
      },
      embedGetState: async () => state(),
      embedStop: async () => {
        E.stopped = true
        E.pwr = false
        return {}
      },
    }
  }
  // 网页直链：把 playurl 换成 webm 直链（videos 为空 → 走 openDirect）
  let installed
  Object.defineProperty(window, 'bili', {
    configurable: true,
    get: () => installed,
    set: (nv) => {
      const orig = nv && nv.video && nv.video.playurl
      if (orig) {
        nv.video.playurl = async function (...a) {
          const p = await orig.apply(this, a)
          const url = await window.__probeMedia
          return { ...p, videos: [], audios: [], url, type: 'webm' }
        }
      }
      installed = nv
    },
  })
}

const results = []
function check(name, ok, extra) {
  results.push({ name, ok: !!ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`)
}

async function skipSplash(page) {
  await wait(400)
  for (let i = 0; i < 20; i++) {
    if (!(await page.evaluate(() => !!document.getElementById('boot-splash')))) break
    await page.keyboard.press('Escape')
    await wait(150)
  }
}

async function openPage(browser, native) {
  const ctx = await browser.newContext({
    viewport: { width: 1220, height: 900 },
    hasTouch: true,
    isMobile: false,
    deviceScaleFactor: 1,
  })
  const page = await ctx.newPage()
  const logs = []
  page.on('console', (m) => {
    logs.push(m.text())
    if (logs.length > 80) logs.shift()
  })
  await page.addInitScript(INIT, native)
  await page.goto(BASE + '?mock=1#/video/BV1mock0001', { waitUntil: 'domcontentloaded' })
  await skipSplash(page)
  return { ctx, page, logs }
}

async function waitPlaying(page, native) {
  const t0 = Date.now()
  for (;;) {
    const ok = await page.evaluate((n) => {
      const v = document.querySelector('.player-stage video')
      const msg = document.querySelector('.player-msg')
      if (n) return !msg && !!(window.__mockNativePlayer)
      return !!v && !v.paused && v.currentTime > 0.8
    }, native)
    if (ok || Date.now() - t0 > 25000) break
    await wait(200)
  }
  await wait(1200)
}

async function stageBox(page) {
  return page.evaluate(() => {
    const el = document.querySelector('.player-stage')
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: r.x, y: r.y, w: r.width, h: r.height }
  })
}

async function touchDrag(cdp, x, y, dxs, dys, holdMs = 40) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] })
  for (let i = 0; i < dxs.length; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dxs[i], y: y + dys[i], id: 1 }] })
    await wait(holdMs)
  }
}

async function readHint(page) {
  return page.evaluate(() => {
    const el = document.querySelector('.seek-hint')
    return el ? el.innerText.replace(/\n/g, ' ') : null
  })
}

async function readState(page) {
  return page.evaluate(() => {
    const v = document.querySelector('.player-stage video')
    const t = document.querySelector('.player-ctl .time')
    return {
      t: v ? v.currentTime : -1,
      paused: v ? v.paused : null,
      seekCalls: window.__seekCalls.slice(),
      nativeCalls: (window.__nativeCalls || []).slice(),
      timeText: t ? t.innerText.replace(/\n/g, ' ') : null,
      hint: document.querySelector('.seek-hint') ? document.querySelector('.seek-hint').innerText : null,
      nativeClass: document.documentElement.classList.contains('native-video-on'),
      msg: document.querySelector('.player-msg') ? document.querySelector('.player-msg').innerText.replace(/\n/g, ' ') : null,
    }
  })
}

async function main() {
  const preview = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
    cwd: APP,
    stdio: 'ignore',
    detached: true,
  })
  let ready = false
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch(BASE + '?mock=1')).ok) {
        ready = true
        break
      }
    } catch {}
    await wait(250)
  }
  if (!ready) throw new Error('preview 未就绪')
  const browser = await chromium.launch({ env: browserEnv(), headless: !HEADED })
  const badLogs = (logs) =>
    logs.filter(
      (l) =>
        /error|错误|失败/i.test(l) &&
        !/^\[mock\]|mock:\/\/|Content Security Policy|Fetch API cannot load mock|Failed to load resource.*mock|Failed to fetch @/.test(l),
    )

  try {
    // ---------- A. 原生嵌入式（mock 原生插件） ----------
    const { ctx, page, logs } = await openPage(browser, true)
    await waitPlaying(page, true)
    const s0 = await readState(page)
    check('原生嵌入已生效（native-video-on）', s0.nativeClass === true)
    const box = await stageBox(page)
    const cdp = await ctx.newCDPSession(page)
    const cx = box.x + box.w * 0.35
    const cy = box.y + box.h * 0.4

    // A1 水平横滑 160px → 提示浮层 + seek
    const callsBeforeSwipe = s0.nativeCalls.length
    await touchDrag(cdp, cx, cy, [20, 40, 60, 80, 100, 120, 140, 160], [0, 0, 0, 0, 0, 0, 0, 0])
    const h1 = await readHint(page)
    await page.screenshot({ path: '/tmp/bililite-check-seekgesture-1-hint.png' }).catch(() => {})
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await wait(1600)
    const st1 = await readState(page)
    check('水平横滑显示进度提示浮层', !!h1 && /[+-]\d+s/.test(h1), String(h1))
    check('松手后原生收到 seek 调用', st1.seekCalls.length >= 1, `seekCalls=${JSON.stringify(st1.seekCalls)}`)
    const target1 = st1.seekCalls[st1.seekCalls.length - 1] || 0
    check('seek 目标随滑动位置增大（> 0.5）', target1 > 0.5, `target=${target1.toFixed(2)}`)
    check('播放时间文本随之变化', !!st1.timeText && !/^0:0\d /.test(st1.timeText) && st1.timeText !== s0.timeText, `before=${s0.timeText} after=${st1.timeText}`)
    check('横滑后没有把视频暂停（未误触成点按）', !st1.nativeCalls.slice(callsBeforeSwipe).includes('pause') && st1.msg === null, `calls=${JSON.stringify(st1.nativeCalls.slice(callsBeforeSwipe))}`)

    // A2 斜向起手（竖向分量更大：dx=+20, dy=-26）→ 仍能横滑 seek
    const before2 = (await readState(page)).seekCalls.length
    await touchDrag(cdp, cx, cy, [20, 40, 60, 80, 100, 120, 140, 160], [-26, -52, -78, -104, -130, -156, -182, -208])
    const h2 = await readHint(page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await wait(1600)
    const st2 = await readState(page)
    check('斜向起手仍显示横滑提示', !!h2 && /[+-]\d+s/.test(h2), String(h2))
    check('斜向起手也能 seek（不再被误判成竖向滑动）', st2.seekCalls.length > before2, `seekCalls=${JSON.stringify(st2.seekCalls)}`)

    // A3 纯竖向拖动（dy >> dx）→ 不 seek
    const before3 = st2.seekCalls.length
    await touchDrag(cdp, cx, cy, [4, 8, 12, 16, 20, 24, 28, 32], [26, 52, 78, 104, 130, 156, 182, 208])
    const h3 = await readHint(page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await wait(900)
    const st3 = await readState(page)
    check('纯竖向拖动不触发横滑 seek', st3.seekCalls.length === before3 && !h3, `hint=${h3} seekCalls=${st3.seekCalls.length}`)

    // A4 点按 → 暂停/播放切换
    const beforePlay = st3.nativeCalls.length
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.w * 0.6, y: box.y + box.h * 0.55, id: 1 }] })
    await wait(60)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await wait(700)
    const st4 = await readState(page)
    const toggled = st4.nativeCalls.slice(beforePlay)
    check('点按画面切换播放/暂停', toggled.includes('pause') || toggled.includes('play'), `calls=${JSON.stringify(toggled)}`)
    // 恢复播放（若刚才被暂停）
    const pausedNow = toggled.includes('pause') && !toggled.includes('play')
    if (pausedNow) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.w * 0.6, y: box.y + box.h * 0.55, id: 1 }] })
      await wait(60)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await wait(700)
    }

    // A5 合成 TouchEvent（不经过 pointer 事件）→ touch 兜底路径
    const before5 = (await readState(page)).seekCalls.length
    // 先发 touchstart + touchmove（合成事件，不产生 pointer 事件），等渲染后读提示，再发 touchend
    await page.evaluate(() => {
      const stage = document.querySelector('.player-stage')
      const r = stage.getBoundingClientRect()
      const x0 = r.left + r.width * 0.3
      const y0 = r.top + r.height * 0.5
      window.__fakeTouch = { stage, x0, y0 }
      const mk = (type, x, y, active) => {
        const t = new Touch({ identifier: 9, target: stage, clientX: x, clientY: y, pageX: x, pageY: y })
        return new TouchEvent(type, {
          bubbles: true,
          cancelable: true,
          touches: active ? [t] : [],
          targetTouches: active ? [t] : [],
          changedTouches: [t],
        })
      }
      stage.dispatchEvent(mk('touchstart', x0, y0, true))
      for (let i = 1; i <= 9; i++) stage.dispatchEvent(mk('touchmove', x0 + i * 18, y0, true))
    })
    await wait(200)
    const fakeHint = await readHint(page)
    await page.evaluate(() => {
      const { stage, x0, y0 } = window.__fakeTouch
      const t = new Touch({ identifier: 9, target: stage, clientX: x0 + 162, clientY: y0, pageX: x0 + 162, pageY: y0 })
      stage.dispatchEvent(
        new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [t] }),
      )
    })
    await wait(1500)
    const st5 = await readState(page)
    check('合成 TouchEvent 走 touch 兜底也能 seek', st5.seekCalls.length > before5 && !!fakeHint && /[+-]\d+s/.test(fakeHint), `hint=${fakeHint} seekCalls=${st5.seekCalls.length}`)

    // A6 触摸双击 → 右半屏 +seekStep
    const before6 = st5.seekCalls.length
    const rx = box.x + box.w * 0.72
    for (let i = 0; i < 2; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: rx, y: cy, id: 1 }] })
      await wait(40)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await wait(90)
    }
    await wait(1200)
    const st6 = await readState(page)
    check('触摸双击右半屏快进（+10s）', st6.seekCalls.length > before6, `seekCalls=${JSON.stringify(st6.seekCalls)}`)

    check('原生模式无真实 console error', badLogs(logs).length === 0, badLogs(logs).slice(0, 3).join(' | '))
    await ctx.close()

    // ---------- B. 网页直链（webm，无 DASH 轨） ----------
    const web = await openPage(browser, false)
    await waitPlaying(web.page, false)
    const wBefore = await readState(web.page)
    const wbox = await stageBox(web.page)
    const wcdp = await web.ctx.newCDPSession(web.page)
    const wx = wbox.x + wbox.w * 0.35
    const wy = wbox.y + wbox.h * 0.4
    // 只滑 60px（约 +7s，webm 共 12s），避免超过素材时长
    await touchDrag(wcdp, wx, wy, [20, 40, 60], [0, 0, 0])
    const wh = await readHint(web.page)
    await web.page.screenshot({ path: '/tmp/bililite-check-seekgesture-2-webb-hint.png' }).catch(() => {})
    await wcdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await wait(2200)
    const wAfter = await readState(web.page)
    check('网页直链：横滑显示提示', !!wh && /[+-]\d+s/.test(wh), String(wh))
    check('网页直链：横滑后时间真正前进（未重置为 0）', wAfter.t > 1 && wAfter.t !== wBefore.t && !/0:00 \//.test(String(wAfter.timeText)), `t=${Number(wAfter.t).toFixed(2)} before=${Number(wBefore.t).toFixed(2)} time=${wAfter.timeText}`)
    check('网页直链：横滑后没有停在错误/卡住状态', !wAfter.msg, String(wAfter.msg))
    check('网页直链：无真实 console error', badLogs(web.logs).length === 0, badLogs(web.logs).slice(0, 3).join(' | '))
    await web.ctx.close()
  } finally {
    await browser.close().catch(() => {})
    try {
      process.kill(-preview.pid, 'SIGKILL')
    } catch {}
  }

  const pass = results.filter((r) => r.ok).length
  console.log(`\n${pass}/${results.length} 通过`)
  process.exit(pass === results.length ? 0 : 1)
}

main().catch((e) => {
  console.error('ERROR', e)
  process.exit(1)
})
