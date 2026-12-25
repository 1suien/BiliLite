/**
 * 0.4.103 正计时 + 侧栏展开全部功能（0.4.108 起学习页计时区已删，全部走侧栏）
 * 用法：node tools/browser/check-countup.mjs [--port 4243] [--headed]
 *
 * 断言：
 *  - 学习页旧计时区已删（无 .fh-right/[data-focus-clock]/.fh-ring）
 *  - 默认番茄钟：25:00；展开面板：两个模式按钮、默认番茄钟选中、目标下拉、时长输入、全屏按钮
 *  - 切正计时：秒表容器显示、不显示时长输入、00:00、主按钮「开始专注」、状态带「正计时」
 *  - 正计时开始后走秒（page.clock 快进）；计时中模式按钮禁用
 *  - 结束正计时要确认 → 写一条 completed=true、timer='countup'、≥30 秒的专注记录、不进休息
 *  - 不足 30 秒手动结束：不写记录、提示
 *  - 全屏按钮打开大圆环、Esc 关闭；切回番茄钟恢复倒计时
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
const bodyText = async (page) => page.evaluate(() => document.body.innerText)
const pick = (page, sel) =>
  page.evaluate((s) => {
    const el = document.querySelector(s)
    if (!el) return null
    const r = el.getBoundingClientRect()
    return {
      visible: r.width > 0 && r.height > 0,
      class: el.className || '',
      disabled: !!el.disabled,
      text: (el.textContent || '').replace(/\s+/g, ' ').trim(),
    }
  }, sel)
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

  // 0) 学习页旧计时区已删（0.4.108）
  const oldTimer = await page.evaluate(
    () => !!document.querySelector('.fh-right') || !!document.querySelector('[data-focus-clock]') || !!document.querySelector('.fh-ring'),
  )
  check('学习页旧计时区已删（无 .fh-right/[data-focus-clock]/.fh-ring）', !oldTimer)

  // 1) 默认番茄钟
  check('侧栏初始显示 25:00', (await sideClock(page)) === '25:00', await sideClock(page))
  await page.click('[data-side-pomo-expand]')
  await wait(350)
  const panel0 = await page.evaluate(() => {
    const el = document.querySelector('[data-side-pomo-panel]')
    const r = el ? el.getBoundingClientRect() : null
    return {
      visible: !!r && r.width > 0 && r.height > 0,
      modeCount: document.querySelectorAll('[data-side-pomo-mode]').length,
      pomoPrimary: (document.querySelector('[data-side-pomo-mode="pomodoro"]')?.className || '').includes('primary'),
      hasTarget: !!document.querySelector('[data-side-pomo-target]'),
      hasFocusInput: !!document.querySelector('[data-side-pomo-focus]'),
      hasFull: !!document.querySelector('[data-side-pomo-full]'),
      hasOldPrimary: !!document.querySelector('[data-side-pomo-primary]'),
    }
  })
  check('侧栏展开面板可见', panel0.visible, JSON.stringify(panel0))
  check('面板里两个模式按钮', panel0.modeCount === 2, `count=${panel0.modeCount}`)
  check('默认选中番茄钟', panel0.pomoPrimary)
  check('番茄钟模式有目标下拉', panel0.hasTarget)
  check('番茄钟模式显示时长输入', panel0.hasFocusInput)
  check('面板里有全屏按钮', panel0.hasFull)
  check('面板里不再有第二个开始/结束按钮（0.4.121 起只有卡片上那一个）', !panel0.hasOldPrimary)

  // 2) 切到正计时
  await page.click('[data-side-pomo-mode="countup"]')
  await wait(400)
  const cntActive = await pick(page, '[data-side-pomo-mode="countup"]')
  const stopwatch = await pick(page, '[data-side-pomo-stopwatch]')
  const focusInput = await pick(page, '[data-side-pomo-focus]')
  const primary0 = await pick(page, '[data-side-pomo-toggle]')
  const state0 = await pick(page, '[data-side-pomo-state]')
  const c0 = await sideClock(page)
  check('正计时模式按钮变选中', !!cntActive && cntActive.class.includes('primary'), cntActive?.class)
  check('正计时显示秒表容器', !!stopwatch && stopwatch.visible)
  check('正计时不显示番茄时长输入', !focusInput || !focusInput.visible)
  check('正计时初始 00:00', c0 === '00:00', c0)
  check('正计时卡片按钮仍是「开始专注」', !!primary0 && primary0.text.includes('开始专注'), primary0?.text)
  check('正计时状态文案出现', (await bodyText(page)).includes('正计时'), state0?.text)
  await page.screenshot({ path: `${OUT}/1-countup-ready.png` })

  // —— 冻结时钟，方便把 30 秒门槛测出来 ——
  await page.clock.install({ time: new Date() })

  // 3) 用卡片上的按钮开始正计时（0.4.121 起面板里不再有第二个按钮）
  await page.click('[data-side-pomo-toggle]')
  await page.clock.runFor(1200)
  const run1 = await sideClock(page)
  const running = await page.evaluate(() => {
    const pomoMode = document.querySelector('[data-side-pomo-mode="pomodoro"]')
    return {
      pomoDisabled: !!pomoMode && pomoMode.disabled,
      state: (document.querySelector('[data-side-pomo-state]')?.textContent || '').trim(),
      toggle: (document.querySelector('[data-side-pomo-toggle]')?.textContent || '').replace(/\s+/g, ''),
      hasOldPrimary: !!document.querySelector('[data-side-pomo-primary]'),
    }
  })
  check('正计时开始后走秒（1 秒后 ≥ 1s）', secs(run1) >= 1, run1)
  check('计时中模式按钮禁用', running.pomoDisabled)
  check('状态标签显示正计时中', running.state.includes('正计时'), running.state)
  check('卡片按钮在运行中变为「结束专注」', running.toggle.includes('结束专注'), running.toggle)
  check('运行中面板里仍没有第二个按钮', !running.hasOldPrimary)
  await page.screenshot({ path: `${OUT}/2-countup-running.png` })

  // 快进到 33 秒
  await page.clock.runFor(33000)
  const run33 = await sideClock(page)
  check('快进后正计时走到 33 秒左右', secs(run33) >= 33 && secs(run33) <= 36, run33)

  // 4) 结束正计时：要确认 → 写一条 completed 记录 → 不进休息
  const before = (await readFocusSessions(page)).length
  await page.click('[data-side-pomo-toggle]')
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
  check('没有进入休息（页面无「休息中」）', !afterTxt.includes('休息中'), '')
  const afterState = await pick(page, '[data-side-pomo-state]')
  check('侧栏回到「已暂停」', !!afterState && afterState.text.includes('已暂停'), afterState?.text)
  const primary1 = await pick(page, '[data-side-pomo-toggle]')
  check('卡片按钮回到「开始专注」', !!primary1 && primary1.text.includes('开始专注'), primary1?.text)
  check('结束提示「正计时结束」/计入学习时长', /正计时结束|计入学习/.test(afterTxt), '')

  // 5) 不足 30 秒手动结束：不写记录
  const before2 = (await readFocusSessions(page)).length
  await page.click('[data-side-pomo-toggle]')
  await page.clock.runFor(3000)
  await page.click('[data-side-pomo-toggle]')
  await page.clock.runFor(300)
  await page.click('.overlay .modal .btn.danger')
  await page.clock.runFor(1200)
  await wait(250)
  const after2 = await readFocusSessions(page)
  const txt2 = await bodyText(page)
  check('不足 30 秒不写记录', after2.length === before2, `${before2} -> ${after2.length}`)
  check('不足 30 秒有提示', txt2.includes('不到 30 秒') || txt2.includes('没有记进'), '')

  // 6) 全屏按钮（侧栏）→ 学习页大圆环
  await page.click('[data-side-pomo-full]')
  await page.clock.runFor(900)
  const fullOpen = await page.evaluate(() => {
    const el = document.querySelector('.focus-full')
    return !!el && el.getBoundingClientRect().width > 0
  })
  check('「全屏」打开学习页大圆环', fullOpen)
  const modeFull = await page.evaluate(() => document.querySelectorAll('[data-focus-modes-full] button').length)
  check('全屏里仍有番茄钟/正计时两个按钮', modeFull === 2, `count=${modeFull}`)
  if (fullOpen) {
    await page.keyboard.press('Escape')
    await page.clock.runFor(400)
  }

  // 7) 切回番茄钟模式
  await page.click('[data-side-pomo-mode="pomodoro"]')
  await page.clock.runFor(500)
  const backClock = await sideClock(page)
  const backStop = await pick(page, '[data-side-pomo-stopwatch]')
  const backFocus = await pick(page, '[data-side-pomo-focus]')
  const backPomo = await pick(page, '[data-side-pomo-mode="pomodoro"]')
  check(
    '切回番茄钟后恢复倒计时（25:00 且非秒表）',
    /^\d{2}:\d{2}$/.test(backClock) && (!backStop || !backStop.visible) && backClock === '25:00',
    backClock,
  )
  check('切回番茄钟后重新显示时长输入', !!backFocus && backFocus.visible)
  check('切回番茄钟后番茄钟按钮选中', !!backPomo && backPomo.class.includes('primary'))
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
