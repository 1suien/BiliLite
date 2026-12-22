#!/usr/bin/env node
/**
 * 浏览器验收（本机构建 0.4.116）：学习页「继续学习」不丢记录
 *  - 同一 bvid 的另一个分P只看了 1 秒（seconds<=3）→ 原来看到一半的分P仍显示，不被顶掉
 *  - 一个合集（同一个 bvid 的多个分P）只保留「最近一次有进度」的那一集（0.4.117）
 *  - 已看完（completed）和只看了 ≤3 秒的记录不显示（原设计）
 *  - 超过 6 条有进度的记录全部显示（横向滚动，不再被 slice(0,6) 截掉）
 *  - 卡片的「看到 mm:ss / mm:ss」正确；点删除只删这一条；取消不删；刷新后仍保持
 *  - 无 console error
 * 用法：node tools/browser/check-continue.mjs [--port 4250]
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const APP = resolve(ROOT, 'app')
const argv = process.argv.slice(2)
const argPort = argv.indexOf('--port')
const PORT = argPort >= 0 ? Number(argv[argPort + 1]) : 4250
const BASE = `http://127.0.0.1:${PORT}/`
const OUT = process.env.CHECK_CONTINUE_OUT || '/tmp/bililite-check-continue'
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
    const has = await page.evaluate(() => !!document.getElementById('boot-splash'))
    if (!has) return
    await page.keyboard.press('Escape')
    await page.mouse.click(10, 10)
    await wait(200)
  }
}

const results = []
const check = (name, ok, extra = '') => {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`)
}

/** 往 IndexedDB 写受控的 progress 行（清空原种子，避免依赖演示数据） */
async function seedProgress(page) {
  await page.evaluate(async () => {
    const now = Date.now()
    const rows = [
      // A 的两条：同一视频、不同分P
      { key: 'BV1mock0001:1001', bvid: 'BV1mock0001', cid: 1001, title: '测试 A1 有进度', cover: '', upName: '测试UP', upMid: 1, page: 1, seconds: 300, duration: 1000, completed: false, updatedAt: now - 30000 },
      { key: 'BV1mock0001:1002', bvid: 'BV1mock0001', cid: 1002, title: '测试 A2 刚点开一秒', cover: '', upName: '测试UP', upMid: 1, page: 2, seconds: 1, duration: 1000, completed: false, updatedAt: now - 10000 },
      { key: 'BV1mock0002:2001', bvid: 'BV1mock0002', cid: 2001, title: '测试 B 六秒', cover: '', upName: '测试UP', upMid: 1, page: 1, seconds: 6, duration: 100, completed: false, updatedAt: now - 20000 },
      { key: 'BV1mock0003:3001', bvid: 'BV1mock0003', cid: 3001, title: '测试 C 已看完', cover: '', upName: '测试UP', upMid: 1, page: 1, seconds: 900, duration: 1000, completed: true, updatedAt: now - 5000 },
      { key: 'BV1mock0004:4001', bvid: 'BV1mock0004', cid: 4001, title: '测试 D 只看两秒', cover: '', upName: '测试UP', upMid: 1, page: 1, seconds: 2, duration: 100, completed: false, updatedAt: now - 15000 },
      { key: 'BV1mock0005:5001', bvid: 'BV1mock0005', cid: 5001, title: '测试 E 五十秒', cover: '', upName: '测试UP', upMid: 1, page: 1, seconds: 50, duration: 100, completed: false, updatedAt: now - 40000 },
      // H 合集：同一 bvid 两个分P都有进度 → 只留最近一次（H2）
      { key: 'BV1mock0013:1301', bvid: 'BV1mock0013', cid: 1301, title: '测试 H1 较早的分P', cover: '', upName: '测试UP', upMid: 1, page: 1, seconds: 120, duration: 1000, completed: false, updatedAt: now - 50000 },
      { key: 'BV1mock0013:1302', bvid: 'BV1mock0013', cid: 1302, title: '测试 H2 最近看的分P', cover: '', upName: '测试UP', upMid: 1, page: 2, seconds: 60, duration: 1000, completed: false, updatedAt: now - 5000 },
    ]
    for (let i = 0; i < 6; i++) {
      rows.push({
        key: `BV1mock00${6 + i}:1`,
        bvid: `BV1mock00${6 + i}`,
        cid: 6000 + i,
        title: `测试 G${i + 1} 老记录`,
        cover: '',
        upName: '测试UP',
        upMid: 1,
        page: 1,
        seconds: 40 + i,
        duration: 100,
        completed: false,
        updatedAt: now - 100000 - i * 10000,
      })
    }
    await new Promise((resolve, reject) => {
      const req = indexedDB.open('study-bili')
      req.onerror = () => reject(req.error)
      req.onsuccess = () => {
        const db = req.result
        const tx = db.transaction('progress', 'readwrite')
        const store = tx.objectStore('progress')
        store.clear()
        for (const r of rows) store.put(r)
        tx.oncomplete = () => {
          db.close()
          resolve()
        }
        tx.onerror = () => reject(tx.error)
      }
    })
  })
}

async function dbProgress(page) {
  return page.evaluate(async () => {
    const req = indexedDB.open('study-bili')
    const db = await new Promise((res, rej) => {
      req.onsuccess = () => res(req.result)
      req.onerror = () => rej(req.error)
    })
    const tx = db.transaction('progress', 'readonly')
    const all = await new Promise((res, rej) => {
      const r = tx.objectStore('progress').getAll()
      r.onsuccess = () => res(r.result)
      r.onerror = () => rej(r.error)
    })
    db.close()
    return all
  })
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
    await seedProgress(page)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await skipSplash(page)
    await page.waitForSelector('[data-continue-card]', { timeout: 20000 })
    await wait(700)

    const info = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('[data-continue-card]')].map((el) => ({
        title: (el.querySelector('.continue-title')?.textContent || '').trim(),
        time: (el.querySelector('[data-continue-time]')?.textContent || '').replace(/\s+/g, ' ').trim(),
      }))
      const scroll = document.querySelector('.continue-scroll')
      return {
        cards,
        body: document.body.innerText,
        scrollW: scroll ? scroll.scrollWidth : 0,
        clientW: scroll ? scroll.clientWidth : 0,
        overflowX: scroll ? getComputedStyle(scroll).overflowX : '',
      }
    })
    const titles = info.cards.map((c) => c.title)
    const n = info.cards.length
    // 预期 10 张：H2（H 合集最近一次）、B、A1（A 合集最近一次有进度）、E、G1~G6
    check('每个合集只显示一张卡、全部显示（10 张）', n === 10, `cards=${n} :: ${titles.join(' | ')}`)
    check('同一视频 A1（看到一半）仍在，没被另一分P（1 秒）顶掉', titles.includes('测试 A1 有进度'))
    check('同视频只看了 1 秒的分P不显示', !info.body.includes('测试 A2 刚点开一秒'))
    check('一个合集两个分P都有进度时只保留最近一次（H2 显示、H1 不显示）', titles.includes('测试 H2 最近看的分P') && !info.body.includes('测试 H1 较早的分P'))
    check('已看完的记录不显示', !info.body.includes('测试 C 已看完'))
    check('只看 2 秒的记录不显示', !info.body.includes('测试 D 只看两秒'))
    check('超过 6 条的老记录也显示（G1~G6）', ['测试 G1 老记录', '测试 G4 老记录', '测试 G6 老记录'].every((t) => titles.includes(t)))
    check('按最近观看倒序：H2 → B → A1', titles[0] === '测试 H2 最近看的分P' && titles[1] === '测试 B 六秒' && titles[2] === '测试 A1 有进度', titles.slice(0, 3).join(' | '))
    const a1 = info.cards.find((c) => c.title === '测试 A1 有进度')
    const b = info.cards.find((c) => c.title === '测试 B 六秒')
    check('A1 时间显示「看到 5:00 / 16:40」', !!a1 && a1.time.includes('5:00') && a1.time.includes('16:40'), a1?.time || '')
    check('B 时间显示「看到 0:06 / 1:40」', !!b && b.time.includes('0:06') && b.time.includes('1:40'), b?.time || '')
    check('横排可横向滚动（10 张不被截断）', info.scrollW > info.clientW + 50, `scrollW=${info.scrollW} clientW=${info.clientW} overflowX=${info.overflowX}`)
    await page.screenshot({ path: `${OUT}-1-many-cards.png` }).catch(() => {})

    // 删除只删这一条：删「测试 E 五十秒」
    const eCard = page.locator('[data-continue-card]', { hasText: '测试 E 五十秒' })
    await eCard.locator('[data-continue-del]').click()
    await page.waitForSelector('.overlay .modal', { timeout: 5000 })
    await wait(200)
    const modalText = await page.locator('.overlay .modal').innerText()
    check('删除前弹确认框', /删除这条学习记录/.test(modalText), modalText.slice(0, 40).replace(/\n/g, ' '))
    await page.locator('.overlay .modal .btn.ghost', { hasText: '取消' }).click()
    await wait(300)
    check('点取消不删除', (await page.locator('[data-continue-card]').count()) === 10)
    await eCard.locator('[data-continue-del]').click()
    await page.waitForSelector('.overlay .modal', { timeout: 5000 })
    await wait(200)
    await page.locator('.overlay .modal .btn.danger').click()
    await wait(700)
    const after = await page.evaluate(() => ({
      titles: [...document.querySelectorAll('[data-continue-card] .continue-title')].map((el) => (el.textContent || '').trim()),
      body: document.body.innerText,
    }))
    const rows = await dbProgress(page)
    check('删除后卡片少一张（9 张）', after.titles.length === 9, `cards=${after.titles.length}`)
    check('只删了 E 这一条，其余仍在', !after.titles.includes('测试 E 五十秒') && after.titles.includes('测试 A1 有进度') && after.titles.includes('测试 B 六秒') && after.titles.includes('测试 H2 最近看的分P'))
    check('DB progress 剩 13 条（写了 14 条，只删 1 条）', rows.length === 13, `rows=${rows.length}`)
    check('删除的是 E 的 key', !rows.some((r) => r.key === 'BV1mock0005:5001') && rows.some((r) => r.key === 'BV1mock0001:1001'))
    const toast = await page.locator('.toast.ok').last().innerText().catch(() => '')
    check('删除后有提示「已删除记录」', /已删除记录/.test(toast), toast)
    await page.screenshot({ path: `${OUT}-2-after-delete.png` }).catch(() => {})

    // 点卡片能进对应视频（B）
    await page.locator('[data-continue-card]', { hasText: '测试 B 六秒' }).click()
    await wait(1000)
    check('点继续学习卡片进入对应视频', page.url().includes('/video/BV1mock0002'), page.url().split('#')[1] || '')
    await page.goBack()
    await skipSplash(page)
    await wait(900)

    // 刷新后仍保持（9 张、E 不回来）
    await page.reload({ waitUntil: 'domcontentloaded' })
    await skipSplash(page)
    await page.waitForSelector('[data-continue-card]', { timeout: 20000 })
    await wait(600)
    const afterReload = await page.evaluate(() => ({
      n: document.querySelectorAll('[data-continue-card]').length,
      body: document.body.innerText,
    }))
    check('刷新后仍是 9 张、E 不回来', afterReload.n === 9 && !afterReload.body.includes('测试 E 五十秒'), `cards=${afterReload.n}`)

    check('无真实 console error', errors.length === 0, errors.slice(0, 2).join(' | '))

    await browser.close()
  } finally {
    try {
      process.kill(-preview.pid, 'SIGKILL')
    } catch {}
  }
  const pass = results.filter((r) => r.ok).length
  console.log(`\n${pass}/${results.length} 通过，截图在 ${OUT}-*.png`)
  process.exit(pass === results.length ? 0 : 1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
