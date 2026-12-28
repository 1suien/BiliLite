#!/usr/bin/env node
/**
 * 浏览器验收（本机构建 0.4.123）：分P 列表弹层改为在触发按钮的正上方展开
 *
 * 0.4.122 及以前：`.parts-pop` 定位在按钮左侧、垂直居中（盖住视频区中部）。
 * 0.4.123 起：弹层底边贴在「共 NP · 当前 Pxx」按钮上方 8px，右边缘与按钮右对齐，向上生长。
 *
 * 做法：mock 一个 155 个分P 的视频（L001..L052，每课 3~5 个），并生成 6 秒 webm 顶替
 * mock:// 流让播放器正常起播、页面不出现「拿不到数据」提示；然后点开分P 按钮量几何位置。
 *
 * 用法：node tools/browser/check-partpop.mjs [--port 4257] [--headed]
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
const PORT = argPort >= 0 ? Number(argv[argPort + 1]) : 4257
const HEADED = argv.includes('--headed')
const BASE = `http://127.0.0.1:${PORT}/`
const OUT = process.env.CHECK_PARTPOP_OUT || '/tmp/bililite-check-partpop'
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

const INIT = () => {
  // 6 秒 canvas 视频顶替 mock:// 流，让播放器正常起播（页面干净、便于截图）
  const media = (async () => {
    const c = document.createElement('canvas')
    c.width = 320
    c.height = 180
    const g = c.getContext('2d')
    let i = 0
    const timer = setInterval(() => {
      i += 1
      g.fillStyle = `hsl(${(i * 20) % 360},55%,40%)`
      g.fillRect(0, 0, 320, 180)
      g.fillStyle = '#fff'
      g.font = 'bold 26px sans-serif'
      g.fillText('partpop ' + (i / 10).toFixed(1) + 's', 24, 104)
    }, 100)
    const stream = c.captureStream(10)
    const rec = new MediaRecorder(stream)
    const chunks = []
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data) }
    const stopped = new Promise((r) => (rec.onstop = r))
    rec.start()
    await new Promise((r) => setTimeout(r, 6000))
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
      const origPlay = nv && nv.video && nv.video.playurl
      if (origPlay) {
        nv.video.playurl = async function (...args) {
          const p = await origPlay.apply(this, args)
          const url = await window.__testMedia
          return { ...p, videos: [], audios: [], url, type: 'webm' }
        }
      }
      const origPages = nv && nv.video && nv.video.pages
      if (origPages) {
        nv.video.pages = async function (...args) {
          const ps = await origPages.apply(this, args)
          if (!ps || !ps.length) return ps
          const out = []
          const kinds = ['单词', '文章+习惯用法', '练习', '语法', '跟读']
          let page = 0
          for (let lesson = 1; lesson <= 52 && out.length < 155; lesson++) {
            const n = 3 + (lesson % 3)
            for (let k = 0; k < n && out.length < 155; k++) {
              page += 1
              const base = ps[out.length % ps.length]
              const title = `L${String(lesson).padStart(3, '0')} ${kinds[k % kinds.length]}`
              out.push({ ...base, page, cid: 900000 + page, part: title, title, duration: 1200 })
            }
          }
          return out
        }
      }
      installed = nv
    },
  })
}

async function skipSplash(page) {
  const t0 = Date.now()
  while (Date.now() - t0 < 8000) {
    const ok = await page.evaluate(() => !document.querySelector('.boot-splash')).catch(() => true)
    if (ok) return
    await wait(200)
  }
}

const results = []
function check(name, ok, extra) {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra !== undefined ? ` — ${extra}` : ''}`)
}

const rect = (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(s)
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(r.bottom), top: Math.round(r.top), right: Math.round(r.right) }
}, sel)

async function main() {
  mkdirSync(OUT, { recursive: true })
  const preview = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
    cwd: APP, stdio: 'ignore', detached: true,
  })
  const ok = await waitServer(BASE + '?mock=1')
  if (!ok) { console.error('preview 未就绪'); process.exit(1) }
  const browser = await chromium.launch({ env: browserEnv(), headless: !HEADED })
  const consoleErrors = []
  try {
    const page = await browser.newPage({ viewport: { width: 1220, height: 900 }, deviceScaleFactor: 1 })
    page.on('console', (m) => {
      if (m.type() !== 'error') return
      const t = String(m.text() || '')
      if (/^mock:\/\/|Content Security Policy|Fetch API cannot load mock|Failed to load resource.*mock|Failed to fetch @audio/.test(t)) return
      consoleErrors.push(t)
    })
    await page.addInitScript(INIT)
    await page.goto(`${BASE}?mock=1#/video/BV1mock0001?p=47`, { waitUntil: 'domcontentloaded' })
    await skipSplash(page)
    await page.waitForSelector('.parts-btn', { timeout: 15000 })
    await wait(600)

    const btnText = (await page.locator('.parts-btn').innerText()).replace(/\s+/g, ' ').trim()
    check('分P 按钮显示共 155P · 当前 P47', /共 155P/.test(btnText) && /P47/.test(btnText), btnText)
    check('默认不显示分P 弹层', (await page.locator('.parts-pop').count()) === 0)

    await page.click('.parts-btn')
    await page.waitForSelector('.parts-pop', { timeout: 5000 })
    await page.waitForFunction(() => {
      const v = document.querySelector('.player-stage video')
      return v && v.currentTime > 0.4 && v.duration > 3
    }, { timeout: 20000 }).catch(() => {})
    await wait(400)

    const btn = await rect(page, '.parts-btn')
    const pop = await rect(page, '.parts-pop')
    const vp = await page.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight }))
    check('点按钮后出现分P 弹层（1 个）', (await page.locator('.parts-pop').count()) === 1)
    check('弹层底边紧贴按钮上方（间距 4~16px）', !!pop && !!btn && btn.top - pop.bottom >= 4 && btn.top - pop.bottom <= 16, `gap=${btn && pop ? btn.top - pop.bottom : '?'}`)
    check('弹层右边缘与按钮右边缘对齐（±2px）', !!pop && !!btn && Math.abs(pop.right - btn.right) <= 2, `pop.right=${pop && pop.right} btn.right=${btn && btn.right}`)
    check('弹层不压住触发按钮（pop.bottom ≤ btn.top）', !!pop && !!btn && pop.bottom <= btn.top, `pop.bottom=${pop && pop.bottom} btn.top=${btn && btn.top}`)
    check('弹层宽度 400px', !!pop && pop.w === 400, `w=${pop && pop.w}`)
    check('弹层完整在视口内（不超出顶部/右侧）', !!pop && pop.top >= 0 && pop.right <= vp.w && pop.x >= 0, `top=${pop && pop.top} right=${pop && pop.right} vw=${vp.w}`)
    check('弹层标题为分P列表且有筛选框', (await page.locator('.parts-pop .pages-head b').innerText()).trim() === '分P列表' && (await page.locator('.parts-pop .pages-filter').count()) === 1)
    const pills0 = await page.locator('.parts-pop .page-pill').count()
    check('弹层列出全部分P（155 个）', pills0 === 155, `pills=${pills0}`)
    const onText = (await page.locator('.parts-pop .page-pill.on').innerText()).replace(/\s+/g, ' ').trim()
    check('当前分P 高亮在 P47 L012 文章+习惯用法', /P47/.test(onText) && /L012/.test(onText), onText)
    check('当前分P 在弹层可视列表内（已自动滚到）', await page.evaluate(() => {
      const box = document.querySelector('.parts-pop .pages-list')?.getBoundingClientRect()
      const on = document.querySelector('.parts-pop .page-pill.on')?.getBoundingClientRect()
      if (!box || !on) return false
      return on.top >= box.top - 1 && on.bottom <= box.bottom + 1
    }))
    await page.screenshot({ path: `${OUT}/1-popup-above-button.png` })

    // 筛选
    await page.locator('.parts-pop .pages-filter').fill('L013')
    await wait(300)
    const pills1 = await page.locator('.parts-pop .page-pill').count()
    const allL013 = await page.evaluate(() => Array.from(document.querySelectorAll('.parts-pop .page-pill')).every((el) => /L013/.test(el.textContent || '')))
    check('筛选 L013 只留 L013 的分P（4 个）', pills1 === 4 && allL013, `pills=${pills1}`)
    await page.screenshot({ path: `${OUT}/2-popup-filtered.png` })
    await page.locator('.parts-pop .pages-filter').fill('')
    await wait(300)
    check('清空筛选恢复 155 个分P', (await page.locator('.parts-pop .page-pill').count()) === 155)

    // 「跳到当前」后当前项仍在可视区
    await page.evaluate(() => { const l = document.querySelector('.parts-pop .pages-list'); if (l) l.scrollTop = 0 })
    await wait(200)
    await page.locator('.parts-pop .jump').click()
    await wait(500)
    check('点「跳到当前」把 P47 滚回弹层可视区', await page.evaluate(() => {
      const box = document.querySelector('.parts-pop .pages-list')?.getBoundingClientRect()
      const on = document.querySelector('.parts-pop .page-pill.on')?.getBoundingClientRect()
      if (!box || !on) return false
      return on.top >= box.top - 1 && on.bottom <= box.bottom + 1
    }))

    // 再点一次按钮关闭
    await page.click('.parts-btn')
    await wait(300)
    check('再点按钮关闭弹层', (await page.locator('.parts-pop').count()) === 0)

    // 点某个分P 后弹层关闭并切过去
    await page.click('.parts-btn')
    await page.waitForSelector('.parts-pop', { timeout: 5000 })
    await page.locator('.parts-pop .page-pill').filter({ hasText: 'P48' }).first().click()
    await wait(900)
    check('选一个新分P 后弹层关闭', (await page.locator('.parts-pop').count()) === 0)
    const btnText2 = (await page.locator('.parts-btn').innerText()).replace(/\s+/g, ' ').trim()
    check('选中后按钮显示当前 P48', /P48/.test(btnText2), btnText2)

    check('无真实 console error', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '))
    await page.screenshot({ path: `${OUT}/3-after-pick.png` })
  } finally {
    try { await browser.close() } catch {}
    try { process.kill(-preview.pid, 'SIGKILL') } catch {}
  }
  const pass = results.filter((r) => r.ok).length
  console.log(`\n${pass}/${results.length} 通过，截图在 ${OUT}`)
  process.exit(pass === results.length ? 0 : 1)
}
main().catch((e) => { console.error(e); process.exit(1) })
