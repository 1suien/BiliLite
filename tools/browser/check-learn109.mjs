#!/usr/bin/env node
/**
 * 浏览器验收（本机构建 0.4.109）：学习页「专注目标」与「专注记录」并排同一行
 *  - 今日统计（4 张数字卡）保持整行全宽在最上面
 *  - 桌面宽屏：左「专注目标」1.6 份 / 右「专注记录」1 份，两栏在同一行、左右排布、等高
 *  - 窄屏（≤900px）：自动上下堆叠，两栏都全宽
 *  - 继续学习横排仍在、无横向溢出、无 console 错误
 *
 * 用法：node tools/browser/check-learn109.mjs [--port 4247]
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
const PORT = argPort >= 0 ? Number(argv[argPort + 1]) : 4247
const OUT = process.env.CHECK_LEARN109_OUT || '/tmp/bililite-check-learn109'
const BASE = `http://127.0.0.1:${PORT}/`
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

function browserEnv() {
  const env = { ...process.env }
  const libDir = resolve(ROOT, 'tools/browser/chromium-libs/root/usr/lib/aarch64-linux-gnu')
  const fontConf = resolve(ROOT, 'tools/browser/fonts.conf')
  if (existsSync(libDir)) env.LD_LIBRARY_PATH = [libDir, env.LD_LIBRARY_PATH].filter(Boolean).join(':')
  if (existsSync(fontConf)) {
    env.FONTCONFIG_FILE = fontConf
    env.FONTCONFIG_PATH = resolve(ROOT, 'tools/browser')
  }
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

const preview = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
  cwd: APP,
  stdio: 'ignore',
  detached: true,
})
let browser
try {
  if (!(await waitServer(BASE))) throw new Error('vite preview 没起来')
  mkdirSync(OUT, { recursive: true })
  browser = await chromium.launch({ env: browserEnv() })
  const ctx = await browser.newContext({ viewport: { width: 1220, height: 900 }, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  const errors = []
  page.on('console', (m) => {
    if (m.type() === 'error') {
      const t = m.text()
      if (/mock:\/\/|Content Security Policy|Fetch API cannot load mock|413|404/.test(t)) return
      errors.push(t.slice(0, 200))
    }
  })
  page.on('pageerror', (e) => errors.push('pageerror: ' + String(e).slice(0, 200)))

  await page.goto(`${BASE}?mock=1#/learn`, { waitUntil: 'domcontentloaded' })
  await skipSplash(page)
  await page.waitForSelector('[data-continue-row]', { timeout: 15000 }).catch(() => {})
  await page.waitForSelector('.ft', { timeout: 15000 })
  await page.waitForSelector('.rec', { timeout: 15000 })
  await wait(700)

  const box = async (sel) => page.evaluate((s) => {
    const el = document.querySelector(s)
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }
  }, sel)

  // ---------- 1. 基础结构 ----------
  check('继续学习横排仍在', await page.locator('[data-continue-row]').count() > 0)
  check('今日统计 4 张数字卡仍在', (await page.locator('.ov-card').count()) === 4)
  check('专注目标面板（.ft）存在', (await page.locator('.ft').count()) === 1)
  check('专注记录面板（.rec）存在', (await page.locator('.rec').count()) === 1)
  check('学习页不再有计时区（.fh-right/学习进度/学习清单）', (await page.locator('.fh-right').count()) === 0 &&
    !(await page.locator('body').innerText()).includes('学习进度（') &&
    !(await page.locator('body').innerText()).includes('学习清单（'))

  // ---------- 2. 桌面宽屏两栏同一行 ----------
  const ft = await box('.ft')
  const rec = await box('.rec')
  const ov = await box('.panel.ov')
  const cols = await box('[data-learn-cols]')
  check('左栏（专注目标）在右栏（专注记录）左边', ft && rec && ft.x < rec.x - 100, `ft.x=${ft?.x?.toFixed(0)} rec.x=${rec?.x?.toFixed(0)}`)
  check('两栏在同一行（顶部对齐 ±12px）', ft && rec && Math.abs(ft.y - rec.y) <= 12, `ft.y=${ft?.y?.toFixed(0)} rec.y=${rec?.y?.toFixed(0)}`)
  check('两栏之间没有重叠（左栏右边 < 右栏左边）', ft && rec && ft.right <= rec.x + 1, `ft.right=${ft?.right?.toFixed(0)} rec.x=${rec?.x?.toFixed(0)}`)
  const gap = rec && ft ? rec.x - ft.right : 0
  check('两栏间距约 16px', Math.abs(gap - 16) <= 4, `gap=${gap?.toFixed(1)}`)
  check('宽度比例约 1.6:1', ft && rec && ft.w / Math.max(1, rec.w) >= 1.4 && ft.w / Math.max(1, rec.w) <= 1.85, `ft.w=${ft?.w?.toFixed(0)} rec.w=${rec?.w?.toFixed(0)} ratio=${(ft.w / rec.w).toFixed(2)}`)
  check('右栏宽度 ≥ 300px', rec && rec.w >= 299, `rec.w=${rec?.w?.toFixed(0)}`)
  check('两栏总宽不超出内容列', cols && ft && rec && ft.w + rec.w + gap <= cols.w + 2, `sum=${(ft.w + rec.w + gap).toFixed(0)} cols.w=${cols?.w?.toFixed(0)}`)
  check('今日统计整行全宽在两栏上方', ov && ft && rec && ov.y + ov.h <= Math.min(ft.y, rec.y) + 1, `ov.bottom=${(ov.y + ov.h).toFixed(0)} top=${Math.min(ft.y, rec.y).toFixed(0)}`)
  check('今日统计宽度跨满整行（≈ 两栏总宽）', ov && cols && Math.abs(ov.w - cols.w) <= 2, `ov.w=${ov?.w?.toFixed(0)} cols.w=${cols?.w?.toFixed(0)}`)
  check('两栏等高（拉伸对齐，±8px）', ft && rec && Math.abs(ft.h - rec.h) <= 8, `ft.h=${ft?.h?.toFixed(0)} rec.h=${rec?.h?.toFixed(0)}`)
  check('专注记录可自己滚动（.rec-scroll overflow auto）', await page.evaluate(() => {
    const el = document.querySelector('.rec-scroll')
    if (!el) return false
    return ['auto', 'scroll'].includes(getComputedStyle(el).overflowY) && el.scrollHeight >= el.clientHeight
  }))
  const docW = await page.evaluate(() => document.documentElement.scrollWidth)
  check('桌面无横向溢出', docW <= 1220, `scrollWidth=${docW}`)
  await page.screenshot({ path: resolve(OUT, '1-learn-two-cols.png') })

  // ---------- 3. 窄屏（≤900px）上下堆叠 ----------
  await page.setViewportSize({ width: 760, height: 900 })
  await wait(500)
  const ftN = await box('.ft')
  const recN = await box('.rec')
  const colsN = await box('[data-learn-cols]')
  check('窄屏：专注记录在专注目标下方（上下堆叠）', ftN && recN && recN.y >= ftN.y + ftN.h - 1, `ft.bottom=${(ftN?.y + ftN?.h)?.toFixed(0)} rec.y=${recN?.y?.toFixed(0)}`)
  check('窄屏：两栏左边对齐、各自全宽', ftN && recN && colsN && Math.abs(ftN.x - recN.x) <= 2 && Math.abs(ftN.w - colsN.w) <= 2 && Math.abs(recN.w - colsN.w) <= 2, `ft.w=${ftN?.w?.toFixed(0)} rec.w=${recN?.w?.toFixed(0)} cols.w=${colsN?.w?.toFixed(0)}`)
  const docWn = await page.evaluate(() => document.documentElement.scrollWidth)
  check('窄屏无横向溢出', docWn <= 760, `scrollWidth=${docWn}`)
  await page.screenshot({ path: resolve(OUT, '2-learn-narrow.png') })

  // ---------- 4. 控制台 ----------
  check('无真实 console error / pageerror', errors.length === 0, errors.slice(0, 3).join(' | '))

  const passed = results.filter((r) => r.ok).length
  console.log(`\n${passed}/${results.length} 通过，截图在 ${OUT}`)
  await browser.close()
  try { process.kill(-preview.pid, 'SIGKILL') } catch {}
  process.exit(passed === results.length ? 0 : 1)
} catch (e) {
  console.error('ERROR', e && e.message)
  try { browser && (await browser.close()) } catch {}
  try { process.kill(-preview.pid, 'SIGKILL') } catch {}
  process.exit(1)
}
