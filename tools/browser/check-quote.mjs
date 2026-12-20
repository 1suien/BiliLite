#!/usr/bin/env node
/**
 * 浏览器验收：每日名句（本机构建 0.4.21；0.4.115 扩到 5000 句后适配）
 *
 * 用法：node tools/browser/check-quote.mjs [--port 4227] [--headed]
 *
 * 验收点：
 *   1. 习惯页顶部有「每日名句」卡片（日期 / 英文 / 中文 / 出处），并带收藏与「全部」按钮
 *   2. 同一天刷新几次都是同一句
 *   3. 「全部」→ /quotes：页头显示「共 5000 句」；今天那一句与习惯页卡片一致
 *   4. 名句页今天卡上的「朗读」调原生 TTS（mock 桥记录到 window.__speechCalls），rate=1；「慢速」rate=0.7
 *   5. 收藏 → Dexie quoteFavs 有 1 条；刷新后按钮仍是已收藏；我的收藏 1 条；取消后清空
 *   6. 最近 7 天有 7 条（互不相同）
 *   7. 无真实 console error / pageerror
 *
 * 说明（0.4.115 适配）：
 *   - 习惯页的每日名句卡片早已不显示「朗读 / 慢速」按钮（朗读只在名句页 /quotes 的今天卡上），
 *     所以 TTS 断言改在名句页上点 `[data-q-speak]` / `[data-q-slow]`。
 *   - 收藏仍可以在习惯页卡片上点（`[data-quote-fav]`）；名句页今天卡是 `[data-q-fav]`。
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
const PORT = argPort >= 0 ? Number(argv[argPort + 1]) : 4227
const HEADED = argv.includes('--headed')
const BASE = `http://127.0.0.1:${PORT}/`
const OUT = process.env.CHECK_QUOTE_OUT || '/tmp/bililite-check-quote'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

function browserEnv() {
  const env = { ...process.env }
  const libDir = resolve(ROOT, 'tools/browser/chromium-libs/root/usr/lib/aarch64-linux-gnu')
  const fontConf = resolve(ROOT, 'tools/browser/fonts.conf')
  if (existsSync(libDir)) {
    env.LD_LIBRARY_PATH = [libDir, env.LD_LIBRARY_PATH, '/usr/lib/aarch64-linux-gnu'].filter(Boolean).join(':')
  }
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
      if (r.ok) return
    } catch {
      /* retry */
    }
    await wait(250)
  }
  throw new Error(`preview 没起来: ${url}`)
}

const results = []
function check(name, ok, extra = '') {
  results.push({ name, ok, extra })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`)
}

const preview = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
  cwd: APP,
  stdio: 'ignore',
  detached: true,
})
let browser
let failed = false

try {
  mkdirSync(OUT, { recursive: true })
  await waitServer(BASE)
  browser = await chromium.launch({ headless: !HEADED, env: browserEnv() })
  const page = await browser.newPage({ viewport: { width: 1220, height: 800 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })

  await page.goto(`${BASE}?mock=1#/habit`, { waitUntil: 'networkidle' })
  await page.waitForSelector('[data-quote-all]', { timeout: 20000 })
  await wait(300)

  // 1) 习惯页卡片
  const en = (await page.locator('.dq-en').first().innerText()).trim()
  const zh = (await page.locator('.dq-zh').first().innerText()).trim()
  const by = (await page.locator('.dq-by').first().innerText()).trim()
  check('习惯页顶部有每日名句卡片', en.length > 10, en.slice(0, 40))
  check('名句有中文翻译', /[\u4e00-\u9fa5]/.test(zh), zh.slice(0, 24))
  check('名句有出处', by.includes('—'), by.slice(0, 24))
  check('有日期标签', /^\d{2}$/.test((await page.locator('.dq-date b').first().innerText()).trim()))
  check('习惯页卡片有收藏与「全部」按钮', (await page.locator('[data-quote-fav]').count()) >= 1 && (await page.locator('[data-quote-all]').count()) === 1)
  await wait(1200)
  await page.screenshot({ path: `${OUT}/1-quote-card.png` })

  // 2) 同一天固定
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForSelector('[data-quote-all]', { timeout: 20000 })
  await wait(300)
  const en2 = (await page.locator('.dq-en').first().innerText()).trim()
  check('同一天刷新还是同一句', en2 === en, en2.slice(0, 30))

  // 3) 名句页
  await page.locator('[data-quote-all]').click()
  await page.waitForFunction(() => location.hash.startsWith('#/quotes'), { timeout: 15000 })
  await page.waitForSelector('[data-quote-today]', { timeout: 15000 })
  check('点「全部」进入名句页', (await page.evaluate(() => location.hash)) === '#/quotes')
  const quotesHead = (await page.locator('.page-head').innerText()).replace(/\s+/g, ' ').trim()
  check('名句页标着共 5000 句', /共\s*5000\s*句/.test(quotesHead), quotesHead.slice(0, 40))
  const todayEn = (await page.locator('[data-quote-today] .q-en').first().innerText()).trim()
  check('名句页今天的内容和卡片一致', todayEn === en, todayEn.slice(0, 30))

  // 4) 朗读 / 慢速 → 原生 TTS（名句页今天卡上）
  await page.locator('[data-q-speak]').click()
  await wait(400)
  await page.locator('[data-q-slow]').click()
  await wait(400)
  const calls = await page.evaluate(() => (window).__speechCalls || [])
  check('点「朗读」调了 TTS', calls.length >= 1, JSON.stringify(calls[0] || null).slice(0, 80))
  check('「朗读」是常速 rate=1', calls.some((c) => Number(c.rate) === 1))
  check('「慢速」是 rate=0.7', calls.some((c) => Math.abs(Number(c.rate) - 0.7) < 0.001))

  // 5) 名句页收藏 → 落库；刷新后仍已收藏
  await page.locator('[data-q-fav]').click()
  await wait(600)
  const favCount = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const req = indexedDB.open('study-bili')
        req.onsuccess = () => {
          try {
            const tx = req.result.transaction('quoteFavs', 'readonly')
            const all = tx.objectStore('quoteFavs').getAll()
            all.onsuccess = () => resolve(all.result.length)
            all.onerror = () => resolve(-1)
          } catch {
            resolve(-1)
          }
        }
        req.onerror = () => resolve(-1)
      }),
  )
  check('收藏写进了 IndexedDB', favCount === 1, `${favCount} 条`)
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForSelector('[data-q-fav]', { timeout: 20000 })
  await wait(250)
  const favBtnText = (await page.locator('[data-q-fav]').innerText()).trim()
  const favBtnClass = await page.locator('[data-q-fav]').getAttribute('class')
  check('刷新后按钮显示已收藏', /已收藏/.test(favBtnText) && /primary/.test(favBtnClass || ''), `${favBtnText} | ${favBtnClass}`)
  await wait(1000)
  await page.screenshot({ path: `${OUT}/2-quote-faved.png` })

  // 6) 最近 7 天
  await page.locator('[data-tab="recent"]').click()
  await page.waitForSelector('[data-quote-recent] .q-item', { timeout: 15000 })
  const recentCount = await page.locator('[data-quote-recent] .q-item').count()
  check('最近 7 天有 7 条', recentCount === 7, `${recentCount} 条`)
  const recentEns = await page.locator('[data-quote-recent] .q-en').allInnerTexts()
  check('最近 7 天互不相同', new Set(recentEns.map((s) => s.trim())).size === recentEns.length)
  await wait(1000)
  await page.screenshot({ path: `${OUT}/3-quote-recent.png` })

  // 7) 我的收藏
  await page.locator('[data-tab="fav"]').click()
  await page.waitForSelector('[data-quote-fav]', { timeout: 15000 })
  await wait(250)
  const favRows = await page.locator('[data-quote-fav] .q-item').count()
  check('我的收藏里有 1 条', favRows === 1, `${favRows} 条`)
  await page.locator('[data-q-unfav]').first().click()
  await wait(600)
  const favRows2 = await page.locator('[data-quote-fav] .q-item').count()
  check('取消收藏后列表清空', favRows2 === 0, `${favRows2} 条`)

  const realErrors = errors.filter(
    (t) => !/mock:\/\/|Content Security Policy|Fetch API cannot load mock|_capacitor_file_|ERR_FILE_NOT_FOUND/.test(t),
  )
  check('无真实 console error / pageerror', realErrors.length === 0, realErrors.slice(0, 2).join(' | '))
} catch (e) {
  failed = true
  console.error('测试异常：', e && e.stack ? e.stack : e)
} finally {
  try {
    if (browser) await browser.close()
  } catch {}
  try {
    process.kill(-preview.pid, 'SIGKILL')
  } catch {}
}

const pass = results.filter((r) => r.ok).length
console.log(`\n${pass}/${results.length} 通过，截图在 ${OUT}`)
process.exit(failed || pass !== results.length ? 1 : 0)
