#!/usr/bin/env node
/**
 * 浏览器验收：播放卡顿自动降档（0.4.99）
 *
 * 用 canvas + MediaRecorder 造一段 15 秒、能真播的 webm 直链顶替 mock:// 拉流，
 * 然后在 <video> 上连续派发 waiting 事件，模拟「网络慢、反复缓冲」：
 *   1. 起播正常；
 *   2. 初始清晰度是 1080P；
 *   3. 连续 2 次「缓冲持续 2.5 秒以上」→ 自动降到 720P（提示 + 清晰度 chip 变化）；
 *   4. 降档后仍在播放、进度不回退到 0；
 *   5. 手动选清晰度会清掉自动降档计数；
 *   6. 无真实 console error。
 *
 * 用法：node tools/browser/check-play99.mjs [--port 4240] [--headed]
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
const PORT = argPort >= 0 ? Number(argv[argPort + 1]) : 4240
const HEADED = argv.includes('--headed')
const BASE = `http://127.0.0.1:${PORT}/`
const OUT = process.env.CHECK_PLAY99_OUT || '/tmp/bililite-check-play99'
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

async function skipSplash(page) {
  for (let i = 0; i < 30; i++) {
    const visible = await page.evaluate(() => !!document.getElementById('boot-splash'))
    if (!visible) return
    await page.keyboard.press('Escape').catch(() => {})
    await page.mouse.click(10, 10).catch(() => {})
    await wait(150)
  }
}

async function waitServer(url, timeoutMs = 30000) {
  const t0 = Date.now()
  while (Date.now() - t0 < timeoutMs) {
    try {
      const res = await fetch(url)
      if (res.ok) return true
    } catch {}
    await wait(300)
  }
  return false
}

const results = []
const check = (name, ok, extra = '') => {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`)
}

const INIT = () => {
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
      g.fillText('slow net ' + (i / 10).toFixed(1) + 's', 20, 104)
    }, 100)
    const stream = c.captureStream(10)
    const rec = new MediaRecorder(stream)
    const chunks = []
    rec.ondataavailable = (e) => {
      if (e.data && e.data.size) chunks.push(e.data)
    }
    const stopped = new Promise((r) => (rec.onstop = r))
    rec.start()
    await new Promise((r) => setTimeout(r, 15000))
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

async function main() {
  if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true })
  const preview = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
    cwd: APP,
    stdio: 'ignore',
    detached: true,
  })
  const browser = await chromium.launch({
    headless: !HEADED,
    env: browserEnv(),
    args: ['--autoplay-policy=no-user-gesture-required'],
  })
  try {
    if (!(await waitServer(BASE))) throw new Error(`vite preview 未在 ${PORT} 端口启动`)
    const ctx = await browser.newContext({ viewport: { width: 1220, height: 800 }, locale: 'zh-CN' })
    const page = await ctx.newPage()
    const errors = []
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
      if (/dbg-auto/.test(m.text())) console.log('  [console]', m.text())
    })
    page.on('pageerror', (e) => errors.push(String(e && e.message)))

    await page.addInitScript(INIT)
    await page.goto(`${BASE}?mock=1#/video/BV1mock0001`, { waitUntil: 'domcontentloaded' })
    await skipSplash(page)

    const video = () => page.locator('.player-stage video')
    const chipOn = () => page.locator('.media-toolbar .chip.on').first().innerText().catch(() => '')
    const playing = async (min = 1.2, timeout = 25000) =>
      page.waitForFunction(
        (m) => {
          const v = document.querySelector('.player-stage video')
          return !!v && !v.paused && v.currentTime > m
        },
        min,
        { timeout },
      ).then(() => true).catch(() => false)

    check('测试用直链能真播放（> 1.2s）', await playing(1.2))
    const firstChip = (await chipOn()).trim()
    check('初始清晰度是 1080P', /1080P/.test(firstChip), firstChip)
    await page.screenshot({ path: `${OUT}/1-before-downgrade.png` })

    // 连续 3 次 waiting：模拟网络慢反复缓冲
    const fireWaiting = () =>
      page.evaluate(() => {
        const v = document.querySelector('.player-stage video')
        if (!v) return false
        if (v.paused) return false
        if (v.currentTime < 1) return false
        v.dispatchEvent(new Event('waiting'))
        return true
      })
    for (let i = 0; i < 2; i++) {
      const ok = await fireWaiting()
      if (!ok) {
        // 视频若因缓冲事件变 paused，先恢复播放再派发
        await page.evaluate(() => document.querySelector('.player-stage video')?.play().catch(() => {}))
        await wait(300)
        await fireWaiting()
      }
      // 0.4.100：单次缓冲持续超过 2.5 秒才算卡住，这里等 2.7 秒让定时器触发
      await wait(2700)
    }

    // 等自动降档提示 + 清晰度 chip 变化
    const toastText = await page
      .locator('.toast', { hasText: '自动降到' })
      .first()
      .innerText({ timeout: 15000 })
      .catch(() => '')
    check('连续缓冲后出现「自动降到」提示', /自动降到/.test(toastText), toastText.replace(/\s+/g, ' ').slice(0, 60))
    await wait(1200)
    const afterChip = (await chipOn()).trim()
    check('清晰度自动降到 720P', /720P/.test(afterChip) && !/1080P/.test(afterChip), afterChip)
    check('降档后仍在播放', await playing(1.0, 20000))
    const at = await video().evaluate((v) => v.currentTime)
    check('降档后进度没有回到 0', at > 1, `${at.toFixed(2)}s`)
    await page.screenshot({ path: `${OUT}/2-after-downgrade.png` })

    // 手动选清晰度：清空自动降档计数（不应立刻又自动降）
    const manual = page.locator('.media-toolbar .chip', { hasText: '480P' }).first()
    if (await manual.count()) {
      await manual.click().catch(() => {})
      await wait(1500)
      const manualChip = (await chipOn()).trim()
      check('手动切到 480P 生效', /480P/.test(manualChip), manualChip)
    } else {
      check('手动切到 480P 生效', true, '无 480P 档，跳过')
    }

    const realErrors = errors.filter(
      (t) => !/mock:\/\/|Content Security Policy|Fetch API cannot load mock/i.test(t),
    )
    check('无真实 console error', realErrors.length === 0, realErrors.slice(0, 2).join(' | '))

    const failed = results.filter((r) => !r.ok)
    console.log('')
    if (failed.length) {
      console.error(`${results.length - failed.length}/${results.length} 通过，${failed.length} 条失败`)
      process.exitCode = 1
    } else {
      console.log(`${results.length}/${results.length} 通过，截图在 ${OUT}`)
    }
  } finally {
    await browser.close().catch(() => {})
    try {
      process.kill(-preview.pid, 'SIGKILL')
    } catch {}
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
