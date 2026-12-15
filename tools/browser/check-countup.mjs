/**
 * 0.4.103 正计时 + 侧栏展开全部功能
 * 用法：node tools/browser/check-countup.mjs [--port 4243] [--headed]
 *
 * 断言：
 *  - 默认番茄钟：模式按钮两个，圆环不是 stopwatch，25:00
 *  - 切正计时：秒表模式（不画进度环）、00:00、状态文案「正计时」、学习页按钮「开始专注」
 *  - 侧栏展开面板：模式（正计时选中）、目标下拉、时长输入隐藏、主按钮、全屏按钮
 *  - 正计时开始后走秒（用 page.clock 快进 33 秒）；计时中模式按钮禁用
 *  - 学习页/侧栏时钟一致；正计时结束要确认 → 写一条 completed=true、timer='countup' 的专注记录、不进休息
 *  - 不足 30 秒手动结束：不写记录、提示
 *  - 全屏按钮打开大圆环；无 console 错误
 */
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { mkdirSync, existsSync } from 'node:fs'

const args = process.argv.slice(2)
const argVal = (name, dflt) => {
  const i = args.indexOf('--' + name)
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt
}
const PORT = Number(argVal('port', process.env.CHECK_COUNTUP_PORT || 4243))
const HEADED = args.includes('--headed')
const OUT = process.env.CHECK_COUNTUP_OUT || '/tmp/bililite-check-countup'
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
/** 把 mm:ss / h:mm:ss 解析成秒 */
const secs = (t) => {
  const p = String(t || '')
    .trim()
    .split(':')
    .map(Number)
  if (p.some((n) => !Number.isFinite(n))) return NaN
  return p.reduce((a, b) => a * 60 + b, 0)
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

const sideClock = async (page) =>
  (await page.evaluate(() => document.querySelector('[data-side-pomo-clock]')?.textContent || '')).trim()
const learnClock = async (page) =>
  (await page.evaluate(() => document.querySelector('[data-focus-clock]')?.textContent || '')).trim()
const primaryLabel = async (page) =>
  (await page.evaluate(() => document.querySelector('.fh-actions button.btn.primary')?.textContent || '')).trim()
const bodyText = async (page) => page.evaluate(() => document.body.innerText)
async function readFocusSessions(page) {
  return page.evaluate(async () => {
    const list = await new Promise((resolve) => {
      const req = indexedDB.open('study-bili')
      req.onerror = () => resolve([])
      req.onsuccess = () => {
        const db = req.result
        const tx = db.transaction('focus', 'readonly')
        const all = tx.objectStore('focus').getAll()
        all.onsuccess = () => resolve(all.result || [])
        all.onerror = () => resolve([])
      }
    })
    return list.map((r) => ({
      mode: r.mode,
      completed: r.completed,
      seconds: r.seconds,
      timer: r.timer,
      task: r.task || null,
    }))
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
  await page.goto(`${BASE}?mock=1#/learn`, { waitUntil: 'domcontentloaded' })
  await wait(900)
  await skipSplash(page)
  await wait(600)

  // 1) 默认番茄钟
  const modeCount = await page.evaluate(() => document.querySelectorAll('[data-focus-mode]').length)
  const pomoActive = await page.evaluate(
    () => document.querySelector('[data-focus-mode="pomodoro"]')?.className || '',
  )
  const ringIsStop = await page.evaluate(() => !!document.querySelector('.fh-ring.stopwatch'))
  check('学习页有番茄钟/正计时两个模式按钮', modeCount === 2, `count=${modeCount}`)
  check('默认选中番茄钟模式', pomoActive.includes('primary'), pomoActive)
  check('番茄钟模式圆环不是秒表', !ringIsStop)
  const pTimer = await learnClock(page)
  check('番茄钟初始显示 25:00', pTimer === '25:00', pTimer)

  // 2) 切到正计时
  await page.click('[data-focus-mode="countup"]')
  await wait(400)
  const cntActive = await page.evaluate(
    () => document.querySelector('[data-focus-mode="countup"]')?.className || '',
  )
  const ringStop = await page.evaluate(() => {
    const r = document.querySelector('.fh-ring')
    return !!r && r.classList.contains('stopwatch')
  })
  const c0 = await learnClock(page)
  const s0 = await sideClock(page)
  const txt0 = await bodyText(page)
  check('正计时模式按钮变选中', cntActive.includes('primary'), cntActive)
  check('正计时不画进度环（秒表圆）', ringStop)
  check('正计时初始 00:00', c0 === '00:00', c0)
  check('正计时文案出现', txt0.includes('正计时'), '')
  check('学习页主按钮仍是「开始专注」', (await primaryLabel(page)).includes('开始专注'))
  check('侧栏也切到秒表、显示 00:00', s0 === '00:00', s0)
  await page.screenshot({ path: `${OUT}/1-countup-ready.png` })

  // 3) 侧栏展开面板
  await page.click('[data-side-pomo-expand]')
  await wait(350)
  const panel = await page.evaluate(() => {
    const el = document.querySelector('[data-side-pomo-panel]')
    if (!el) return null
    const r = el.getBoundingClientRect()
    const modeBtn = document.querySelector('[data-side-pomo-mode="countup"]')
    return {
      visible: r.width > 0 && r.height > 0,
      countupPrimary: (modeBtn?.className || '').includes('primary'),
      hasTarget: !!document.querySelector('[data-side-pomo-target]'),
      hasFocusInput: !!document.querySelector('[data-side-pomo-focus]'),
      primary: (document.querySelector('[data-side-pomo-primary]')?.textContent || '').trim(),
      hasFull: !!document.querySelector('[data-side-pomo-full]'),
      stopwatch: !!document.querySelector('[data-side-pomo-stopwatch]'),
    }
  })
  check('侧栏展开面板可见', !!panel && panel.visible, JSON.stringify(panel))
  check('面板里正计时选中', !!panel && panel.countupPrimary)
  check('面板里有目标下拉', !!panel && panel.hasTarget)
  check('正计时下不显示番茄时长输入', !!panel && !panel.hasFocusInput)
  check('面板主按钮是「开始专注」', !!panel && panel.primary.includes('开始专注'), panel?.primary)
  check('面板里有全屏按钮', !!panel && panel.hasFull)
  check('侧栏秒表容器显示', !!panel && panel.stopwatch)

  // —— 冻结时钟，方便把 30 秒门槛测出来 ——
  await page.clock.install({ time: new Date() })

  // 4) 用面板主按钮开始正计时
  await page.click('[data-side-pomo-primary]')
  await page.clock.runFor(1200)
  const run1 = await learnClock(page)
  const runSide = await sideClock(page)
  const running = await page.evaluate(() => {
    const learnMode = document.querySelector('[data-focus-mode="pomodoro"]')
    const sideMode = document.querySelector('[data-side-pomo-mode="pomodoro"]')
    return {
      learnDisabled: !!learnMode && learnMode.disabled,
      sideDisabled: !!sideMode && sideMode.disabled,
      state: (document.querySelector('[data-side-pomo-state]')?.textContent || '').trim(),
      sub: (document.querySelector('.fh-sub')?.textContent || '').trim(),
      toggle: (document.querySelector('[data-side-pomo-toggle]')?.textContent || '').replace(/\s+/g, ''),
      primary: (document.querySelector('[data-side-pomo-primary]')?.textContent || '').trim(),
      body: document.body.innerText,
    }
  })
  check('正计时开始后走秒（1 秒后 ≥ 1s）', secs(run1) >= 1, run1)
  check('学习页/侧栏正计时一致', secs(run1) === secs(runSide), `${run1} vs ${runSide}`)
  check('计时中模式按钮禁用（学习页/侧栏）', running.learnDisabled && running.sideDisabled)
  check('正计时状态标签显示正计时中', running.state.includes('正计时'), running.state)
  check('主按钮在运行中变为「结束专注」', running.primary.includes('结束专注'), running.primary)
  check('侧栏按钮显示暂停', running.toggle.includes('暂停'), running.toggle)
  check('学习页副标题显示正计时中', running.sub.includes('正计时中'), running.sub)
  await page.screenshot({ path: `${OUT}/2-countup-running.png` })

  // 快进到 33 秒
  await page.clock.runFor(33000)
  const run33 = await learnClock(page)
  check('快进后正计时走到 33 秒左右', secs(run33) >= 33 && secs(run33) <= 36, run33)

  // 5) 结束正计时：要确认 → 写一条 completed 记录 → 不进休息
  const before = (await readFocusSessions(page)).length
  await page.click('[data-side-pomo-primary]')
  await page.clock.runFor(300)
  const modal = await page.evaluate(() => {
    const m = document.querySelector('.overlay .modal')
    if (!m) return null
    return {
      title: (m.querySelector('h3')?.textContent || '').trim(),
      ok: (m.querySelector('.btn.danger')?.textContent || '').trim(),
    }
  })
  check('结束正计时弹出确认', !!modal && modal.title.includes('结束这次专注'), JSON.stringify(modal))
  await page.screenshot({ path: `${OUT}/3-confirm.png` })
  await page.click('.overlay .modal .btn.danger')
  await page.clock.runFor(1500)
  await wait(300)
  const after = await readFocusSessions(page)
  const last = after[after.length - 1]
  check('写入了 1 条专注记录', after.length === before + 1, `${before} -> ${after.length}`)
  check(
    '记录是 completed=true、mode=focus、timer=countup、≥30 秒',
    !!last && last.completed === true && last.mode === 'focus' && last.timer === 'countup' && last.seconds >= 30,
    JSON.stringify(last),
  )
  const afterTxt = await bodyText(page)
  check('没有进入休息（页面无「休息中」/「休息」状态）', !afterTxt.includes('休息中'), '')
  const afterState = await page.evaluate(() => (document.querySelector('[data-side-pomo-state]')?.textContent || '').trim())
  check('侧栏回到「已暂停」', afterState.includes('已暂停'), afterState)
  check('学习页主按钮回到「开始专注」', (await primaryLabel(page)).includes('开始专注'), await primaryLabel(page))
  check('结束提示「已完成」/计入学习时长', /正计时结束|计入学习/.test(afterTxt), '')

  // 6) 不足 30 秒手动结束：不写记录
  const before2 = (await readFocusSessions(page)).length
  await page.click('[data-side-pomo-toggle]')
  await page.clock.runFor(3000)
  await page.click('.fh-actions button.btn.primary')
  await page.clock.runFor(300)
  await page.click('.overlay .modal .btn.danger')
  await page.clock.runFor(1200)
  await wait(250)
  const after2 = await readFocusSessions(page)
  const txt2 = await bodyText(page)
  check('不足 30 秒不写记录', after2.length === before2, `${before2} -> ${after2.length}`)
  check('不足 30 秒有提示', txt2.includes('不到 30 秒') || txt2.includes('没有记进'), '')

  // 7) 全屏按钮
  await page.click('[data-side-pomo-full]')
  await page.clock.runFor(800)
  const fullOpen = await page.evaluate(() => {
    const el = document.querySelector('.focus-full')
    return !!el && el.getBoundingClientRect().width > 0
  })
  check('「全屏」打开学习页大圆环', fullOpen)
  if (fullOpen) {
    await page.keyboard.press('Escape')
    await page.clock.runFor(400)
  }

  // 8) 切回番茄钟模式
  await page.click('[data-focus-mode="pomodoro"]')
  await page.clock.runFor(500)
  const backClock = await learnClock(page)
  const backRing = await page.evaluate(() => {
    const r = document.querySelector('.fh-ring')
    return !!r && !r.classList.contains('stopwatch')
  })
  check('切回番茄钟后恢复倒计时圆环', backRing && /^\d{2}:\d{2}$/.test(backClock), backClock)
  await page.screenshot({ path: `${OUT}/4-back-pomodoro.png` })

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
