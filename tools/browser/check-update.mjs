#!/usr/bin/env node
/**
 * 浏览器验收：应用内更新弹窗（本机构建 0.4.119 改弹窗）
 *
 * 用 addInitScript 注入 `window.__biliUpdateTransport` 顶替原生 UpdatePlugin
 * （真实 native 逻辑在 Android 上，这里验证 store 的解析/比较/交互链路），覆盖：
 *   1. 默认更新源是 GitHub Releases；
 *   2. GitHub 格式有新版 → 居中弹出「发现新版本」弹窗（标题 / 当前版本 · 安装包大小 / 更新内容要点 / 下载并安装 / 稍后 / 忽略此版本 / 浏览器兜底）；
 *   3. 「稍后」关掉弹窗但不记忽略，清掉 24h 频控后能再弹；
 *   4. 「下载并安装」→ 弹窗内进度条 + 百分比 → 用清单里的 apk 地址下载 → 拉起安装 → 弹窗消失；
 *   5. 「忽略此版本」后同版本不再弹；
 *   6. 设置页「查看更新」能重新打开弹窗；
 *   7. 下载失败 → 弹窗内显示错误，按钮恢复可点；
 *   8. 远端版本不高于当前 → 提示已是最新，不弹窗；
 *   9. 本机 update.json 清单格式同样能用；
 *  10. 检查失败时设置页显示错误、弹窗不出现；
 *  11. 无真实 console error。
 *
 * 用法：node tools/browser/check-update.mjs [--port 4238] [--headed]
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
const PORT = argPort >= 0 ? Number(argv[argPort + 1]) : 4238
const HEADED = argv.includes('--headed')
const BASE = `http://127.0.0.1:${PORT}/`
const OUT = process.env.CHECK_UPDATE_OUT || '/tmp/bililite-check-update'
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

const EXPORTED_GH = (versionName) => ({
  tag_name: `v${versionName}-restore`,
  name: `BiliLite ${versionName}（本机构建）`,
  body: `### 这一版\n\n- 修复应用内更新\n- 默认更新源改为 GitHub Releases\n\n下载与安装说明…\n`,
  published_at: '2026-12-13T02:00:00Z',
  assets: [
    { name: 'BiliLite-latest.apk', browser_download_url: 'https://example.com/latest.apk', size: 1, digest: 'sha256:zzz' },
    {
      name: `BiliLite-${versionName}-debug.apk`,
      browser_download_url: `https://example.com/BiliLite-${versionName}-debug.apk`,
      size: 7600000,
      digest: 'sha256:abc123',
    },
  ],
})

const INIT = `
window.__calls = []
window.__downloadUrl = ''
window.__installPath = ''
window.__fakeBody = '{}'
window.__fakeError = ''
window.__downloadDelay = 0
window.__downloadFail = ''
window.__biliUpdateTransport = {
  current: async () => ({ versionCode: 100, versionName: '0.4.96' }),
  check: async (opts) => {
    window.__calls.push(opts && opts.url)
    if (window.__fakeError) throw new Error(window.__fakeError)
    return { body: window.__fakeBody }
  },
  download: async (opts) => {
    window.__downloadUrl = opts && opts.url
    if (window.__downloadFail) throw new Error(window.__downloadFail)
    const d = window.__downloadDelay || 0
    if (d) await new Promise((r) => setTimeout(r, d))
    return { path: '/data/user/0/com.bililite.app/cache/update.apk', size: 7600000 }
  },
  install: async (opts) => {
    window.__installPath = opts && opts.path
    return { needPermission: false }
  },
  addListener: async (event, cb) => {
    setTimeout(() => cb({ received: 3800000, total: 7600000 }), 100)
    return { remove() {} }
  },
}
localStorage.removeItem('study-bili-update-source')
localStorage.removeItem('study-bili-update-skip')
localStorage.removeItem('study-bili-update-last')
localStorage.setItem('study-bili-update-auto', '0')
`

const preview = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { cwd: APP, stdio: 'ignore', detached: true })
let browser
let failed = false

try {
  mkdirSync(OUT, { recursive: true })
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
  await page.addInitScript(INIT)
  await page.goto(`${BASE}?mock=1#/settings`, { waitUntil: 'domcontentloaded' })
  await wait(900)
  await skipSplash(page)

  const setBody = (obj) => page.evaluate((o) => (window.__fakeBody = JSON.stringify(o)), obj)
  const clearBody = () => page.evaluate(() => (window.__fakeBody = '{}'))
  const setErr = (msg) => page.evaluate((m) => (window.__fakeError = m), msg)
  const resetLast = () =>
    page.evaluate(() => {
      localStorage.removeItem('study-bili-update-last')
      localStorage.removeItem('study-bili-update-skip')
    })
  const clickCheck = async () => {
    await page.locator('button', { hasText: '检查更新' }).first().click()
    await wait(500)
  }
  const dlgCount = () => page.locator('[data-update-dialog]').count()
  const maskCount = () => page.locator('.update-mask').count()
  const dlgText = async () => (await page.locator('[data-update-dialog]').first().innerText().catch(() => '')).replace(/\s+/g, ' ')

  // 1) 默认更新源 + 有新版 → 居中弹窗
  await setBody(EXPORTED_GH('0.4.97'))
  await clickCheck()
  const calls = await page.evaluate(() => window.__calls)
  check('默认更新源是 GitHub Releases', (calls[0] || '').startsWith('https://api.github.com/repos/1suien/BiliLite/'), calls[0])
  check('有新版时出现更新弹窗（遮罩 + 弹窗）', (await dlgCount()) === 1 && (await maskCount()) === 1)
  const t1 = await dlgText()
  check('弹窗标题「发现新版本 0.4.97」', t1.includes('发现新版本 0.4.97'), t1.slice(0, 60))
  check('显示当前版本与安装包大小', t1.includes('当前版本 v0.4.96') && t1.includes('安装包 7.2 MB'), t1.slice(0, 90))
  check('有「更新内容」标题与版本行', t1.includes('更新内容') && t1.includes('BiliLite v0.4.97'))
  check('更新内容列出要点', t1.includes('修复应用内更新') && t1.includes('默认更新源改为 GitHub Releases'), t1.slice(60, 200))
  check('主按钮是「下载并安装」', (await page.locator('[data-update-install]').innerText()).includes('下载并安装'))
  check('有「稍后」与「忽略此版本」', (await page.locator('[data-update-later]').innerText()).includes('稍后') && (await page.locator('[data-update-skip]').innerText()).includes('忽略此版本'))
  check('有浏览器下载兜底链接', (await page.locator('[data-update-web]').innerText()).includes('浏览器打开下载页'))
  await page.screenshot({ path: `${OUT}/1-update-dialog.png` })

  // 2) 「稍后」：关掉弹窗但不记忽略，清掉频控后能再弹
  await page.locator('[data-update-later]').click()
  await wait(250)
  check('点「稍后」弹窗关闭', (await dlgCount()) === 0)
  await resetLast()
  await clickCheck()
  check('「稍后」后重新检查仍能再弹', (await dlgCount()) === 1)

  // 3) 下载并安装：进度条 + 百分比 → 用 GitHub 资产地址 → 拉起安装 → 弹窗消失
  await page.evaluate(() => (window.__downloadDelay = 700))
  await page.locator('[data-update-install]').click()
  await wait(300)
  const prog = await page.locator('[data-update-prog]').innerText().catch(() => '')
  check('下载中弹窗内显示进度条与百分比', /下载中 \d+%/.test(prog) && prog.includes('50%'), prog.replace(/\s+/g, ' '))
  const btnTextMid = await page.locator('[data-update-install]').innerText()
  check('下载中主按钮显示「下载中…」且不可点', btnTextMid.includes('下载中') && (await page.locator('[data-update-install]').isDisabled()))
  await page.screenshot({ path: `${OUT}/2-update-progress.png` })
  await wait(900)
  const dl = await page.evaluate(() => window.__downloadUrl)
  const inst = await page.evaluate(() => window.__installPath)
  check('下载用 GitHub 资产地址', dl === 'https://example.com/BiliLite-0.4.97-debug.apk', dl)
  check('下载后拉起系统安装器', !!inst, inst)
  check('安装后弹窗消失', (await dlgCount()) === 0 && (await maskCount()) === 0)

  // 4) 忽略此版本 → 同版本不再弹
  await resetLast()
  await setBody(EXPORTED_GH('0.4.97'))
  await clickCheck()
  check('忽略前能再次弹出', (await dlgCount()) === 1)
  await page.locator('[data-update-skip]').click()
  await wait(300)
  // 只清 24h 频控，保留「忽略此版本」再检查一次，确认不再弹
  await page.evaluate(() => localStorage.removeItem('study-bili-update-last'))
  await clickCheck()
  check('忽略后同版本不再弹', (await dlgCount()) === 0)

  // 5) 设置页「查看更新」能重新打开弹窗（保留最近一次检查到的 latest）
  await resetLast()
  await clickCheck()
  check('查看更新前先弹一次', (await dlgCount()) === 1)
  await page.locator('[data-update-later]').click()
  await wait(250)
  await page.locator('button', { hasText: '查看更新' }).first().click()
  await wait(300)
  check('设置页「查看更新」重新打开弹窗', (await dlgCount()) === 1)

  // 6) 下载失败 → 弹窗内显示错误，按钮恢复可点
  await page.evaluate(() => {
    window.__downloadFail = '下载失败：HTTP 500'
    window.__downloadDelay = 0
  })
  await page.locator('[data-update-install]').click()
  await wait(500)
  const errText = await page.locator('[data-update-error]').innerText().catch(() => '')
  check('下载失败时弹窗内显示错误', errText.includes('下载失败') && errText.includes('HTTP 500'), errText.slice(0, 60))
  check('下载失败后弹窗仍在且按钮恢复「下载并安装」', (await dlgCount()) === 1 && (await page.locator('[data-update-install]').innerText()).includes('下载并安装') && !(await page.locator('[data-update-install]').isDisabled()))
  await page.screenshot({ path: `${OUT}/3-update-download-failed.png` })
  await page.evaluate(() => (window.__downloadFail = ''))
  await page.locator('[data-update-later]').click()
  await wait(250)

  // 7) 远端不比当前新 → 已是最新
  await resetLast()
  await setBody(EXPORTED_GH('0.4.96'))
  await clickCheck()
  check('远端同版本时不弹弹窗', (await dlgCount()) === 0)
  check('提示已是最新版本', (await page.evaluate(() => document.body.innerText)).includes('已是最新'))

  // 8) 本机 update.json 清单格式也能用
  await resetLast()
  await setBody({
    versionCode: 101,
    versionName: '0.4.97',
    apk: 'http://127.0.0.1:3080/dl/BiliLite-0.4.97-debug.apk',
    sha256: 'def456',
    size: 7600000,
    publishedAt: '2026-12-13T10:00:00+08:00',
    notes: ['清单格式也支持'],
  })
  await clickCheck()
  check('本机清单格式也能弹弹窗', (await dlgCount()) === 1)
  check('清单格式的更新内容显示', (await dlgText()).includes('清单格式也支持'))
  await page.locator('[data-update-install]').click()
  await wait(900)
  const dl2 = await page.evaluate(() => window.__downloadUrl)
  check('清单格式用清单里的 apk 地址', dl2 === 'http://127.0.0.1:3080/dl/BiliLite-0.4.97-debug.apk', dl2)
  check('清单格式下载安装后弹窗消失', (await dlgCount()) === 0)

  // 9) 检查失败 → 设置页显示错误，不弹弹窗
  await resetLast()
  await clearBody()
  await setErr('更新服务返回 HTTP 404')
  await clickCheck()
  const pageText = await page.evaluate(() => document.body.innerText)
  check('检查失败时设置页显示错误', pageText.includes('上次检查失败') && pageText.includes('HTTP 404'), '')
  check('检查失败时不弹弹窗', (await dlgCount()) === 0)
  check('设置页有网页下载兜底按钮', pageText.includes('在浏览器打开下载页'))

  check('无真实 console error / pageerror', errors.length === 0, errors.slice(0, 2).join(' | '))
} catch (e) {
  failed = true
  console.error('ERROR', e)
} finally {
  if (browser) await browser.close()
  try {
    process.kill(-preview.pid, 'SIGKILL')
  } catch {
    /* ignore */
  }
}

const passed = results.filter((r) => r.ok).length
console.log(`\n${passed}/${results.length} 通过，截图在 ${OUT}`)
process.exit(failed || passed !== results.length ? 1 : 0)
