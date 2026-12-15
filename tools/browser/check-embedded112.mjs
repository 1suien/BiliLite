#!/usr/bin/env node
/**
 * 浏览器验收（本机构建 0.4.112）：嵌入式原生 ExoPlayer（画面在页面播放区里，不跳全屏原生页）
 *
 * 用 addInitScript 注入 window.__mockNativePlayer（模拟 PlayerPlugin 的 embed* 方法）：
 *   - 进播放页（播放内核=自动）→ 调用 embedStart（带 videoUrl/videoUrls/at/rect/bg），不调全屏 open
 *   - html.native-video-on 生效（WebView 透明露出下面的原生画面）、网页 <video> 隐藏且无 src
 *   - 网页控制条/进度/倍速/清晰度/分P 照旧可用：暂停/播放/拖动/倍速都转成 embedPause/embedPlay/embedSeek/embedSetRate
 *   - 滚动页面 → embedSetRect 跟着更新（原生画面与播放区对齐）
 *   - 页面内切清晰度 → 重新 embedStart（带当前位置）
 *   - 离开播放页 → embedStop + 进度落库；从「继续学习」回来 → embedStart 的 at = 上次位置 + 续播提示
 *   - 设置切「仅网页播放器」→ 不调用 embed*，网页播放器正常播
 *   - 原生 embedStart 抛错 → 提示「原生播放失败，改用网页播放：模拟失败」并回落网页播放器
 *
 * 用法：node tools/browser/check-embedded112.mjs [--port 4248] [--headed]
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const APP = resolve(ROOT, 'app')
const argv = process.argv.slice(2)
const argPort = argv.indexOf('--port')
const PORT = argPort >= 0 ? Number(argv[argPort + 1]) : 4248
const HEADED = argv.includes('--headed')
const BASE = `http://127.0.0.1:${PORT}/`
const OUT = process.env.CHECK_EMBEDDED112_OUT || '/tmp/bililite-check-embedded112'
const BVID = 'BV1mock0001'
const BVID2 = 'BV1mock0002'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

function browserEnv() {
  const env = { ...process.env }
  const libDir = resolve(ROOT, 'tools/browser/chromium-libs/root/usr/lib/aarch64-linux-gnu')
  const fontConf = resolve(ROOT, 'tools/browser/fonts.conf')
  if (existsSync(libDir)) env.LD_LIBRARY_PATH = [libDir, env.LD_LIBRARY_PATH, '/usr/lib/aarch64-linux-gnu'].filter(Boolean).join(':')
  if (existsSync(fontConf)) { env.FONTCONFIG_FILE = fontConf; env.FONTCONFIG_PATH = resolve(ROOT, 'tools/browser') }
  env.HOME = env.HOME || '/tmp/pw-home'
  return env
}

async function waitServer(url, timeoutMs = 30000) {
  const t0 = Date.now()
  while (Date.now() - t0 < timeoutMs) {
    try {
      const r = await fetch(url)
      if (r.ok || r.status === 404) return true
    } catch {}
    await wait(300)
  }
  return false
}

/** 注入：mock 原生嵌入播放器 + 8 秒 webm 顶替 mock:// 播放地址（网页回退时也能播） */
const INIT = () => {
  window.__nativeMode = 'ok'
  window.__openCalls = []
  window.__embedCalls = { start: [], rects: [], seek: [], rate: [], volume: [], muted: [], play: 0, pause: 0, stop: 0 }
  const E = { pwr: false, base: 0, t0: 0, rate: 1, vol: 1, muted: false, stopped: true, error: '' }
  const now = () => performance.now()
  const posNow = () => (E.pwr ? E.base + ((now() - E.t0) / 1000) * E.rate : E.base)
  const state = () => ({
    ok: !E.stopped,
    position: posNow(),
    duration: 0,
    buffered: posNow() + 6,
    isPlaying: E.pwr,
    playWhenReady: E.pwr,
    ended: false,
    error: E.error,
  })
  window.__embedPos = () => posNow()
  window.__mockNativePlayer = {
    // 全屏原生页（手动按钮/0.4.111 自动弹）——0.4.112 进页面不应该调它
    open: async (o) => {
      window.__openCalls.push({ at: o && o.at })
      await new Promise((r) => setTimeout(r, 120))
      return { position: Math.min((Number(o && o.at) || 0) + 3, 60), error: '' }
    },
    embedStart: async (o) => {
      if ((window.__nativeMode || 'ok') === 'fail') {
        window.__embedCalls.start.push({ failed: true, at: Number(o && o.at) || 0 })
        throw new Error('模拟失败')
      }
      window.__embedCalls.start.push({
        videoUrl: !!o.videoUrl,
        videoUrls: (o.videoUrls || []).length,
        audioUrls: (o.audioUrls || []).length,
        at: Number(o.at) || 0,
        rate: o.rate,
        volume: o.volume,
        muted: !!o.muted,
        rect: { x: o.rect && o.rect.x, y: o.rect && o.rect.y, w: o.rect && o.rect.w, h: o.rect && o.rect.h },
        bg: o.bg,
      })
      E.stopped = false
      E.error = ''
      E.base = Number(o.at) || 0
      E.t0 = now()
      E.rate = Number(o.rate) || 1
      E.vol = o.volume ?? 1
      E.muted = !!o.muted
      E.pwr = o.autoplay !== false
      return state()
    },
    embedSetRect: async (r) => {
      window.__embedCalls.rects.push({ x: r.x, y: r.y, w: r.w, h: r.h })
      return {}
    },
    embedPlay: async () => {
      E.base = posNow()
      E.t0 = now()
      E.pwr = true
      window.__embedCalls.play += 1
      return state()
    },
    embedPause: async () => {
      E.base = posNow()
      E.pwr = false
      window.__embedCalls.pause += 1
      return state()
    },
    embedSeek: async (o) => {
      E.base = Number(o && o.sec) || 0
      E.t0 = now()
      window.__embedCalls.seek.push(E.base)
      return state()
    },
    embedSetRate: async (o) => {
      E.rate = Number(o && o.rate) || 1
      window.__embedCalls.rate.push(E.rate)
      return state()
    },
    embedSetVolume: async (o) => {
      E.vol = Number(o && o.volume)
      window.__embedCalls.volume.push(E.vol)
      return state()
    },
    embedSetMuted: async (o) => {
      E.muted = !!(o && o.muted)
      window.__embedCalls.muted.push(E.muted)
      return state()
    },
    embedGetState: async () => state(),
    embedStop: async () => {
      E.base = posNow()
      E.pwr = false
      E.stopped = true
      window.__embedCalls.stop += 1
      return state()
    },
  }
  const media = (async () => {
    const c = document.createElement('canvas')
    c.width = 320
    c.height = 180
    const g = c.getContext('2d')
    let i = 0
    const timer = setInterval(() => {
      i += 1
      g.fillStyle = `hsl(${(i * 24) % 360},70%,42%)`
      g.fillRect(0, 0, 320, 180)
      g.fillStyle = '#fff'
      g.font = 'bold 28px sans-serif'
      g.fillText('embed112 ' + (i / 10).toFixed(1) + 's', 24, 104)
    }, 100)
    const stream = c.captureStream(10)
    const rec = new MediaRecorder(stream)
    const chunks = []
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data) }
    const stopped = new Promise((r) => (rec.onstop = r))
    rec.start()
    await new Promise((r) => setTimeout(r, 8000))
    rec.stop()
    clearInterval(timer)
    await stopped
    return URL.createObjectURL(new Blob(chunks, { type: 'video/webm' }))
  })()
  window.__testMedia = media
  let installed
  Object.defineProperty(window, 'bili', {
    configurable: true,
    get: () => installed,
    set: (nv) => {
      const orig = nv && nv.video && nv.video.playurl
      if (orig) {
        nv.video.playurl = async function (...args) {
          const p = await orig.apply(this, args)
          const url = await window.__testMedia
          return { ...p, acceptQuality: [80, 64], videos: [], audios: [], url, type: 'webm' }
        }
      }
      installed = nv
    },
  })
}

/** 读 IndexedDB 里这条视频的进度行（按 updatedAt 取最新一条） */
const readProgress = (bvid) => new Promise((res) => {
  const q = indexedDB.open('study-bili')
  q.onsuccess = () => {
    const db = q.result
    const rows = []
    const tx = db.transaction('progress', 'readonly')
    const req = tx.objectStore('progress').openCursor()
    req.onsuccess = () => {
      const cur = req.result
      if (!cur) { db.close(); rows.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)); res(rows[0] || null); return }
      const v = cur.value
      if (String(v.bvid) === String(bvid)) rows.push({ key: v.key, cid: v.cid, page: v.page, seconds: v.seconds, duration: v.duration, completed: v.completed, updatedAt: v.updatedAt })
      cur.continue()
    }
  }
  q.onerror = () => res(null)
})

async function skipSplash(page) {
  for (let i = 0; i < 30; i++) {
    const vis = await page.evaluate(() => !!document.getElementById('boot-splash'))
    if (!vis) return
    await page.keyboard.press('Escape').catch(() => {})
    await page.mouse.click(10, 10).catch(() => {})
    await wait(120)
  }
}

const results = []
const check = (name, ok, extra = '') => {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`)
}

const BAD_ERR = /mock:\/\/|Content Security Policy|Fetch API cannot load mock|Failed to fetch @audio/

async function main() {
  if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true })
  const preview = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
    cwd: APP, stdio: 'ignore', detached: true, env: { ...process.env },
  })
  preview.unref()
  let browser
  try {
    if (!(await waitServer(BASE))) throw new Error('vite preview 没起来')
    browser = await chromium.launch({ env: browserEnv(), args: ['--autoplay-policy=no-user-gesture-required'], headless: !HEADED })
    const page = await browser.newPage({ viewport: { width: 1220, height: 800 } })
    const realErrors = []
    page.on('console', (m) => {
      const t = m.text()
      if (m.type() === 'error' && !BAD_ERR.test(t)) realErrors.push(t)
    })
    page.on('pageerror', (e) => realErrors.push('pageerror: ' + e.message))
    await page.addInitScript(INIT)

    const embedCalls = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__embedCalls || {})))
    const embedPos = () => page.evaluate(() => Number((window.__embedPos && window.__embedPos()) || 0))
    const openCalls = () => page.evaluate(() => (window.__openCalls || []).length)
    const timeText = () => page.evaluate(() => (document.querySelector('.player-ctl .time')?.textContent || '').trim())
    const firstSec = async () => {
      const t = await timeText()
      const m = t.match(/^(\d+):(\d+)/)
      return m ? Number(m[1]) * 60 + Number(m[2]) : -1
    }
    const videoState = () => page.evaluate(() => {
      const v = document.querySelector('.watch video')
      return v ? { t: Number(v.currentTime.toFixed(2)), paused: v.paused, src: !!v.currentSrc } : null
    })
    const toastText = () => page.evaluate(() => Array.from(document.querySelectorAll('.toast, .toasts div')).map((e) => (e.textContent || '').trim()).join(' | '))
    const shot = async (name, bg = '#0f0f0f') => {
      // 先把鼠标移到画面上，让控制条显示出来再拍
      await page.mouse.move(400, 300)
      await wait(280)
      // 页面背景在 native-video-on 下是透明的（真实设备由原生容器垫底），截图时临时补个底色
      await page.evaluate((bgColor) => {
        const st = document.createElement('style')
        st.id = '__shot_bg'
        st.textContent = `html.native-video-on, html.native-video-on body { background:${bgColor} !important } html.native-video-on .player-stage { background:#000 !important } html.native-video-on .player-wrap { border-color:${bgColor} !important }`
        document.head.appendChild(st)
      }, bg)
      await page.screenshot({ path: `${OUT}/${name}` })
      await page.evaluate(() => document.getElementById('__shot_bg')?.remove())
    }
    const go = async (h) => { await page.evaluate((x) => { location.hash = x }, h); await wait(900) }

    // 0) 设置 → 播放：「播放内核」两项，默认「自动（原生优先）」，文案说明是「嵌进播放区」
    await page.goto(`${BASE}?mock=1#/settings`, { waitUntil: 'domcontentloaded' })
    await skipSplash(page)
    await page.waitForSelector('[data-player-engine]', { timeout: 15000 }).catch(() => {})
    const autoChip = page.locator('[data-player-engine-opt="auto"]')
    const webChip = page.locator('[data-player-engine-opt="web"]')
    const engCount = await page.locator('[data-player-engine]').count()
    const autoOn = (await autoChip.count()) ? (await autoChip.getAttribute('class')) || '' : ''
    const webOn = (await webChip.count()) ? (await webChip.getAttribute('class')) || '' : ''
    const hint = await page.locator('[data-player-engine]').locator('xpath=following-sibling::p[1]').textContent().catch(() => '')
    check('设置里找到「播放内核」两项', engCount === 1 && (await autoChip.count()) === 1 && (await webChip.count()) === 1)
    check('默认选中「自动（原生优先）」', /\bon\b/.test(autoOn) && !/\bon\b/.test(webOn), `auto=${autoOn.trim()} web=${webOn.trim()}`)
    check('播放内核说明已改成「嵌进播放区」', /嵌进播放区/.test(hint || ''), (hint || '').slice(0, 40))
    await page.screenshot({ path: `${OUT}/0-settings-engine.png` })

    // 1) 进视频页（播放内核=自动）：调 embedStart（不调全屏 open），页面进入原生嵌入态
    await page.goto(`${BASE}?mock=1#/video/${BVID}`, { waitUntil: 'domcontentloaded' })
    await skipSplash(page)
    await page.waitForFunction(() => (window.__embedCalls && window.__embedCalls.start || []).length >= 1, null, { timeout: 25000 }).catch(() => {})
    await wait(900)
    const c1 = await embedCalls()
    const oc1 = await openCalls()
    check('进入播放页调用 embedStart 一次', (c1.start || []).length === 1, JSON.stringify(c1.start[0] || null))
    check('没有调用全屏原生页 open', oc1 === 0, `${oc1} 次`)
    check(
      'embedStart 参数：主线路+线路列表+起点 0+播放区矩形+背景色',
      !!c1.start[0] && c1.start[0].videoUrl === true && c1.start[0].videoUrls >= 1 && c1.start[0].at === 0 && c1.start[0].rect.w > 200 && c1.start[0].rect.h > 100 && /^#/.test(String(c1.start[0].bg || '')),
      JSON.stringify(c1.start[0] || null)
    )
    // 0.4.113：深色主题下底色应是主题 --bg(#0a0a0b)，不是透明黑 #000000
    check('深色主题：embedStart 背景色 = 主题底色 #0a0a0b', c1.start[0] && c1.start[0].bg === '#0a0a0b', `bg=${c1.start[0] && c1.start[0].bg}`)
    const htmlCls = await page.evaluate(() => document.documentElement.className)
    check('html 加上 native-video-on（WebView 变透明）', /native-video-on/.test(htmlCls), htmlCls)
    const stageBg = await page.evaluate(() => {
      const e = document.querySelector('.player-stage')
      return e ? getComputedStyle(e).backgroundColor : ''
    })
    check('播放区背景透明（露出下面的原生画面）', /rgba\(0, 0, 0, 0\)|transparent/.test(stageBg), stageBg)
    const v1 = await videoState()
    check('网页 <video> 隐藏且未装载', !!v1 && v1.src === false, JSON.stringify(v1))
    const sec0 = await firstSec()

    // 2) 时间往前走（原生在播 → onTime 驱动网页时间/进度）
    await wait(1500)
    const sec1 = await firstSec()
    const pos1 = await embedPos()
    check('时间显示随原生播放前进', sec0 >= 0 && sec1 > sec0, `${sec0}s → ${sec1}s（原生位置 ${pos1.toFixed(2)}s）`)
    await shot('1-embedded-playing.png')

    // 3) 暂停 / 继续（网页按钮 → embedPause / embedPlay）
    await page.mouse.move(400, 300)
    await wait(120)
    await page.locator('button[title="暂停"]').first().click()
    await wait(500)
    const pausedCalls = (await embedCalls()).pause || 0
    const secP1 = await firstSec()
    await wait(700)
    const secP2 = await firstSec()
    check('点暂停 → 调 embedPause，时间停住', pausedCalls >= 1 && secP2 === secP1, `pause=${pausedCalls} time=${secP1}s→${secP2}s`)
    await page.mouse.move(400, 300)
    await wait(120)
    await page.locator('button[title="播放"]').first().click()
    await wait(900)
    const playCalls = (await embedCalls()).play || 0
    const secP3 = await firstSec()
    check('点播放 → 调 embedPlay，时间继续走', playCalls >= 1 && secP3 >= secP2, `play=${playCalls} time=${secP2}s→${secP3}s`)

    // 4) 拖动进度条 → embedSeek（≈ 60% 时长）
    const durSec = await page.evaluate(() => {
      const m = (document.querySelector('.player-ctl .time')?.textContent || '').match(/\/\s*(\d+):(\d+)/)
      return m ? Number(m[1]) * 60 + Number(m[2]) : 0
    })
    await page.mouse.move(400, 300)
    await wait(120)
    const box = await page.locator('.progress').first().boundingBox()
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.up()
    await wait(700)
    const seekArr = (await embedCalls()).seek || []
    const seekTo = seekArr.length ? seekArr[seekArr.length - 1] : -1
    check('拖动进度条 → embedSeek 到约 60% 位置', seekTo > 0 && Math.abs(seekTo - durSec * 0.6) < Math.max(4, durSec * 0.05), `seek=${seekTo.toFixed(2)} / 60%=${(durSec * 0.6).toFixed(2)}`)
    await page.mouse.move(400, 300)
    await wait(120)
    await page.locator('button[title="暂停"]').first().click()
    await wait(400)
    const secSeek = await firstSec()
    check('拖动后时间显示跟随（≈ seek 位置）', Math.abs(secSeek - seekTo) < 4, `${secSeek}s vs ${seekTo.toFixed(2)}s`)

    // 5) 倍速（网页倍速按钮 → embedSetRate）
    await page.mouse.move(400, 300)
    await wait(120)
    await page.locator('button[title="倍速"]').first().click()
    await wait(250)
    await page.locator('.ctl-menu .mi').filter({ hasText: /^2x$/ }).first().click()
    await wait(400)
    const rates = (await embedCalls()).rate || []
    const rateBtn = await page.locator('button[title="倍速"]').first().textContent()
    check('切 2 倍速 → embedSetRate(2)，倍速按钮变 2x', rates.includes(2) && /2x/.test(rateBtn || ''), `rates=${JSON.stringify(rates)} btn=${(rateBtn || '').trim()}`)

    // 6) 滚动页面 → embedSetRect 跟着更新（原生画面贴住播放区）
    const rects0 = (await embedCalls()).rects || []
    const rectY0 = rects0.length ? rects0[rects0.length - 1].y : 0
    await page.evaluate(() => { const sc = document.querySelector('.scroll'); if (sc) sc.scrollTop = 160 })
    await wait(600)
    const rects1 = (await embedCalls()).rects || []
    const rectY1 = rects1.length ? rects1[rects1.length - 1].y : 0
    check('滚动后 embedSetRect 更新（y 变小，跟随播放区）', rects1.length > rects0.length && rectY1 < rectY0, `rects ${rects0.length}→${rects1.length} y ${rectY0}→${rectY1}`)

    // 7) 页面内切清晰度 → 重新 embedStart（带当前位置）
    const secBeforeQ = await firstSec()
    await page.locator('.media-toolbar .chip').filter({ hasText: '720P' }).first().click()
    await page.waitForFunction(() => (window.__embedCalls.start || []).length >= 2, null, { timeout: 15000 }).catch(() => {})
    await wait(900)
    const c2 = await embedCalls()
    const qAt = c2.start[1] ? c2.start[1].at : -1
    check('切清晰度 → 重新 embedStart（第二次，at≈当前进度）', (c2.start || []).length === 2 && qAt > 0 && Math.abs(qAt - secBeforeQ) < 4, `start=${(c2.start || []).length} at=${qAt} before=${secBeforeQ}s`)
    await page.mouse.move(400, 300)
    await wait(120)
    if (await page.locator('button[title="暂停"]').count()) await page.locator('button[title="暂停"]').first().click()
    await wait(500)

    // 8) 离开播放页 → embedStop + 进度落库
    const posLeave = await embedPos()
    await page.locator('.side .nav-item').filter({ hasText: '学习' }).first().click()
    await wait(1400)
    const c3 = await embedCalls()
    const htmlAfter = await page.evaluate(() => document.documentElement.className)
    const savedAfterLeave = await page.evaluate(readProgress, BVID)
    check('离开播放页 → embedStop 且去掉 native-video-on', (c3.stop || 0) >= 1 && !/native-video-on/.test(htmlAfter), `stop=${c3.stop} cls=${htmlAfter}`)
    check('离开时进度落库（≈ 离开时原生位置）', !!savedAfterLeave && Math.abs(Number(savedAfterLeave.seconds) - posLeave) < 3, savedAfterLeave ? `${Number(savedAfterLeave.seconds).toFixed(2)}s / 原生 ${posLeave.toFixed(2)}s` : 'null')

    // 9) 从「继续学习」回来 → embedStart 的 at = 上次位置，且出现续播提示
    await page.waitForFunction(() => !!document.querySelector('[data-continue-card]'), null, { timeout: 15000 }).catch(() => {})
    await page.locator('[data-continue-card]').first().click()
    await wait(900)
    await page.waitForFunction(() => (window.__embedCalls.start || []).length >= 3, null, { timeout: 25000 }).catch(() => {})
    await wait(900)
    const c4 = await embedCalls()
    const reAt = c4.start[2] ? c4.start[2].at : -1
    const tip = await page.evaluate(() => (document.querySelector('[data-resume-tip]')?.textContent || '').replace(/\s+/g, ' ').trim())
    check('从继续学习回来 → 新 embedStart 的 at ≈ 上次位置', (c4.start || []).length === 3 && reAt >= 1 && Math.abs(reAt - posLeave) < 4, `at=${reAt} / 上次 ${posLeave.toFixed(2)}s`)
    check('出现续播提示「已从上次看到」', /已从上次看到/.test(tip), tip)
    await shot('2-resume-tip.png')

    // 9.5) 0.4.113：切浅色主题再进播放页 → embedStart 背景色应跟着变浅（#f6f6f7）
    await go('#/settings')
    await skipSplash(page)
    const lightChip = page.locator('button.chip', { hasText: '浅色' }).first()
    await lightChip.click()
    await wait(300)
    const themeNow = await page.evaluate(() => document.documentElement.dataset.theme || '')
    check('切到浅色主题（html[data-theme=light]）', themeNow === 'light', `theme=${themeNow}`)
    await page.goto('about:blank')
    await page.goto(`${BASE}?mock=1#/video/${BVID}`, { waitUntil: 'domcontentloaded' })
    await skipSplash(page)
    // 新文档（about:blank 后重新进）→ __embedCalls 重新从 0 计
    await page.waitForFunction(() => (window.__embedCalls && window.__embedCalls.start || []).length >= 1, null, { timeout: 25000 }).catch(() => {})
    await wait(900)
    const cLight = await embedCalls()
    check('浅色主题：embedStart 背景色 = #f6f6f7（不再漆黑）', cLight.start[0] && cLight.start[0].bg === '#f6f6f7', `bg=${cLight.start[0] && cLight.start[0].bg}`)
    await shot('5-light-bg.png', '#f6f6f7')

    // 10) 设置切「仅网页播放器」→ 不调 embed*，网页播放器正常播
    await go('#/settings')
    await skipSplash(page)
    await page.waitForSelector('[data-player-engine-opt="web"]', { timeout: 15000 }).catch(() => {})
    await webChip.click()
    await wait(300)
    const webOn2 = (await webChip.getAttribute('class')) || ''
    check('设置切到「仅网页播放器」', /\bon\b/.test(webOn2), webOn2.trim())
    // 先在干净文档里进（避免上一段原生会话留下的小窗/续播状态干扰）
    await page.goto('about:blank')
    await page.goto(`${BASE}?mock=1#/video/${BVID2}`, { waitUntil: 'domcontentloaded' })
    await skipSplash(page)
    await wait(900)
    await page.waitForFunction(() => {
      const v = document.querySelector('.watch video')
      return v && !v.paused && v.currentTime > 0.5
    }, null, { timeout: 30000 }).catch(() => {})
    await wait(400)
    const c5 = await embedCalls()
    const v5 = await videoState()
    const cls5 = await page.evaluate(() => document.documentElement.className)
    check('仅网页播放器模式：不调用 embed*', (c5.start || []).length === 0, `${(c5.start || []).length} 次`)
    check('仅网页播放器模式：网页播放器正常播放', !!v5 && v5.paused === false && v5.t > 0.5 && !/native-video-on/.test(cls5), v5 ? `t=${v5.t}s` : 'null')
    await page.screenshot({ path: `${OUT}/3-web-only-mode.png` })

    // 11) 原生启动失败 → 提示并回落网页播放器（新开一页、干净进度）
    const page2 = await browser.newPage({ viewport: { width: 1220, height: 800 } })
    page2.on('console', (m) => {
      const t = m.text()
      if (m.type() === 'error' && !BAD_ERR.test(t)) realErrors.push(t)
    })
    page2.on('pageerror', (e) => realErrors.push('pageerror: ' + e.message))
    await page2.addInitScript(INIT)
    await page2.addInitScript(() => { window.__nativeMode = 'fail' })
    await page2.goto(`${BASE}?mock=1#/video/${BVID2}`, { waitUntil: 'domcontentloaded' })
    await skipSplash(page2)
    const failToastSeen = await page2
      .waitForFunction(() => Array.from(document.querySelectorAll('.toast')).some((e) => /原生播放失败，改用网页播放：模拟失败/.test(e.textContent || '')), null, { timeout: 30000 })
      .then(() => true)
      .catch(() => false)
    await page2.waitForFunction(() => {
      const v = document.querySelector('.watch video')
      return v && !v.paused && v.currentTime > 0.3
    }, null, { timeout: 30000 }).catch(() => {})
    await wait(500)
    const failCalls = await page2.evaluate(() => ({
      starts: (window.__embedCalls && window.__embedCalls.start ? window.__embedCalls.start.length : 0),
      stops: (window.__embedCalls && window.__embedCalls.stop) || 0,
    }))
    const v6 = await page2.evaluate(() => {
      const v = document.querySelector('.watch video')
      return v ? { t: Number(v.currentTime.toFixed(2)), paused: v.paused } : null
    })
    const cls6 = await page2.evaluate(() => document.documentElement.className)
    const failToast = await page2.evaluate(() => Array.from(document.querySelectorAll('.toast')).map((e) => (e.textContent || '').trim()).join(' | '))
    check('原生启动失败：toast「原生播放失败，改用网页播放：模拟失败」', failToastSeen, failToast.slice(0, 80))
    check('原生失败后自动回落网页播放器并播放', !!v6 && v6.paused === false && v6.t > 0.3 && !/native-video-on/.test(cls6) && failCalls.starts >= 1, `video=${JSON.stringify(v6)} starts=${failCalls.starts}`)
    await page2.screenshot({ path: `${OUT}/4-native-fail-fallback.png` })

    check('无真实 console 错误', realErrors.length === 0, realErrors.slice(0, 2).join(' | '))
  } finally {
    if (browser) await browser.close().catch(() => {})
    try { process.kill(-preview.pid, 'SIGKILL') } catch {}
  }
  const passed = results.filter((r) => r.ok).length
  console.log(`\n${passed}/${results.length} passed`)
  if (passed !== results.length) process.exit(1)
}

main().catch((e) => {
  console.error('check-embedded112 失败：', e && e.stack ? e.stack : e)
  process.exit(1)
})
