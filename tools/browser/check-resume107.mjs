#!/usr/bin/env node
/**
 * 浏览器验收（本机构建 0.4.107）：退出续播 + 续播提示/从头播放 + 学习页「继续学习」横排 + 退出缩圆开关
 *
 * 借鉴别人的软件：退出视频后进度保存，下次打开从上次位置继续。
 * 这里真实播放一段 webm（canvas + MediaRecorder 顶替 mock://），走完整路径：
 *   - 设置里关掉「退出播放页缩成小圆」→ 离开播放页不弹气泡，但进度照常落库
 *   - 学习页顶部「继续学习」横排出现该视频（看到 mm:ss），点一下回到播放页续播
 *   - 续播时出现「已从上次看到 mm:ss 继续播放」提示，点「从头播放」回到 0
 *   - 设置里重新打开缩圆 → 离开出现小窗气泡，点气泡回到播放页从当前进度继续
 *   - 切后台/关页（pagehide）也补一次进度落库
 *
 * 用法：node tools/browser/check-resume107.mjs [--port 4245] [--headed]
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
const PORT = argPort >= 0 ? Number(argv[argPort + 1]) : 4245
const HEADED = argv.includes('--headed')
const BASE = `http://127.0.0.1:${PORT}/`
const OUT = process.env.CHECK_RESUME107_OUT || '/tmp/bililite-check-resume107'
const BVID = 'BV1mock0001'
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
    try { const r = await fetch(url); if (r.ok || r.status === 404) return true } catch {}
    await wait(300)
  }
  return false
}

/** 造一段 20 秒真实 webm 顶替 mock:// 播放地址 */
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
      g.fillText('resume107 ' + (i / 10).toFixed(1) + 's', 24, 104)
    }, 100)
    const stream = c.captureStream(10)
    const rec = new MediaRecorder(stream)
    const chunks = []
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data) }
    const stopped = new Promise((r) => (rec.onstop = r))
    rec.start()
    await new Promise((r) => setTimeout(r, 20000))
    rec.stop(); clearInterval(timer)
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
      return v ? { t: Number(v.currentTime.toFixed(2)), paused: v.paused, dur: Number((v.duration || 0).toFixed(2)) } : null
    })
    const hash = () => page.evaluate(() => location.hash)
    const go = async (h) => { await page.evaluate((x) => { location.hash = x }, h); await wait(800) }
    const waitPlaying = (min = 1, timeout = 20000) => page.waitForFunction((m) => {
      const v = document.querySelector('.watch video')
      return v && !v.paused && v.currentTime > m
    }, min, { timeout }).catch(() => {})

    // 0) 学习页：种子数据带着「继续学习」横排
    await page.goto(`${BASE}?mock=1#/learn`, { waitUntil: 'domcontentloaded' })
    await skipSplash(page)
    await page.waitForFunction(() => !!document.querySelector('[data-continue-row]'), null, { timeout: 15000 }).catch(() => {})
    const seedCard = page.locator('[data-continue-card]').first()
    const seedText = (await seedCard.count()) ? await seedCard.innerText() : ''
    check('学习页顶部有「继续学习」横排（带看到 mm:ss）', (await page.locator('[data-continue-row]').count()) === 1 && /看到\s*\d+:\d+/.test(seedText), seedText.replace(/\s+/g, ' ').slice(0, 60))
    await page.screenshot({ path: `${OUT}/1-continue-row.png` })

    // 1) 设置 → 播放 → 关掉「退出播放页缩成小圆」
    await go('#/settings')
    await skipSplash(page)
    await page.waitForSelector('[data-exit-mini]', { timeout: 15000 }).catch(() => {})
    const exitBtn = page.locator('[data-exit-mini]')
    check('设置里找到「退出播放页缩成小圆」开关', (await exitBtn.count()) === 1)
    await exitBtn.click()
    await wait(300)
    check('开关已切到「已关闭」', /已关闭/.test(await exitBtn.innerText()), (await exitBtn.innerText()).trim())
    await page.screenshot({ path: `${OUT}/3-settings-exit-mini.png` })

    // 2) 打开视频，播 5 秒左右，点左侧导航离开 → 不该出现小窗气泡，但进度要落库
    await page.goto(`${BASE}?mock=1#/video/${BVID}`, { waitUntil: 'domcontentloaded' })
    await skipSplash(page)
    await waitPlaying(4.5, 60000)
    const playing = await videoState()
    check('直链能真播放（离开前已播 > 4.5s）', !!playing && playing.t > 4.5 && !playing.paused, playing ? `${playing.t}s / ${playing.dur}s` : 'null')
    const leftAt = playing ? playing.t : 0
    await page.locator('.side .nav-item').filter({ hasText: '学习' }).first().click()
    await wait(1300)
    check('关闭缩圆后离开播放页：不弹小窗气泡', (await page.locator('.mini-player').count()) === 0)
    const savedAfterLeave = await page.evaluate(readProgress, BVID)
    check(
      '离开时进度写进本地数据库',
      !!savedAfterLeave && Math.abs(Number(savedAfterLeave.seconds) - leftAt) < 1.8,
      savedAfterLeave ? `库里 ${Number(savedAfterLeave.seconds).toFixed(2)}s / 离开时 ${leftAt.toFixed(2)}s` : 'null',
    )

    // 3) 学习页「继续学习」横排：第一条就是这条视频（看到 mm:ss ≈ 离开时间），点一下回去续播
    await page.waitForFunction(() => !!document.querySelector('[data-continue-row] [data-continue-card]'), null, { timeout: 15000 }).catch(() => {})
    const firstCard = page.locator('[data-continue-card]').first()
    const cardText = (await firstCard.count()) ? (await firstCard.innerText()).replace(/\s+/g, ' ') : ''
    check('「继续学习」第一条是刚看的视频（看到 mm:ss）', !!cardText && /看到\s*\d+:\d+/.test(cardText), cardText.slice(0, 70))
    await firstCard.click()
    await wait(900)
    await waitPlaying(1, 15000)
    await wait(500)
    const hashA = await hash()
    const reA = await videoState()
    const tip = page.locator('[data-resume-tip]')
    const tipVisible = (await tip.count()) > 0 && (await tip.isVisible().catch(() => false))
    const tipText = tipVisible ? (await tip.innerText()).replace(/\s+/g, ' ') : ''
    check('点「继续学习」回到播放页并续播', /#\/video\//.test(hashA) && !!reA && reA.t >= leftAt - 2, reA ? `打开后 ${reA.t}s / 离开时 ${leftAt.toFixed(2)}s` : 'null')
    check('出现续播提示「已从上次看到 mm:ss 继续播放」', tipVisible && /已从上次看到\s*\d+:\d+\s*继续播放/.test(tipText), tipText.slice(0, 70))
    await page.screenshot({ path: `${OUT}/2-resume-tip.png` })

    // 4) 点「从头播放」→ 回到 0 秒 + 提示消失
    if (tipVisible) await page.locator('[data-resume-restart]').click()
    await wait(900)
    const reTop = await videoState()
    check('点「从头播放」后回到开头（< 3s）', !!reTop && reTop.t < 3, reTop ? `当前 ${reTop.t}s` : 'null')
    check('点「从头播放」后提示消失', (await page.locator('[data-resume-tip]').count()) === 0)

    // 5) 重新打开缩圆 → 离开出现气泡，点气泡回到播放页从当前进度继续
    await go('#/settings')
    await page.waitForSelector('[data-exit-mini]', { timeout: 15000 }).catch(() => {})
    const exitBtn2 = page.locator('[data-exit-mini]')
    await exitBtn2.click()
    await wait(300)
    check('缩圆开关已重新打开', /已开启/.test(await exitBtn2.innerText()), (await exitBtn2.innerText()).trim())
    await page.goto(`${BASE}?mock=1#/video/${BVID}`, { waitUntil: 'domcontentloaded' })
    await skipSplash(page)
    await waitPlaying(2.2, 30000)
    const beforeLeaveB = await videoState()
    await page.locator('.side .nav-item').filter({ hasText: '学习' }).first().click()
    await wait(1300)
    check('开启缩圆后离开播放页：出现小窗气泡', (await page.locator('.mini-player').count()) === 1)
    await page.locator('.mini-player .mp-btn').first().click()
    await wait(900)
    await waitPlaying(1, 15000)
    await wait(500)
    const reB = await videoState()
    const tipB = page.locator('[data-resume-tip]')
    const tipBVisible = (await tipB.count()) > 0 && (await tipB.isVisible().catch(() => false))
    check('点小窗气泡回到播放页并续播', /#\/video\//.test(await hash()) && !!reB && !!beforeLeaveB && reB.t >= beforeLeaveB.t - 2, reB && beforeLeaveB ? `回来 ${reB.t}s / 离开 ${beforeLeaveB.t}s` : 'null')
    check('从气泡收回也给出续播提示', tipBVisible, tipBVisible ? (await tipB.innerText()).replace(/\s+/g, ' ').slice(0, 50) : '无提示')

    // 6) 切后台/关页：pagehide 也补一次进度落库（不等 5 秒定时）
    await wait(1200)
    const curBefore = await videoState()
    const savedBefore = await page.evaluate(readProgress, BVID)
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
    await wait(600)
    const savedAfter = await page.evaluate(readProgress, BVID)
    check(
      'pagehide（切后台/关页）时补写进度',
      !!savedAfter && !!curBefore && Math.abs(Number(savedAfter.seconds) - curBefore.t) < 2.2 && (!savedBefore || savedAfter.updatedAt >= savedBefore.updatedAt),
      savedAfter && curBefore ? `库里 ${Number(savedAfter.seconds).toFixed(2)}s / 页面 ${curBefore.t}s` : 'null',
    )

    check('无真实 console error / pageerror', realErrors.length === 0, realErrors.slice(0, 3).join(' | '))

    const failed = results.filter((r) => !r.ok)
    console.log(`\n${results.length - failed.length}/${results.length} 通过，截图在 ${OUT}`)
    if (failed.length) {
      for (const f of failed) console.log('  未通过：' + f.name)
      process.exitCode = 1
    }
  } finally {
    if (browser) await browser.close().catch(() => {})
    try { process.kill(-preview.pid, 'SIGKILL') } catch {}
  }
}

main().catch((e) => { console.error('FAIL', e); process.exitCode = 1 })
