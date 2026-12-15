#!/usr/bin/env node
/**
 * 浏览器验收：笔记页可用（本机构建 0.4.95）
 *
 * 用法：node tools/browser/check-notespage.mjs [--port 4236] [--headed]
 *
 * 背景：0.4.94 的 /notes 指向一份被误写成播放页副本的文件，打开只有「正在加载视频…」。
 * 本脚本覆盖：
 *   - #/notes 能正常渲染三栏（文件夹 / 列表 / 编辑器），不再是播放页
 *   - 新建笔记 → 填写标题/正文 → 保存 → 列表出现、刷新后仍在
 *   - 搜索命中与无结果空态
 *   - 删除进废纸篓 → 废纸篓里能恢复
 *   - 视频笔记 tab 能切换并显示空态
 *   - 无真实 console error / pageerror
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
const PORT = argPort >= 0 ? Number(argv[argPort + 1]) : 4236
const HEADED = argv.includes('--headed')
const BASE = `http://127.0.0.1:${PORT}/`
const OUT = process.env.CHECK_NOTESPAGE_OUT || '/tmp/bililite-check-notespage'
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

/** 跳过开屏（0.4.69 起每次进入有 2 秒开屏） */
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
  results.push({ name, ok, extra })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`)
}

const preview = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
  cwd: APP,
  stdio: 'ignore',
  detached: true,
})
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

  // 1) 打开笔记页：不再是播放页副本
  await page.goto(`${BASE}?mock=1#/notes`, { waitUntil: 'domcontentloaded' })
  await wait(700)
  await skipSplash(page)
  await wait(700)
  let text = await page.evaluate(() => document.body.innerText)
  check('笔记页不再卡在「正在加载视频」', !text.includes('正在加载视频'), text.replace(/\s+/g, ' ').slice(0, 50))
  check('笔记页没有视频播放器', (await page.evaluate(() => document.querySelectorAll('video').length)) === 0)
  const cols = await page.evaluate(() => ({
    side: !!document.querySelector('.nt-side'),
    list: !!document.querySelector('.nt-list'),
    edit: !!document.querySelector('.nt-edit'),
  }))
  check('三栏都在（文件夹 / 列表 / 编辑器）', cols.side && cols.list && cols.edit, JSON.stringify(cols))
  check('首屏空态文案正确', text.includes('这里还没有笔记'), text.includes('这里还没有笔记') ? '' : text.slice(0, 80))
  check('两个 tab 都在', text.includes('全部笔记') && text.includes('视频笔记'))
  await page.screenshot({ path: `${OUT}/1-notes-empty.png` })

  // 2) 新建笔记 → 填写 → 保存
  await page.click('[data-note-new]')
  await wait(350)
  const titleVisible = await page.evaluate(() => !!document.querySelector('[data-note-title]'))
  check('新建后编辑器出现标题输入', titleVisible)
  await page.fill('[data-note-title]', '验收笔记标题')
  await page.fill('[data-note-body]', '第一行内容\n第二行内容')
  await wait(150)
  await page.click('[data-note-save]')
  await wait(500)
  const itemTitles = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.nt-item-title')).map((el) => el.textContent.trim()),
  )
  check('保存后列表出现这篇笔记', itemTitles.includes('验收笔记标题'), itemTitles.join(' | '))
  const savedBtn = await page.evaluate(() => document.querySelector('[data-note-save]')?.textContent?.trim() || '')
  check('保存按钮回到「已保存」', savedBtn === '已保存', savedBtn)
  await page.screenshot({ path: `${OUT}/2-notes-saved.png` })

  // 3) 刷新后仍在
  await page.reload({ waitUntil: 'domcontentloaded' })
  await wait(700)
  await skipSplash(page)
  await wait(700)
  const afterReload = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.nt-item-title')).map((el) => el.textContent.trim()),
  )
  check('刷新后笔记仍在（本机 IndexedDB）', afterReload.includes('验收笔记标题'), afterReload.join(' | '))
  const bodyVal = await page.evaluate(() => document.querySelector('[data-note-body]')?.value || '')
  check('刷新后正文内容正确还原', bodyVal.includes('第一行内容') && bodyVal.includes('第二行内容'), bodyVal.slice(0, 30))

  // 4) 搜索
  await page.fill('[data-note-search]', '验收')
  await wait(300)
  const hit = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.nt-item-title')).map((el) => el.textContent.trim()),
  )
  check('搜索能命中', hit.includes('验收笔记标题'), hit.join(' | '))
  await page.fill('[data-note-search]', 'zzz不存在的关键词')
  await wait(300)
  const empty = await page.evaluate(() => document.body.innerText)
  check('搜索无结果有空态', empty.includes('没有匹配'), empty.includes('没有匹配') ? '' : '')
  await page.fill('[data-note-search]', '')
  await wait(250)

  // 5) 删除进废纸篓 → 恢复
  await page.click('.nt-item')
  await wait(250)
  await page.click('[data-note-trash]')
  await wait(350)
  const dialog = await page.evaluate(() => !!document.querySelector('.overlay .modal'))
  check('删除前弹出确认框', dialog)
  await page.click('.overlay .modal .btn.danger')
  await wait(600)
  const trashN = await page.evaluate(
    () => (document.querySelector('[data-note-view-trash]')?.textContent || '').trim(),
  )
  const gone = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.nt-item-title')).map((el) => el.textContent.trim()),
  )
  check('删除后从全部笔记消失', !gone.includes('验收笔记标题'), gone.join(' | '))
  await page.click('[data-note-view-trash]')
  await wait(350)
  const inTrash = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.nt-item-title')).map((el) => el.textContent.trim()),
  )
  check('废纸篓里能看到（废纸篓计数 ' + trashN + '）', inTrash.includes('验收笔记标题'), inTrash.join(' | '))
  await page.click('.nt-item')
  await wait(300)
  await page.click('[data-note-restore]')
  await wait(500)
  const trashAfter = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.nt-item-title')).map((el) => el.textContent.trim()),
  )
  check('恢复后从废纸篓移出', !trashAfter.includes('验收笔记标题'), trashAfter.join(' | '))
  await page.screenshot({ path: `${OUT}/3-notes-trash-restored.png` })

  // 6) 视频笔记 tab：先空态
  await page.click('[data-note-tab-video]')
  await wait(400)
  const vtext = await page.evaluate(() => document.body.innerText)
  check('视频笔记 tab 能切换并显示空态', vtext.includes('还没有视频笔记'), vtext.replace(/\s+/g, ' ').slice(0, 60))
  await page.screenshot({ path: `${OUT}/4-video-notes.png` })

  // 6b) 直接往 IndexedDB 的 notes 表塞两条视频笔记（P1/P2），刷新后应分组显示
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
  await page.reload({ waitUntil: 'domcontentloaded' })
  await wait(700)
  await skipSplash(page)
  await wait(500)
  await page.click('[data-note-tab-video]')
  await wait(500)
  const vtext2 = await page.evaluate(() => document.body.innerText)
  check('视频笔记按视频分组（出现视频标题）', vtext2.includes('用 100 天学会一门新语言'), vtext2.replace(/\s+/g, ' ').slice(0, 80))
  check('视频笔记按分P分组（出现 P1 / P2）', vtext2.includes('P1') && vtext2.includes('P2'), '')
  // 0.4.101：按分P折叠，默认全部收起 —— 先点开两个分P再看正文
  check('默认收起：正文先不显示', !vtext2.includes('P1 的第一条笔记') && !vtext2.includes('P2 的笔记内容'))
  for (const key of ['BV1mock0001|1', 'BV1mock0001|2']) {
    await page.click(`[data-note-part="${key}"]`)
    await wait(150)
  }
  const vtext3 = await page.evaluate(() => document.body.innerText)
  check('展开后两条视频笔记正文都在', vtext3.includes('P1 的第一条笔记') && vtext3.includes('P2 的笔记内容'))
  const hasJump = await page.evaluate(() => !!document.querySelector('.nt-vtime'))
  check('时间徽标可点击跳转', hasJump)
  await page.screenshot({ path: `${OUT}/5-video-notes-grouped.png` })

  // 7) 三栏无横向溢出
  const overflow = await page.evaluate(() => ({
    docW: document.documentElement.scrollWidth,
    winW: window.innerWidth,
  }))
  check('没有横向溢出', overflow.docW <= overflow.winW + 1, JSON.stringify(overflow))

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
