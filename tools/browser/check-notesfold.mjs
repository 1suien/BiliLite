/**
 * 0.4.101 视频笔记：分P全称 + 按分P折叠
 * 用法：node tools/browser/check-notesfold.mjs [--port 4241] [--headed]
 *
 * 断言：
 *  - 视频笔记默认全部收起（只显示 P 号 + 分P名 + 条数），正文默认不出现
 *  - 分P全称来自 pages 接口（mock：P1 正片 / P2 花絮 1），显示为「P1 · 正片」
 *  - 点分P标题展开/收起；aria-expanded 正确
 *  - 「全部展开」「全部收起」按钮生效
 *  - 展开状态刷新后保留（localStorage study-bili-note-expanded）
 *  - 视频组头显示「N 条 · M 个分P」
 *  - 无横向溢出、无 console 错误
 */
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'

const args = process.argv.slice(2)
const argVal = (name, dflt) => {
  const i = args.indexOf('--' + name)
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt
}
const PORT = Number(argVal('port', process.env.CHECK_NOTESFOLD_PORT || 4241))
const HEADED = args.includes('--headed')
const OUT = process.env.CHECK_NOTESFOLD_OUT || '/tmp/bililite-check-notesfold'
const APP = '/root/学习软件/app'
const BASE = `http://127.0.0.1:${PORT}`
import { existsSync } from 'node:fs'
mkdirSync(OUT, { recursive: true })

function browserEnv() {
  const env = { ...process.env }
  const lib = '/root/学习软件/tools/browser/chromium-libs/root/usr/lib/aarch64-linux-gnu'
  if (existsSync(lib)) env.LD_LIBRARY_PATH = lib + (env.LD_LIBRARY_PATH ? ':' + env.LD_LIBRARY_PATH : '')
  const fonts = '/root/学习软件/tools/browser/fonts.conf'
  if (existsSync(fonts)) env.FONTCONFIG_FILE = fonts
  return env
}

const preview = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
  cwd: APP,
  stdio: 'ignore',
  detached: true,
})

async function waitServer() {
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(BASE + '/')
      if (r.ok) return
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error('预览服务没起来：' + BASE)
}

let pass = 0
let fail = 0
const fails = []
function check(name, ok, extra = '') {
  if (ok) {
    pass++
    console.log('PASS ', name + (extra ? ' — ' + extra : ''))
  } else {
    fail++
    fails.push(name)
    console.log('FAIL ', name + (extra ? ' — ' + extra : ''))
  }
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

async function skipSplash(page) {
  for (let i = 0; i < 30; i++) {
    const has = await page.evaluate(() => !!document.getElementById('boot-splash'))
    if (!has) return
    await page.keyboard.press('Escape')
    await page.mouse.click(10, 10)
    await wait(200)
  }
}

async function seedVideoNotes(page) {
  await page.evaluate(async () => {
    await new Promise((resolve, reject) => {
      const req = indexedDB.open('study-bili')
      req.onerror = () => reject(req.error)
      req.onsuccess = () => {
        const db = req.result
        const tx = db.transaction('notes', 'readwrite')
        const store = tx.objectStore('notes')
        store.add({ bvid: 'BV1mock0001', cid: 181112, sec: 65, text: 'P1 的第一条笔记', at: Date.now(), title: '用 100 天学会一门新语言', page: 1 })
        store.add({ bvid: 'BV1mock0001', cid: 181113, sec: 12, text: 'P2 的笔记内容', at: Date.now() - 1000, title: '用 100 天学会一门新语言', page: 2 })
        tx.oncomplete = () => {
          db.close()
          resolve()
        }
        tx.onerror = () => reject(tx.error)
      }
    })
  })
}

const browser = await chromium.launch({ headless: !HEADED, env: browserEnv() })
const ctx = await browser.newContext({ viewport: { width: 1220, height: 860 }, deviceScaleFactor: 1 })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => {
  if (m.type() === 'error') {
    const t = m.text()
    if (!/mock:\/\/|Content Security Policy|Fetch API cannot load mock|Failed to load resource/i.test(t)) errors.push(t)
  }
})

try {
  await waitServer()
  await page.goto(`${BASE}?mock=1#/notes`, { waitUntil: 'domcontentloaded' })
  await wait(900)
  await skipSplash(page)
  await wait(400)
  await seedVideoNotes(page)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await wait(700)
  await skipSplash(page)
  await wait(400)
  await page.click('[data-note-tab-video]')
  await wait(700)

  const headInfo = await page.evaluate(() => {
    const heads = [...document.querySelectorAll('.nt-vpart-head')].map((b) => ({
      text: (b.innerText || '').replace(/\s+/g, ' ').trim(),
      expanded: b.getAttribute('aria-expanded'),
    }))
    return { heads, body: document.body.innerText }
  })
  check('默认收起：正文不出现', !headInfo.body.includes('P1 的第一条笔记') && !headInfo.body.includes('P2 的笔记内容'))
  check('出现两个分P标题', headInfo.heads.length === 2, JSON.stringify(headInfo.heads))
  check('分P标题含全称 P1 · 正片', headInfo.heads[0]?.text.includes('P1 · 正片'), headInfo.heads[0]?.text || '')
  check('分P标题含全称 P2 · 花絮 1', headInfo.heads[1]?.text.includes('P2 · 花絮 1'), headInfo.heads[1]?.text || '')
  check('分P标题显示条数 1 条', headInfo.heads[0]?.text.includes('1 条'), headInfo.heads[0]?.text || '')
  check('分P默认 aria-expanded=false', headInfo.heads.every((h) => h.expanded === 'false'))
  const grp = await page.evaluate(() => (document.querySelector('.nt-vgroup-n')?.textContent || '').trim())
  check('视频组头显示「2 条 · 2 个分P」', grp.includes('2 条') && grp.includes('2 个分P'), grp)

  // 点 P1 展开
  await page.click('[data-note-part="BV1mock0001|1"]')
  await wait(200)
  const after1 = await page.evaluate(() => ({
    body: document.body.innerText,
    exp: [...document.querySelectorAll('.nt-vpart-head')].map((b) => b.getAttribute('aria-expanded')),
  }))
  check('点 P1 后 P1 笔记出现', after1.body.includes('P1 的第一条笔记'))
  check('P2 仍保持收起', !after1.body.includes('P2 的笔记内容'))
  check('P1 aria-expanded 变 true', after1.exp[0] === 'true' && after1.exp[1] === 'false', JSON.stringify(after1.exp))
  await page.screenshot({ path: `${OUT}/1-one-expanded.png` })

  // 再点收起
  await page.click('[data-note-part="BV1mock0001|1"]')
  await wait(200)
  const after2 = await page.evaluate(() => document.body.innerText)
  check('再点 P1 收起', !after2.includes('P1 的第一条笔记'))

  // 全部展开
  await page.click('[data-note-expand-all]')
  await wait(250)
  const allExp = await page.evaluate(() => ({
    body: document.body.innerText,
    exp: [...document.querySelectorAll('.nt-vpart-head')].map((b) => b.getAttribute('aria-expanded')),
  }))
  check('全部展开后两条正文都出现', allExp.body.includes('P1 的第一条笔记') && allExp.body.includes('P2 的笔记内容'))
  check('两个分P都 aria-expanded=true', allExp.exp.every((x) => x === 'true'), JSON.stringify(allExp.exp))
  check('全部展开后「全部展开」按钮禁用', await page.evaluate(() => document.querySelector('[data-note-expand-all]')?.hasAttribute('disabled')))
  await page.screenshot({ path: `${OUT}/2-all-expanded.png` })

  // 全部收起
  await page.click('[data-note-collapse-all]')
  await wait(250)
  const allCol = await page.evaluate(() => document.body.innerText)
  check('全部收起后正文都不出现', !allCol.includes('P1 的第一条笔记') && !allCol.includes('P2 的笔记内容'))

  // 只展开 P2，刷新后应记住
  await page.click('[data-note-part="BV1mock0001|2"]')
  await wait(250)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await wait(700)
  await skipSplash(page)
  await wait(400)
  await page.click('[data-note-tab-video]')
  await wait(700)
  const afterReload = await page.evaluate(() => ({
    body: document.body.innerText,
    exp: [...document.querySelectorAll('.nt-vpart-head')].map((b) => b.getAttribute('aria-expanded')),
  }))
  check('刷新后记住展开状态（只展开 P2）', afterReload.exp[0] === 'false' && afterReload.exp[1] === 'true', JSON.stringify(afterReload.exp))
  check('刷新后 P2 正文在、P1 正文不在', afterReload.body.includes('P2 的笔记内容') && !afterReload.body.includes('P1 的第一条笔记'))
  await page.screenshot({ path: `${OUT}/3-after-reload.png` })

  // 无横向溢出
  const ov = await page.evaluate(() => ({ docW: document.documentElement.scrollWidth, winW: window.innerWidth }))
  check('无横向溢出', ov.docW <= ov.winW, JSON.stringify(ov))
  check('无真实 console error / pageerror', errors.length === 0, errors.slice(0, 2).join(' | '))
} catch (e) {
  fail++
  fails.push('异常：' + (e && e.message ? e.message : e))
  console.log('FAIL  异常：' + (e && e.message ? e.message : e))
  try {
    await page.screenshot({ path: `${OUT}/error.png` })
  } catch {
    /* ignore */
  }
} finally {
  await browser.close()
  try {
    process.kill(-preview.pid, 'SIGKILL')
  } catch {
    /* ignore */
  }
}

console.log('')
console.log(`${pass}/${pass + fail} 通过，截图在 ${OUT}`)
if (fail) {
  console.log(fails.map((x) => ' - ' + x).join('\n'))
  process.exit(1)
}
process.exit(0)
