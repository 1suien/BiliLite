#!/usr/bin/env node
/**
 * 浏览器验收（本机构建 0.4.108）：学习页精简 + 继续学习删除按钮
 *  - 继续学习卡片右上角有删除按钮；点删除→确认→卡片消失，DB progress 少一条；取消则保留
 *  - 学习页不再有计时区（.fh-right / [data-focus-clock] / .fh-ring）与「学习进度/学习清单」区（.learn-main / 文字）
 *  - 保留：专注目标（.ft）、专注记录（.rec）、继续学习横排、今日统计
 *  - 无 console error
 * 用法：node tools/browser/check-learn108.mjs [--port 4246]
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
const PORT = argPort >= 0 ? Number(argv[argPort + 1]) : 4246
const BASE = `http://127.0.0.1:${PORT}/`
const OUT = process.env.CHECK_LEARN108_OUT || '/tmp/bililite-check-learn108'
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

async function main() {
  const preview = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
    cwd: APP,
    stdio: 'ignore',
    detached: true,
  })
  try {
    if (!(await waitServer(BASE))) throw new Error('preview 没起来')
    const browser = await chromium.launch({ env: browserEnv() })
    const page = await browser.newPage({ viewport: { width: 1220, height: 900 }, deviceScaleFactor: 1 })
    const errors = []
    page.on('console', (m) => {
      if (m.type() === 'error') {
        const t = m.text()
        if (!/mock:\/\/|Content Security Policy|Fetch API cannot load mock|Failed to load resource.*mock/.test(t)) errors.push(t)
      }
    })
    page.on('pageerror', (e) => errors.push(String(e)))
    await page.goto(`${BASE}?mock=1#/learn`, { waitUntil: 'domcontentloaded' })
    await skipSplash(page)
    await page.waitForSelector('[data-continue-card]', { timeout: 20000 })
    await wait(600)

    // 1. 继续学习卡片带删除按钮
    const cards = await page.locator('[data-continue-card]').count()
    check('继续学习横排有卡片', cards >= 1, `cards=${cards}`)
    const delCount = await page.locator('[data-continue-del]').count()
    check('每张卡片都有删除按钮', delCount === cards, `del=${delCount} cards=${cards}`)
    const delBox = await page.locator('[data-continue-del]').first().boundingBox()
    const cardBox = await page.locator('[data-continue-card]').first().boundingBox()
    check(
      '删除按钮在卡片右上角',
      !!delBox && !!cardBox && delBox.x > cardBox.x + cardBox.width - 50 && delBox.y < cardBox.y + 40,
      JSON.stringify({ del: delBox && { x: Math.round(delBox.x), y: Math.round(delBox.y) }, card: cardBox && { x: Math.round(cardBox.x), y: Math.round(cardBox.y) } }),
    )

    // 2. 圈出两块已删除
    const gone = await page.evaluate(() => ({
      fhRight: !!document.querySelector('.fh-right'),
      focusClock: !!document.querySelector('[data-focus-clock]'),
      fhRing: !!document.querySelector('.fh-ring'),
      learnMain: !!document.querySelector('.learn-main'),
      learnLower: !!document.querySelector('.learn-lower'),
      txtProgress: document.body.innerText.includes('学习进度（'),
      txtShelf: document.body.innerText.includes('学习清单（'),
      txtTabs: document.body.innerText.includes('学习清单'),
    }))
    check('计时区已删（无 .fh-right）', !gone.fhRight)
    check('计时区已删（无 [data-focus-clock] / .fh-ring）', !gone.focusClock && !gone.fhRing)
    check('学习进度/学习清单区已删（无 .learn-main / .learn-lower）', !gone.learnMain && !gone.learnLower)
    check('页面无「学习进度（」「学习清单（」文字', !gone.txtProgress && !gone.txtShelf && !gone.txtTabs, JSON.stringify(gone))

    // 3. 保留项
    const kept = await page.evaluate(() => ({
      ft: !!document.querySelector('.ft'),
      targetRows: document.querySelectorAll('.ft [class*="target"], .ft .tg-row, .ft [data-target]').length,
      rec: !!document.querySelector('.rec') || !!document.querySelector('.rec-list'),
      continueRow: !!document.querySelector('[data-continue-row]'),
      stats: document.querySelectorAll('.ov-card').length,
      targetsText: /专注目标/.test(document.body.innerText) && /坚持中/.test(document.body.innerText),
    }))
    check('保留专注目标面板（.ft）', kept.ft)
    check('保留专注目标列表内容（专注目标/坚持中）', kept.targetsText)
    check('保留专注记录（.rec）', kept.rec)
    check('保留继续学习横排', kept.continueRow)
    check('保留今日统计卡', kept.stats >= 4, `ovCards=${kept.stats}`)

    // 4. 删除流程：取消保留 → 确认删除
    const titleBefore = await page.locator('[data-continue-card]').first().locator('.continue-title').innerText()
    const dbBefore = await page.evaluate(async () => {
      const req = indexedDB.open('study-bili')
      const db = await new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error) })
      const tx = db.transaction('progress', 'readonly')
      const n = await new Promise((res, rej) => { const r = tx.objectStore('progress').count(); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) })
      db.close()
      return n
    })
    await page.locator('[data-continue-del]').first().click()
    await page.waitForSelector('.overlay .modal', { timeout: 5000 })
    await wait(200)
    const modalText = await page.locator('.overlay .modal').innerText()
    check('删除前弹确认框', /删除这条学习记录/.test(modalText), modalText.slice(0, 40).replace(/\n/g, ' '))
    await page.locator('.overlay .modal .btn.ghost', { hasText: '取消' }).click()
    await wait(300)
    check('点取消不删除', (await page.locator('[data-continue-card]').count()) === cards)
    await page.screenshot({ path: `${OUT}.png` }).catch(() => {})

    await page.locator('[data-continue-del]').first().click()
    await page.waitForSelector('.overlay .modal', { timeout: 5000 })
    await wait(200)
    await page.locator('.overlay .modal .btn.danger').click()
    await wait(700)
    const cardsAfter = await page.locator('[data-continue-card]').count()
    const dbAfter = await page.evaluate(async () => {
      const req = indexedDB.open('study-bili')
      const db = await new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error) })
      const tx = db.transaction('progress', 'readonly')
      const n = await new Promise((res, rej) => { const r = tx.objectStore('progress').count(); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) })
      db.close()
      return n
    })
    check('确认后卡片少一张', cardsAfter === cards - 1 || (cards === 1 && cardsAfter === 0), `before=${cards} after=${cardsAfter}`)
    check('DB progress 记录少一条', dbAfter === dbBefore - 1, `before=${dbBefore} after=${dbAfter}`)
    const toast = await page.locator('.toast.ok').last().innerText().catch(() => '')
    check('删除后有提示', /已删除记录/.test(toast), toast)
    const firstAfter = cardsAfter > 0 ? await page.locator('[data-continue-card]').first().locator('.continue-title').innerText() : ''
    check('删掉的视频不再排第一', !firstAfter || firstAfter !== titleBefore, `${titleBefore} → ${firstAfter}`)

    // 5. 刷新后仍保持删除
    await page.reload({ waitUntil: 'domcontentloaded' })
    await skipSplash(page)
    await wait(900)
    if (cards > 1) {
      const firstReload = await page.locator('[data-continue-card]').first().locator('.continue-title').innerText()
      check('刷新后删除仍生效', firstReload !== titleBefore, firstReload)
    } else {
      const hasRow = await page.locator('[data-continue-row]').count()
      check('刷新后删除仍生效（无继续学习卡）', hasRow === 0)
    }

    // 6. 侧栏番茄钟与全屏仍可用（计时从侧栏走）
    const sidePomo = await page.locator('[data-side-pomo]').count()
    check('侧栏番茄钟仍在', sidePomo === 1)
    await page.locator('[data-side-pomo-expand]').click()
    await wait(250)
    const panel = await page.locator('[data-side-pomo-panel]').count()
    const modes = await page.locator('[data-side-pomo-mode]').count()
    check('侧栏番茄钟展开面板仍可用', panel === 1 && modes === 2, `panel=${panel} modes=${modes}`)
    await page.locator('[data-side-pomo-mode="countup"]').click()
    await wait(250)
    const sw = await page.locator('[data-side-pomo-stopwatch]').count()
    check('侧栏可切正计时（秒表）', sw === 1)
    await page.locator('[data-side-pomo-mode="pomodoro"]').click()
    await wait(200)

    check('无真实 console error', errors.length === 0, errors.slice(0, 2).join(' | '))

    await browser.close()
  } finally {
    try { process.kill(-preview.pid, 'SIGKILL') } catch {}
  }
  const pass = results.filter((r) => r.ok).length
  console.log(`\n${pass}/${results.length} 通过，截图在 ${OUT}.png`)
  process.exit(pass === results.length ? 0 : 1)
}

main().catch((e) => { console.error(e); process.exit(1) })
