#!/usr/bin/env node
/**
 * 浏览器验收：分享 / 「用其他应用打开」导入的渲染层流程（本机构建 0.4.118）
 *
 * 用法：node tools/browser/check-share.mjs [--port 4251] [--headed]
 *
 * 背景：用户在平板上用 WPS 网盘打开视频 →「用其他应用打开」→ 选 BiliLite，
 * 结果停在「本地」页什么都没发生（0.4.118 之前渲染层对 failed/skipped 静默丢弃，
 * 本地页右上角版本号还写死 v0.4.27 看不清装的是哪一版）。这里用 mock 桥的
 * `__mockPlatform='android'` + `__mockSharedPending` 钩子验证渲染层四件事：
 *   1. 导入成功：提示「已收到「…」，开始播放」并跳到 /local/<id>，本地页版本号显示真实版本；
 *   2. 导入失败（failed）：弹出「收到分享但读不出来：…」的错误提示，不跳页；
 *   3. 不是音视频（skipped）：弹出「收到分享的文件不是视频/音频：…」；
 *   4. localShare 事件（原生 onNewIntent 触发）能再次触发导入；成功+跳过混合时提示数量。
 * 原生侧（MainActivity / LocalMediaPlugin 的复制与嗅探）不在浏览器里测，靠编译与真机确认。
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const APP = resolve(ROOT, 'app')
const argv = process.argv.slice(2)
const argPort = argv.indexOf('--port')
const PORT = argPort >= 0 ? Number(argv[argPort + 1]) : 4251
const HEADED = argv.includes('--headed')
const BASE = `http://127.0.0.1:${PORT}/`
const OUT = process.env.CHECK_SHARE_OUT || '/tmp/bililite-check-share'
const APP_VERSION = JSON.parse(readFileSync(resolve(APP, 'package.json'), 'utf8')).version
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

const SHARE_ENTRY = {
  id: 'mock-local-0',
  path: '/mock/课程视频/分享测试.mp4',
  name: '分享测试.mp4',
  dir: '本机导入',
  ext: 'mp4',
  size: 68 * 1024 * 1024,
  mtime: Date.now(),
  mime: 'video/mp4',
  url: 'mock://share-test',
  native: true,
}

/** 新开一个页面并注入分享结果；返回 { page, errors, toasts } */
async function openWithShare(browser, sharedResult) {
  const page = await browser.newPage({ viewport: { width: 1220, height: 800 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !/mock:\/\/|Content Security Policy|Failed to fetch @audio/.test(msg.text())) {
      errors.push(msg.text())
    }
  })
  await page.addInitScript((res) => {
    window.__mockPlatform = 'android'
    window.__shareCalls = []
    window.__mockSharedPending = async () => {
      window.__shareCalls.push(1)
      return res
    }
  }, sharedResult)
  await page.goto(`${BASE}?mock=1#/learn`, { waitUntil: 'networkidle' })
  await page.waitForSelector('.side', { timeout: 15000 })
  await wait(900)
  return { page, errors }
}

async function toastTexts(page) {
  return (await page.locator('.toast').allInnerTexts()).join(' | ')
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

  // 场景 1：导入成功 → 提示 + 跳转播放页；本地页版本号显示真实版本
  {
    const { page, errors } = await openWithShare(browser, { entries: [SHARE_ENTRY], failed: [], skipped: [], count: 1 })
    const toasts = await toastTexts(page)
    check('成功导入：提示「已收到「分享测试.mp4」，开始播放」', toasts.includes('已收到「分享测试.mp4」，开始播放'), toasts.slice(0, 90))
    const hash = await page.evaluate(() => location.hash)
    check('成功导入：跳到 /local/mock-local-0 播放页', hash.includes('/local/mock-local-0'), hash)
    await page.screenshot({ path: `${OUT}/1-share-ok.png` })
    // 回本地列表页看版本号（之前写死 v0.4.27，装哪一版看不出来）
    await page.goto(`${BASE}?mock=1#/local`, { waitUntil: 'networkidle' })
    await page.waitForSelector('[data-local-version]', { timeout: 8000 })
    await wait(500)
    const ver = (await page.locator('[data-local-version]').innerText()).trim()
    check('本地页版本号显示真实版本（不再写死 v0.4.27）', ver === `v${APP_VERSION}`, ver)
    await page.screenshot({ path: `${OUT}/4-local-version.png` })
    check('成功场景无真实 console/page error', errors.length === 0, errors.slice(0, 2).join(' | '))
    await page.close()
  }

  // 场景 2：分享来的文件读不出来（failed 非空）→ 明确报错，不跳页
  {
    const { page, errors } = await openWithShare(browser, {
      entries: [],
      failed: ['L011 练习.mp4：读不到文件（对方 App 没有给 BiliLite 读取权限）'],
      skipped: [],
      count: 0,
    })
    const toasts = await toastTexts(page)
    check('读不出来：弹出「收到分享但读不出来：…」', toasts.includes('收到分享但读不出来：L011 练习.mp4'), toasts.slice(0, 100))
    const hash = await page.evaluate(() => location.hash)
    check('读不出来：不跳转（仍在原页面）', !hash.includes('/local'), hash)
    await page.screenshot({ path: `${OUT}/2-share-failed.png` })
    check('失败场景无真实 console/page error', errors.length === 0, errors.slice(0, 2).join(' | '))
    await page.close()
  }

  // 场景 3：分享来的不是音视频（skipped 非空）→ 明确提示
  {
    const { page } = await openWithShare(browser, { entries: [], failed: [], skipped: ['课程表.xlsx'], count: 0 })
    const toasts = await toastTexts(page)
    check('不是音视频：弹出「收到分享的文件不是视频/音频：课程表.xlsx」', toasts.includes('收到分享的文件不是视频/音频：课程表.xlsx'), toasts.slice(0, 100))
    await page.screenshot({ path: `${OUT}/3-share-skipped.png` })
    await page.close()
  }

  // 场景 4：成功 1 个 + 跳过 1 个 → 混合提示
  {
    const { page, errors } = await openWithShare(browser, {
      entries: [SHARE_ENTRY],
      failed: [],
      skipped: ['课程表.xlsx'],
      count: 1,
    })
    const toasts = await toastTexts(page)
    check(
      '混合：提示「已收到 1 个，另有 1 个没导入（不是视频或读不出来）」',
      toasts.includes('已收到 1 个，另有 1 个没导入'), toasts.slice(0, 100),
    )
    await page.screenshot({ path: `${OUT}/5-share-mixed.png` })
    check('混合场景无真实 console/page error', errors.length === 0, errors.slice(0, 2).join(' | '))
    await page.close()
  }

  // 场景 5：localShare 事件（原生 onNewIntent 发来的）能触发导入——首次打开没有分享，随后事件到达
  {
    const page = await browser.newPage({ viewport: { width: 1220, height: 800 } })
    const errors = []
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !/mock:\/\/|Content Security Policy|Failed to fetch @audio/.test(msg.text())) errors.push(msg.text())
    })
    await page.addInitScript((entry) => {
      window.__mockPlatform = 'android'
      window.__sharePhase = 0
      window.__mockSharedPending = async () =>
        window.__sharePhase
          ? { entries: [entry], failed: [], skipped: [], count: 1 }
          : { entries: [], failed: [], skipped: [], count: 0 }
    }, SHARE_ENTRY)
    await page.goto(`${BASE}?mock=1#/learn`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.side', { timeout: 15000 })
    await wait(700)
    const before = await page.evaluate(() => location.hash)
    check('无分享时停留在原页面', !before.includes('/local'), before)
    await page.evaluate(() => {
      window.__sharePhase = 1
      window.dispatchEvent(new Event('localShare'))
    })
    await wait(1000)
    const toasts2 = await toastTexts(page)
    check('localShare 事件能触发导入（onNewIntent 路径）', toasts2.includes('已收到「分享测试.mp4」，开始播放'), toasts2.slice(0, 100))
    const hash = await page.evaluate(() => location.hash)
    check('localShare 后跳到播放页', hash.includes('/local/mock-local-0'), hash)
    check('localShare 场景无真实 console/page error', errors.length === 0, errors.slice(0, 2).join(' | '))
    await page.close()
  }

  const passed = results.filter((r) => r.ok).length
  console.log(`\n${passed}/${results.length} 通过，截图在 ${OUT}-*.png`)
  failed = passed !== results.length
} catch (e) {
  failed = true
  console.error('验收脚本异常：', e)
} finally {
  try {
    if (browser) await browser.close()
  } catch {
    /* ignore */
  }
  try {
    process.kill(-preview.pid, 'SIGKILL')
  } catch {
    /* ignore */
  }
  process.exit(failed ? 1 : 0)
}
