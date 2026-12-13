#!/usr/bin/env node
/**
 * 浏览器验收：扫码登录失败时的重试与网络自查（0.4.98）
 *
 * 背景：平板上扫码登录弹窗显示「二维码不可用 / 请求已取消」。
 * 0.4.98 的做法：二维码请求 12s/20s/30s 重试 3 次、连接超时缩到 8s、
 * 失败后给出「网络超时 + 第几次/耗时」明细，并提供「检测网络」自查（api / passport 两条）。
 *
 * 这里在 mock 桥下顶替 `window.bili.auth.qrGenerate`，覆盖：
 *   1. 前两次超时、第三次成功 → 自动重试出二维码（调用 3 次）；
 *   2. 三次都超时 → 显示「网络超时」+ 明细（第 3 次 / AbortError）；
 *   3. 「检测网络」→ 出现 api / passport 两行自查结果；
 *   4. 「复制信息」按钮存在、点完有提示；
 *   5. 无真实 console error。
 *
 * 用法：node tools/browser/check-login98.mjs [--port 4239] [--headed]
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
const PORT = argPort >= 0 ? Number(argv[argPort + 1]) : 4239
const HEADED = argv.includes('--headed')
const BASE = `http://127.0.0.1:${PORT}/`
const OUT = process.env.CHECK_LOGIN98_OUT || '/tmp/bililite-check-login98'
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
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`)
}

const preview = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { cwd: APP, stdio: 'ignore', detached: true })
let browser
let failed = false

try {
  await waitServer(BASE)
  browser = await chromium.launch({ headless: !HEADED, env: browserEnv() })
  const page = await browser.newPage({ viewport: { width: 1220, height: 800 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    if (m.type() !== 'error') return
    const t = m.text()
    if (/mock:\/\/|Content Security Policy|Fetch API cannot load mock|ERR_FAILED|Failed to load resource/i.test(t)) return
    errors.push(t)
  })
  await page.addInitScript(`
    localStorage.setItem('bililite.mock.loggedIn', '0')
  `)
  await page.goto(`${BASE}?mock=1#/settings`, { waitUntil: 'domcontentloaded' })
  await wait(900)
  await skipSplash(page)

  // 装一个可控的 qrGenerate：前 N 次超时，之后走 mock 原实现
  const installQr = (failTimes, always = false) =>
    page.evaluate(
      ({ failTimes, always }) => {
        const real = window.bili.auth.qrGenerate.bind(window.bili.auth)
        window.__qrCalls = 0
        window.__qrFailTimes = failTimes
        window.__qrAlways = always
        window.bili.auth.qrGenerate = async (opts) => {
          window.__qrCalls++
          if (window.__qrAlways || window.__qrCalls <= window.__qrFailTimes) {
            const e = new Error('请求已取消')
            e.name = 'AbortError'
            throw e
          }
          return real(opts)
        }
      },
      { failTimes, always },
    )

  const openLogin = async () => {
    await page.locator('button', { hasText: '扫码登录' }).first().click()
    await wait(400)
  }
  const qrState = async () => (await page.locator('.qr-state').first().innerText().catch(() => '')).trim()
  const qrDetail = async () => (await page.locator('.qr-detail').first().innerText().catch(() => '')).trim()

  // 1) 前两次超时 → 自动重试成功
  await installQr(2)
  await openLogin()
  await wait(4200)
  const calls1 = await page.evaluate(() => window.__qrCalls)
  check('自动重试：共调用 3 次 qrGenerate', calls1 === 3, `calls=${calls1}`)
  check('第三次成功后显示二维码', (await page.locator('.modal .qr-wrap canvas').isVisible().catch(() => false)) === true)
  check('成功提示为「请用 B 站 App 扫码」', (await qrState()).includes('请用 B 站 App 扫码'), await qrState())
  check('成功时不显示失败明细', (await page.locator('.qr-detail').count()) === 0)
  await page.screenshot({ path: `${OUT}/1-retry-ok.png` })

  // 2) 三次都超时 → 明确提示 + 明细
  await installQr(0, true)
  await page.locator('.modal button', { hasText: '刷新二维码' }).first().click()
  await wait(7000)
  const st = await qrState()
  const dt = await qrDetail()
  check('全部失败时提示网络超时', st.includes('网络超时') || st.includes('连不上 B 站登录服务'), st)
  check('失败明细包含「第 3 次」', dt.includes('第 3 次'), dt)
  check('失败明细包含 AbortError', dt.includes('AbortError'), dt)
  check('失败时二维码区域不可用', (await page.locator('.modal .qr-wrap canvas').isVisible().catch(() => false)) === false)
  await page.screenshot({ path: `${OUT}/2-all-timeout.png` })

  // 3) 检测网络 → 两行自查结果
  await page.locator('.modal button', { hasText: '检测网络' }).first().click()
  await wait(900)
  check('检测网络后出现自查面板', (await page.locator('[data-login-diag]').isVisible().catch(() => false)) === true)
  const rows = page.locator('[data-login-diag] .diag-row')
  check('自查有两行（api / passport）', (await rows.count()) === 2, `rows=${await rows.count()}`)
  const diagText = (await page.locator('[data-login-diag]').innerText()).replace(/\s+/g, ' ')
  check('自查包含 B 站接口与登录二维码两项', diagText.includes('api.bilibili.com') && diagText.includes('passport.bilibili.com'), diagText.slice(0, 100))
  check('失败项标红（存在 bad 点）', (await page.locator('[data-login-diag] .diag-dot.bad').count()) >= 1)
  await page.screenshot({ path: `${OUT}/3-diagnose.png` })

  // 4) 复制信息
  const copyBtn = page.locator('[data-login-diag] button', { hasText: '复制信息' }).first()
  check('有「复制信息」按钮', (await copyBtn.count()) === 1)
  check('「复制信息」按钮可点', (await copyBtn.isEnabled()) === true)
  // 说明：headless Chromium 里 navigator.clipboard.writeText 会让渲染进程崩（无剪贴板权限），
  // 组件里已加了 1s 超时兜底；这里不点它，剪贴板行为留给真机验证。

  // 5) 无真实 console error
  check('无真实 console error / pageerror', errors.length === 0, errors.slice(0, 2).join(' | '))
} catch (e) {
  failed = true
  console.error('运行出错：', e)
} finally {
  const pass = results.filter((r) => r.ok).length
  console.log(`\n${pass}/${results.length} 通过，截图在 ${OUT}`)
  if (browser) await browser.close().catch(() => {})
  try {
    process.kill(-preview.pid, 'SIGKILL')
  } catch {
    /* ignore */
  }
  if (failed || pass !== results.length) process.exitCode = 1
}
