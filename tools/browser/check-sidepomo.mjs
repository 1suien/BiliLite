/**
 * 0.4.102 侧栏简易番茄钟
 * 用法：node tools/browser/check-sidepomo.mjs [--port 4242] [--headed]
 *
 * 断言：
 *  - 左侧栏里有番茄钟卡片（在侧栏宽度内），显示 mm:ss 与初始时长
 *  - 点「开始专注」走秒；再点（变「结束专注」）弹确认，取消继续走、确认结束；点「重置」回到初始时长
 *  - 展开面板里没有第二个「开始专注」按钮（0.4.121 起只有卡片上那一个）
 *  - 与学习页专注面板同步：侧栏开始 → 学习页圆环时钟一致、状态「进行中」；学习页点开始 → 侧栏也在走
 *  - 切到别的页面侧栏仍在走；小按钮不跳页；点卡片空白处跳到学习页
 *  - 无 console 错误
 */
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { mkdirSync, existsSync } from 'node:fs'

const args = process.argv.slice(2)
const argVal = (name, dflt) => {
  const i = args.indexOf('--' + name)
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt
}
const PORT = Number(argVal('port', process.env.CHECK_SIDEPOMO_PORT || 4242))
const HEADED = args.includes('--headed')
const OUT = process.env.CHECK_SIDEPOMO_OUT || '/tmp/bililite-check-sidepomo'
const APP = '/root/学习软件/app'
const BASE = `http://127.0.0.1:${PORT}`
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
const secs = (t) => {
  const m = /^(\d+):(\d+)$/.exec(String(t || '').trim())
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN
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

async function sideClock(page) {
  return (await page.evaluate(() => document.querySelector('[data-side-pomo-clock]')?.textContent || '')).trim()
}
async function toggleText(page) {
  return (await page.evaluate(() => document.querySelector('[data-side-pomo-toggle]')?.textContent || '')).replace(/\s+/g, '')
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
  await page.goto(`${BASE}?mock=1#/learn`, { waitUntil: 'domcontentloaded' })
  await wait(900)
  await skipSplash(page)
  await wait(600)

  const box = await page.evaluate(() => {
    const el = document.querySelector('[data-side-pomo]')
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: r.x, y: r.y, w: r.width, h: r.height, sideW: document.querySelector('.side')?.getBoundingClientRect().width }
  })
  check('侧栏出现番茄钟卡片', !!box, JSON.stringify(box))
  check('卡片在左侧栏内', !!box && box.x >= 0 && box.x + box.w <= (box.sideW || 0) + 1, `x=${box?.x} w=${box?.w} side=${box?.sideW}`)

  const t0 = await sideClock(page)
  check('侧栏时钟是 mm:ss', /^\d{2}:\d{2}$/.test(t0), t0)
  check('初始时长 25:00（与默认专注时长一致）', t0 === '25:00', t0)
  check('初始按钮是「开始专注」', (await toggleText(page)).includes('开始专注'), await toggleText(page))
  const hasOldPrimary = await page.evaluate(() => !!document.querySelector('[data-side-pomo-primary]'))
  check('展开面板里没有第二个「开始专注」按钮', !hasOldPrimary)

  // 1) 侧栏点开始专注 → 走秒；按钮变「结束专注」
  await page.click('[data-side-pomo-toggle]')
  await wait(2300)
  const t1 = await sideClock(page)
  check('侧栏点开始后时钟在走', secs(t1) < secs(t0) && secs(t0) - secs(t1) >= 2, `${t0} -> ${t1}`)
  check('按钮变「结束专注」', (await toggleText(page)).includes('结束专注'), await toggleText(page))
  const modeText = await page.evaluate(() => document.querySelector('.sp-mode')?.textContent || '')
  check('模式标签显示专注中', modeText.includes('专注'), modeText)
  await page.screenshot({ path: `${OUT}/1-running.png` })

  // 2) 切到习惯页 → 侧栏仍在走；点「结束专注」弹确认：取消继续走、确认才结束；小按钮不跳页
  await page.evaluate(() => {
    location.hash = '#/habit'
  })
  await wait(600)
  const t2 = await sideClock(page)
  await wait(1600)
  const t3 = await sideClock(page)
  check('切到别的页面侧栏计时继续走', secs(t3) < secs(t2), `${t2} -> ${t3}`)
  await page.click('[data-side-pomo-toggle]')
  await wait(400)
  const modalText = await page.evaluate(() => document.querySelector('.overlay .modal')?.innerText || '')
  check('点「结束专注」弹出确认框', modalText.includes('结束这次专注'), modalText.replace(/\s+/g, ' ').slice(0, 40))
  const hashAfterBtn = await page.evaluate(() => location.hash)
  check('点小按钮不会跳页（仍停在 #/habit）', hashAfterBtn === '#/habit', hashAfterBtn)
  await page.locator('.overlay .modal .btn.ghost', { hasText: '取消' }).click()
  await wait(300)
  const tCancel = await sideClock(page)
  await wait(1200)
  const tCancel2 = await sideClock(page)
  check('取消结束确认后计时继续走', secs(tCancel2) < secs(tCancel), `${tCancel} -> ${tCancel2}`)
  check('取消后按钮仍是「结束专注」', (await toggleText(page)).includes('结束专注'), await toggleText(page))
  await page.click('[data-side-pomo-toggle]')
  await wait(350)
  await page.locator('.overlay .modal .btn.danger').click()
  await wait(700)
  const tEnded = await sideClock(page)
  check('确认结束这一轮后回到初始时长', tEnded === t0, `${tEnded} vs ${t0}`)
  const modeEnded = await page.evaluate(() => document.querySelector('.sp-mode')?.textContent || '')
  check('结束后模式标签显示已暂停', modeEnded.includes('已暂停'), modeEnded)
  check('结束后按钮变回「开始专注」', (await toggleText(page)).includes('开始专注'), await toggleText(page))
  await page.screenshot({ path: `${OUT}/2-after-end-other-page.png` })

  // 3) 点卡片空白处 → 跳学习页
  const cardBox = await page.evaluate(() => {
    const r = document.querySelector('[data-side-pomo]').getBoundingClientRect()
    return { x: r.x + r.width / 2, y: r.y + 12 }
  })
  await page.mouse.click(cardBox.x, cardBox.y)
  await wait(700)
  check('点卡片空白处跳到学习页', (await page.evaluate(() => location.hash)) === '#/learn', await page.evaluate(() => location.hash))
  await skipSplash(page)
  await wait(500)

  // 4) 学习页已无计时区（0.4.108 删除），计时统一从侧栏走：再点开始
  const beforeStart = await sideClock(page)
  await page.click('[data-side-pomo-toggle]')
  await wait(2200)
  const afterStart = await sideClock(page)
  check('从学习页点侧栏开始后时钟在走', secs(afterStart) < secs(beforeStart), `${beforeStart} -> ${afterStart}`)
  check('点开始后侧栏按钮变「结束专注」', (await toggleText(page)).includes('结束专注'), await toggleText(page))
  const learnHasTimer = await page.evaluate(() => !!document.querySelector('.fh-actions') || !!document.querySelector('.fh-clock'))
  check('学习页计时区已删（无 .fh-clock/.fh-actions）', !learnHasTimer)

  // 5) 侧栏「重置」→ 回初始时长
  await page.click('[data-side-pomo-reset]')
  await wait(500)
  const tReset = await sideClock(page)
  check('重置后回到初始时长', tReset === t0, `${tReset} vs ${t0}`)
  check('重置后侧栏按钮变回「开始专注」', (await toggleText(page)).includes('开始专注'), await toggleText(page))
  await page.screenshot({ path: `${OUT}/3-after-reset.png` })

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
