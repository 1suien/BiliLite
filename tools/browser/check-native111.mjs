#!/usr/bin/env node
/**
 * 浏览器验收（本机构建 0.4.111）：原生 ExoPlayer 作为默认播放内核
 *
 * 用 addInitScript 注入 window.__mockNativePlayer 模拟安卓原生插件（PlayerActivity + PlayerPlugin）：
 *   - 进入播放页（播放内核=自动）→ 自动调用一次 native open（带 videoUrl / videoUrls / audioUrls / at / title / rate），
 *     网页先不装载 web 播放器，状态提示「已从原生播放返回（m:ss），点 ▶ 继续播放」，返回位置落库
 *   - 返回后点 ▶ → 网页播放器接管，从返回位置继续播（不再自动弹原生）
 *   - 离开再进 → 原生再次以「上次位置」打开（at > 0）
 *   - 设置 → 播放 → 切「仅网页播放器」→ 进播放页不调原生，网页播放器直接播
 *   - 原生返回 error（模拟失败）→ 回落到网页播放器并弹错误 toast
 *   - 网页在播时点「原生播放」按钮 → 手动调原生，返回后位置同步
 *   - 无 console 错误
 *
 * 用法：node tools/browser/check-native111.mjs [--port 4248] [--headed]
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
const OUT = process.env.CHECK_NATIVE111_OUT || '/tmp/bililite-check-native111'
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

/** 注入：mock 原生播放器 + 20 秒 webm 顶替 mock:// 播放地址 */
const INIT = () => {
  window.__nativeMode = 'ok'
  window.__nativeCalls = []
  window.__nativeFail = null
  window.__mockNativePlayer = {
    open: async (o) => {
      window.__nativeCalls.push(o)
      await new Promise((r) => setTimeout(r, 250))
      const mode = window.__nativeMode || 'ok'
      if (mode === 'fail') return { position: 0, error: '模拟失败' }
      const at = Number(o && o.at) || 0
      if (mode === 'zero') return { position: 0 }
      return { position: Math.min(at + 3, 18) }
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
      g.fillText('native111 ' + (i / 10).toFixed(1) + 's', 24, 104)
    }, 100)
    const stream = c.captureStream(10)
    const rec = new MediaRecorder(stream)
    const chunks = []
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data) }
    const stopped = new Promise((r) => (rec.onstop = r))
    rec.start()
    await new Promise((r) => setTimeout(r, 20000))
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
          return { ...p, videos: [], audios: [], url, type: 'webm' }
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
      if (m.type() === 'error' && !/mock:\/\/|Content Security Policy|Fetch API cannot load mock|Failed to fetch @audio/.test(t)) realErrors.push(t)
    })
    page.on('pageerror', (e) => realErrors.push('pageerror: ' + e.message))
    await page.addInitScript(INIT)

    const videoState = () => page.evaluate(() => {
      const v = document.querySelector('.watch video')
      return v ? { t: Number(v.currentTime.toFixed(2)), paused: v.paused, dur: Number((v.duration || 0).toFixed(2)), src: !!v.currentSrc, ready: v.readyState } : null
    })
    const nativeCalls = () => page.evaluate(() => (window.__nativeCalls || []).map((o) => ({ at: o.at, title: o.title, rate: o.rate, videoUrl: !!o.videoUrl, videoUrls: (o.videoUrls || []).length, audioUrls: (o.audioUrls || []).length })))
    const statusText = () => page.evaluate(() => (document.querySelector('.player-msg')?.textContent || '').replace(/\s+/g, ' ').trim())
    const toastText = () => page.evaluate(() => Array.from(document.querySelectorAll('.toast, .toasts div')).map((e) => (e.textContent || '').trim()).join(' | '))
    const go = async (h) => { await page.evaluate((x) => { location.hash = x }, h); await wait(800) }
    const waitWebPlaying = (min = 0.5, timeout = 25000) => page.waitForFunction((m) => {
      const v = document.querySelector('.watch video')
      return v && !v.paused && v.currentTime > m
    }, min, { timeout }).catch(() => {})

    // 0) 设置 → 播放：有「播放内核」两项，默认「自动（原生优先）」选中
    await page.goto(`${BASE}?mock=1#/settings`, { waitUntil: 'domcontentloaded' })
    await skipSplash(page)
    await page.waitForSelector('[data-player-engine]', { timeout: 15000 }).catch(() => {})
    const eng = page.locator('[data-player-engine]')
    const autoChip = page.locator('[data-player-engine-opt="auto"]')
    const webChip = page.locator('[data-player-engine-opt="web"]')
    const engCount = await eng.count()
    const autoOn = (await autoChip.count()) ? (await autoChip.getAttribute('class')) || '' : ''
    const webOn = (await webChip.count()) ? (await webChip.getAttribute('class')) || '' : ''
    check('设置里找到「播放内核」两项', engCount === 1 && (await autoChip.count()) === 1 && (await webChip.count()) === 1)
    check('默认选中「自动（原生优先）」', /\bon\b/.test(autoOn) && !/\bon\b/.test(webOn), `auto=${autoOn.trim()} web=${webOn.trim()}`)
    await page.screenshot({ path: `${OUT}/0-settings-engine.png` })

    // 1) 直接进视频页（播放内核=自动）：自动调一次原生，带 at=0 / videoUrls / title / rate，网页先不装载播放器
    await page.goto(`${BASE}?mock=1#/video/${BVID}`, { waitUntil: 'domcontentloaded' })
    await skipSplash(page)
    await page.waitForFunction(() => (window.__nativeCalls || []).length >= 1, null, { timeout: 15000 }).catch(() => {})
    await wait(700)
    const calls1 = await nativeCalls()
    check('进入播放页自动调用一次原生播放器', calls1.length === 1, JSON.stringify(calls1[0] || null))
    check('原生参数：主线路+线路列表+请求起点 at=0', calls1[0] && calls1[0].videoUrl === true && calls1[0].videoUrls >= 1 && calls1[0].at === 0 && calls1[0].rate === 1, JSON.stringify(calls1[0] || null))
    const st1 = await statusText()
    const v1 = await videoState()
    check('原生返回后提示「已从原生播放返回（0:03），点 ▶ 继续播放」', /已从原生播放返回（0:03），点 ▶ 继续播放/.test(st1), st1)
    check('原生播放期间网页 <video> 未装载（无 src、暂停）', !!v1 && v1.src === false && v1.paused, JSON.stringify(v1))
    const saved1 = await page.evaluate(readProgress, BVID)
    check('原生返回位置写进本地数据库', !!saved1 && Math.abs(Number(saved1.seconds) - 3) < 1.2, saved1 ? `${Number(saved1.seconds).toFixed(2)}s` : 'null')
    await page.screenshot({ path: `${OUT}/1-native-returned.png` })

    // 2) 点 ▶：网页播放器装载，从返回位置（3s）继续播（不再自动弹原生）
    await page.locator('.stage-ui .btn.ghost.sm').first().click()
    await waitWebPlaying(3.3, 25000)
    await wait(400)
    const v2 = await videoState()
    const calls2 = await nativeCalls()
    check('点 ▶ 后网页播放器接管并从返回位置继续播', !!v2 && v2.t > 3.2 && v2.paused === false, v2 ? `t=${v2.t}s` : 'null')
    check('点 ▶ 后没有再弹原生播放器', calls2.length === 1, `${calls2.length} 次`)
    await page.screenshot({ path: `${OUT}/2-web-takes-over.png` })

    // 3) 播 3 秒左右 → 离开回学习页 → 进度落库
    await wait(3200)
    const v3 = await videoState()
    const leftAt = v3 ? v3.t : 0
    await page.locator('.side .nav-item').filter({ hasText: '学习' }).first().click()
    await wait(1200)
    const savedAfterLeave = await page.evaluate(readProgress, BVID)
    check('离开播放页时进度落库（≈ 离开时位置）', !!savedAfterLeave && Math.abs(Number(savedAfterLeave.seconds) - leftAt) < 2.2, savedAfterLeave ? `${Number(savedAfterLeave.seconds).toFixed(2)}s / 离开 ${leftAt.toFixed(2)}s` : 'null')

    // 4) 学习页「继续学习」第一条点回去：新实例自动原生打开，at=上次位置（> 0）
    await page.waitForFunction(() => !!document.querySelector('[data-continue-card]'), null, { timeout: 15000 }).catch(() => {})
    await page.locator('[data-continue-card]').first().click()
    await wait(900)
    await page.waitForFunction(() => (window.__nativeCalls || []).length >= 2, null, { timeout: 15000 }).catch(() => {})
    await wait(600)
    const calls3 = await nativeCalls()
    const st2 = await statusText()
    check('再次进入：原生以「上次位置」自动打开', calls3.length === 2 && calls3[1].at >= 3 && Math.abs(calls3[1].at - leftAt) < 2.5, `at=${calls3[1] ? calls3[1].at : 'null'} / 离开 ${leftAt.toFixed(2)}`)
    check('再次进入的返回提示与位置一致', /已从原生播放返回（0:\d\d），点 ▶ 继续播放/.test(st2), st2)
    await page.screenshot({ path: `${OUT}/3-native-reopen.png` })

    // 5) 设置切「仅网页播放器」→ 进播放页不再调原生，网页播放器直接播
    await go('#/settings')
    await skipSplash(page)
    await page.waitForSelector('[data-player-engine-opt="web"]', { timeout: 15000 }).catch(() => {})
    await webChip.click()
    await wait(300)
    const webOn2 = (await webChip.getAttribute('class')) || ''
    check('设置切到「仅网页播放器」', /\bon\b/.test(webOn2), webOn2.trim())
    await page.goto(`${BASE}?mock=1#/video/${BVID2}`, { waitUntil: 'domcontentloaded' })
    await skipSplash(page)
    await wait(900)
    await waitWebPlaying(0.5, 25000)
    const calls4 = await nativeCalls()
    const v4 = await videoState()
    check('仅网页播放器模式：不调用原生', calls4.length === 2, `${calls4.length} 次`)
    check('仅网页播放器模式：网页播放器正常播放', !!v4 && v4.paused === false && v4.t > 0.5, v4 ? `t=${v4.t}s` : 'null')
    await page.screenshot({ path: `${OUT}/4-web-only-mode.png` })

    // 6) 手动「原生播放」按钮（网页在播时点）→ 调原生，返回后位置同步回网页
    await page.evaluate(() => { window.__nativeMode = 'ok' })
    const beforeManual = await videoState()
    // 操作行默认折叠（标题栏点一下「展开」才出现收藏 / 原生播放等按钮）
    if (await page.locator('.head-collapsed').count()) {
      await page.locator('.head-collapsed').first().click()
      await wait(300)
    }
    const manualBtn = page.locator('button').filter({ hasText: '原生播放' }).first()
    check('操作行有「原生播放」按钮', (await manualBtn.count()) === 1)
    await manualBtn.click()
    await page.waitForFunction(() => (window.__nativeCalls || []).length >= 3, null, { timeout: 15000 }).catch(() => {})
    await wait(600)
    const calls5 = await nativeCalls()
    const v5 = await videoState()
    const expectAt = beforeManual ? beforeManual.t : 0
    check('手动「原生播放」把当前位置传给原生', calls5.length === 3 && calls5[2].at > 0, `at=${calls5[2] ? calls5[2].at : 'null'} / 点前 ${expectAt.toFixed(2)}s`)
    check('手动原生返回后网页位置同步（±2.5s）', !!v5 && Math.abs(v5.t - (expectAt + 3)) < 2.5, v5 ? `t=${v5.t}s` : 'null')
    await page.screenshot({ path: `${OUT}/5-manual-native.png` })

    // 7) 原生失败回退（新开一页、干净进度）：原生返回 error → 回落网页播放器 + 错误 toast
    const page2 = await browser.newPage({ viewport: { width: 1220, height: 800 } })
    page2.on('console', (m) => {
      const t = m.text()
      if (m.type() === 'error' && !/mock:\/\/|Content Security Policy|Fetch API cannot load mock|Failed to fetch @audio/.test(t)) realErrors.push(t)
    })
    page2.on('pageerror', (e) => realErrors.push('pageerror: ' + e.message))
    await page2.addInitScript(INIT)
    await page2.addInitScript(() => { window.__nativeMode = 'fail' })
    await page2.goto(`${BASE}?mock=1#/video/${BVID2}`, { waitUntil: 'domcontentloaded' })
    await skipSplash(page2)
    await page2.waitForFunction(() => (window.__nativeCalls || []).length >= 1, null, { timeout: 15000 }).catch(() => {})
    const failToastSeen = await page2
      .waitForFunction(() => Array.from(document.querySelectorAll('.toast')).some((e) => /原生播放失败，改用网页播放：模拟失败/.test(e.textContent || '')), null, { timeout: 4000 })
      .then(() => true)
      .catch(() => false)
    await page2.waitForFunction(() => {
      const v = document.querySelector('.watch video')
      return v && !v.paused && v.currentTime > 0.3
    }, null, { timeout: 20000 }).catch(() => {})
    await wait(400)
    const failCalls = await page2.evaluate(() => (window.__nativeCalls || []).length)
    const v6 = await page2.evaluate(() => {
      const v = document.querySelector('.watch video')
      return v ? { t: Number(v.currentTime.toFixed(2)), paused: v.paused } : null
    })
    check('原生返回失败时：错误提示「原生播放失败，改用网页播放：模拟失败」', failToastSeen)
    check('原生失败后自动回落到网页播放器并播放', failCalls === 1 && !!v6 && v6.paused === false && v6.t > 0.3, `calls=${failCalls} video=${JSON.stringify(v6)}`)
    await page2.screenshot({ path: `${OUT}/6-native-fail-fallback.png` })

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
  console.error('check-native111 失败：', e && e.stack ? e.stack : e)
  process.exit(1)
})
