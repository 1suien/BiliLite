#!/usr/bin/env node
/**
 * 浏览器验收（本机构建 0.4.115）：视频页评论区彻底删除
 *
 * 验收点：
 *   1. 视频页 tab 只剩「简介 / 笔记 / 相关推荐」，没有「评论」tab
 *   2. 页面上没有任何评论区节点（.cmt* / #comment / [data-comment*]）与「评论」文案
 *   3. mock 桥里 video.comments / commentReplies / addComment 已不存在（接口层删除）
 *   4. 「简介 / 笔记 / 相关推荐」三个 tab 仍可正常切换，相关推荐有内容
 *   5. 无真实 console error / pageerror
 *
 * 用法：node tools/browser/check-nocomment.mjs [--port 4249] [--headed]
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
const PORT = argPort >= 0 ? Number(argv[argPort + 1]) : 4249
const HEADED = argv.includes('--headed')
const BASE = `http://127.0.0.1:${PORT}/`
const OUT = process.env.CHECK_NOCOMMENT_OUT || '/tmp/bililite-check-nocomment'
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
  let browser
  try {
    if (!(await waitServer(BASE))) throw new Error('preview 没起来')
    browser = await chromium.launch({ headless: !HEADED, env: browserEnv() })
    const page = await browser.newPage({ viewport: { width: 1220, height: 900 }, deviceScaleFactor: 1 })
    const errors = []
    page.on('console', (m) => {
      if (m.type() === 'error') {
        const t = m.text()
        if (!/mock:\/\/|Content Security Policy|Fetch API cannot load mock|Failed to load resource.*mock|Failed to fetch @audio/.test(t)) errors.push(t)
      }
    })
    page.on('pageerror', (e) => errors.push(String(e)))
    mkdirSync(OUT, { recursive: true })
    await page.goto(`${BASE}?mock=1#/video/BV1mock0001`, { waitUntil: 'domcontentloaded' })
    await skipSplash(page)
    await page.waitForSelector('.tabs .tab', { timeout: 25000 })
    await wait(700)

    // 1) tab：只剩 3 个
    const tabs = await page.locator('.tabs .tab').allInnerTexts()
    const tabTexts = tabs.map((t) => t.replace(/\s+/g, ' ').trim())
    check('视频页 tab 只剩 3 个', tabs.length === 3, tabTexts.join(' | '))
    check('没有「评论」tab', !tabTexts.some((t) => /评论/.test(t)), tabTexts.join(' | '))
    check('保留 简介 / 笔记 / 相关推荐 tab', /简介/.test(tabTexts[0] || '') && /笔记/.test(tabTexts[1] || '') && /相关推荐/.test(tabTexts[2] || ''), tabTexts.join(' | '))

    // 2) 页面里没有评论区节点 / 文案
    const gone = await page.evaluate(() => ({
      cmtEls: document.querySelectorAll('[class*="cmt-"], .cmt, .cmt-editor, [data-comment]').length,
      commentTab: !!document.querySelector('[data-tab="comments"]'),
      text: /评论/.test(document.body.innerText),
      textarea: document.querySelectorAll('.cmt-input, .cmt-editor').length,
    }))
    check('页面无评论区节点（.cmt* / [data-comment]）', gone.cmtEls === 0, `count=${gone.cmtEls}`)
    check('页面无评论输入框', gone.textarea === 0, `count=${gone.textarea}`)
    check('页面文字没有「评论」', !gone.text && !gone.commentTab, JSON.stringify(gone))

    // 3) 桥接层：评论接口已不存在
    const bridge = await page.evaluate(() => {
      const v = (window).bili && (window).bili.video
      return {
        hasComments: !!(v && v.comments),
        hasReplies: !!(v && v.commentReplies),
        hasAdd: !!(v && v.addComment),
        hasRelated: !!(v && v.related),
      }
    })
    check('桥接层已无 video.comments', !bridge.hasComments)
    check('桥接层已无 video.commentReplies', !bridge.hasReplies)
    check('桥接层已无 video.addComment', !bridge.hasAdd)
    check('video.related 仍在', bridge.hasRelated)

    // 4) 三个 tab 都还能切
    const introText = (await page.locator('.panel').first().innerText()).trim()
    check('简介 tab 有内容', introText.length > 5, introText.slice(0, 30).replace(/\n/g, ' '))
    await page.locator('.tabs .tab').nth(2).click()
    await wait(500)
    const relCount = await page.locator('.rowitem').count()
    check('相关推荐 tab 有列表', relCount >= 1, `rowitem=${relCount}`)
    await page.locator('.tabs .tab').nth(1).click()
    await wait(400)
    const notesPanel = await page.evaluate(() => ({
      textarea: !!document.querySelector('.panel textarea.note-input'),
      saveBtn: !!document.querySelector('.panel .btn.primary'),
    }))
    check('笔记 tab 结构还在（输入框 + 保存）', notesPanel.textarea && notesPanel.saveBtn, JSON.stringify(notesPanel))
    await page.screenshot({ path: `${OUT}/1-video-tabs.png` }).catch(() => {})
    await page.locator('.tabs .tab').nth(0).click()
    await wait(300)

    const realErrors = errors.filter(
      (t) => !/mock:\/\/|Content Security Policy|Fetch API cannot load mock|_capacitor_file_|ERR_FILE_NOT_FOUND|Failed to fetch @audio/.test(t),
    )
    check('无真实 console error / pageerror', realErrors.length === 0, realErrors.slice(0, 2).join(' | '))
  } catch (e) {
    results.push({ name: '脚本异常', ok: false })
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
  process.exit(pass === results.length ? 0 : 1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
