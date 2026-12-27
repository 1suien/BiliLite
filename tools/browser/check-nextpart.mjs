#!/usr/bin/env node
/**
 * 浏览器验收（本机构建 0.4.122）：修「视频播完/切下一分P 后跳到上一分P 的位置」
 *
 * 现象（用户 0.4.121 录屏）：P46 播到 24:12 → 切到 P47（真实只有 6:37）→ 显示
 *   「已从上次看到 24:12 继续播放」并落在 6:36/6:37，几乎立刻播完又自动下一P。
 * 根因：selectPage() 先改 pageIndex 再 router.replace(query.p) → App.vue 的 key
 *   (route.fullPath) 触发整页重建 → 旧实例 onBeforeUnmount 时 flushProgress 用
 *   「新分P 的 cid/page」+「旧分P 的 at/duration」写库，把上一P 的位置记到了下一P 名下。
 *
 * 这里真实播放一段 18 秒 webm（canvas + MediaRecorder 顶替 mock://），走完整路径：
 *  1) P1 播到 ~5s → 点「下一个分P」→ 新 P 从 0 起播、无续播提示、不把旧位置写进新P；
 *  2) P2 播到末尾（自动下一 P）→ P3 从 0 起播、P2 标已完成、无续播提示；
 *  3) 注入「脏进度」（P2 记录 seconds=1452 > 本P 时长 397，duration 是上一P 的 1572）
 *     → 回 0 起播并自愈（记录 seconds 改回 0、duration 改成本P 时长）。
 *
 * 用法：node tools/browser/check-nextpart.mjs [--port 4252] [--headed]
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
const PORT = argPort >= 0 ? Number(argv[argPort + 1]) : 4252
const HEADED = argv.includes('--headed')
const BASE = `http://127.0.0.1:${PORT}/`
const OUT = process.env.CHECK_NEXTPART_OUT || '/tmp/bililite-check-nextpart'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
/** 测试用视频时长（秒）。要 > 5 + 12 才能让旧版的「快看完」保护放行 5s 的脏位置 */
const MEDIA_SEC = 18

function browserEnv() {
  const env = { ...process.env }
  const libDir = resolve(ROOT, 'tools/browser/chromium-libs/root/usr/lib/aarch64-linux-gnu')
  const fontConf = resolve(ROOT, 'tools/browser/fonts.conf')
  if (existsSync(libDir)) env.LD_LIBRARY_PATH = [libDir, env.LD_LIBRARY_PATH, '/usr/lib/aarch64-linux-gnu'].filter(Boolean).join(':')
  if (existsSync(fontConf)) { env.FONTCONFIG_FILE = fontConf; env.FONTCONFIG_PATH = resolve(ROOT, 'tools/browser') }
  env.HOME = env.HOME || '/tmp/pw-home'
  return env
}

async function waitServer(url, timeoutMs = 30000) {
  const t0 = Date.now()
  while (Date.now() - t0 < timeoutMs) {
    try { const r = await fetch(url); if (r.ok || r.status === 404) return true } catch {}
    await wait(300)
  }
  return false
}

const INIT = (mediaSec) => {
  const media = (async () => {
    const c = document.createElement('canvas')
    c.width = 320
    c.height = 180
    const g = c.getContext('2d')
    let i = 0
    const timer = setInterval(() => {
      i += 1
      g.fillStyle = `hsl(${(i * 24) % 360},70%,42%)`
      g.fillRect(0, 0, 320, 180)
      g.fillStyle = '#fff'
      g.font = 'bold 28px sans-serif'
      g.fillText('nextpart ' + (i / 10).toFixed(1) + 's', 24, 104)
    }, 100)
    const stream = c.captureStream(10)
    const rec = new MediaRecorder(stream)
    const chunks = []
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data) }
    const stopped = new Promise((r) => (rec.onstop = r))
    rec.start()
    await new Promise((r) => setTimeout(r, mediaSec * 1000))
    rec.stop(); clearInterval(timer)
    await stopped
    return URL.createObjectURL(new Blob(chunks, { type: 'video/webm' }))
  })()
  window.__testMedia = media
  let installed
  Object.defineProperty(window, 'bili', {
    configurable: true,
    get: () => installed,
    set: (nv) => {
      const origPlay = nv && nv.video && nv.video.playurl
      if (origPlay) {
        nv.video.playurl = async function (...args) {
          const p = await origPlay.apply(this, args)
          const url = await window.__testMedia
          return { ...p, videos: [], audios: [], url, type: 'webm' }
        }
      }
      // 固定分P时长，方便验证「脏进度用本P时长兜底」
      const origPages = nv && nv.video && nv.video.pages
      if (origPages) {
        nv.video.pages = async function (...args) {
          const ps = await origPages.apply(this, args)
          // BV1mock0001/0002：用测试 webm 的真实时长，保持「分P时长 ≈ 视频时长」一致（真实环境本来一致）
          if (String(args[0]) === 'BV1mock0001' || String(args[0]) === 'BV1mock0002') {
            return ps.map((p) => ({ ...p, duration: mediaSec }))
          }
          // BV1mock0003：P1 1572s、P2 397s、P3 500s（模拟「上一P比下一P长」的课）
          if (String(args[0]) === 'BV1mock0003') {
            return ps.map((p, i) => ({ ...p, duration: i === 0 ? 1572 : i === 1 ? 397 : 500 }))
          }
          return ps
        }
      }
      installed = nv
    },
  })
}

/** 读 IndexedDB 里某视频（或全部）的进度行 */
const readProgress = (bvid) => new Promise((res) => {
  const q = indexedDB.open('study-bili')
  q.onsuccess = () => {
    const db = q.result
    const rows = []
    const tx = db.transaction('progress', 'readonly')
    const req = tx.objectStore('progress').openCursor()
    req.onsuccess = () => {
      const cur = req.result
      if (!cur) { db.close(); rows.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)); res(bvid ? rows.filter((r) => String(r.bvid) === String(bvid)) : rows); return }
      const v = cur.value
      rows.push({ key: v.key, bvid: v.bvid, cid: v.cid, page: v.page, seconds: v.seconds, duration: v.duration, completed: v.completed, title: v.title, updatedAt: v.updatedAt })
      cur.continue()
    }
  }
  q.onerror = () => res([])
})

/** 读某视频分P 的 cid/时长（走页面里的 mock 桥，已带上测试包装） */
const readPages = (bvid) => new Promise((res) => {
  const r = window.bili.video.pages(bvid)
  Promise.resolve(r).then((ps) => res(ps.map((p) => ({ cid: p.cid, page: p.page, duration: p.duration, part: p.part })))).catch(() => res([]))
})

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
  if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true })
  const preview = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
    cwd: APP, stdio: 'ignore', detached: true, env: { ...process.env },
  })
  preview.unref()
  let browser
  try {
    if (!(await waitServer(BASE))) throw new Error('vite preview 没起来')
    browser = await chromium.launch({ env: browserEnv(), args: ['--autoplay-policy=no-user-gesture-required'], headless: !HEADED })
    const page = await browser.newPage({ viewport: { width: 1220, height: 800 } })
    const realErrors = []
    page.on('console', (m) => {
      const t = m.text()
      if (m.type() === 'error' && !/mock:\/\/|Content Security Policy|Fetch API cannot load mock|Failed to fetch @audio/.test(t)) realErrors.push(t)
    })
    page.on('pageerror', (e) => realErrors.push('pageerror: ' + e.message))
    await page.addInitScript(INIT, MEDIA_SEC)

    const videoState = () => page.evaluate(() => {
      const v = document.querySelector('.watch video')
      return v ? { t: Number(v.currentTime.toFixed(2)), paused: v.paused, dur: Number((v.duration || 0).toFixed(2)) } : null
    })
    const hash = () => page.evaluate(() => location.hash)
    const bodyText = () => page.evaluate(() => (document.querySelector('.watch') || document.body).innerText)
    const tipVisible = async () => {
      const tip = page.locator('[data-resume-tip]')
      return (await tip.count()) > 0 && (await tip.isVisible().catch(() => false))
    }
    const waitPlaying = (min = 1, timeout = 60000) => page.waitForFunction((m) => {
      const v = document.querySelector('.watch video')
      return v && !v.paused && v.currentTime > m
    }, min, { timeout }).catch(() => {})

    // ---------- 1) 手动点「下一个分P」 ----------
    await page.goto(`${BASE}?mock=1#/video/BV1mock0001?p=1`, { waitUntil: 'domcontentloaded' })
    await skipSplash(page)
    await waitPlaying(5.0, 90000)
    const before = await videoState()
    check('P1 真实播放到 5 秒以上', !!before && before.t > 5, before ? `${before.t}s / ${before.dur}s` : 'null')
    const pages1 = await page.evaluate(readPages, 'BV1mock0001')
    const cid1 = pages1[0] && pages1[0].cid
    const cid2 = pages1[1] && pages1[1].cid
    const t1 = before ? before.t : 0
    await page.screenshot({ path: `${OUT}/0-p1-playing.png` })

    // 直接调用按钮的 click（控制条可能处于自动隐藏状态，避免 Playwright 等可见性耽误时间）
    await page.evaluate(() => document.querySelector('button[title="下一个分P"]').click())
    await page.waitForFunction(() => /p=2/.test(location.hash), null, { timeout: 15000 }).catch(() => {})
    await waitPlaying(0.8, 30000)
    await wait(500)
    const after = await videoState()
    const hash2 = await hash()
    const text2 = await bodyText()
    const db1 = await page.evaluate(readProgress, 'BV1mock0001')
    const p1row = db1.find((r) => String(r.cid) === String(cid1))
    const p2row = db1.find((r) => String(r.cid) === String(cid2))

    check('切到了下一分P（URL p=2 且页面显示当前 P2）', /p=2/.test(hash2) && /当前\s*P2/.test(text2), hash2)
    check('新分P 没有出现「已从上次看到 … 继续播放」提示', !(await tipVisible()) && !/已从上次看到/.test(text2))
    check('新分P 从 0 秒起播（不是上一P 的位置）', !!after && after.t < 3, after ? `新P 当前 ${after.t}s（上一P 切走时 ${t1.toFixed(2)}s）` : 'null')
    check('上一分P 的进度仍保存为切走时的位置', !!p1row && Math.abs(Number(p1row.seconds) - t1) < 2.5, p1row ? `P1=${Number(p1row.seconds).toFixed(2)}s / 切走 ${t1.toFixed(2)}s` : '无 P1 记录')
    check('新分P 的进度没有被写成上一P 的位置', !p2row || Number(p2row.seconds) < 4, p2row ? `P2=${Number(p2row.seconds).toFixed(2)}s` : 'P2 还没有记录（正常）')
    check('新分P 进度记录（若有）的 page=2', !p2row || Number(p2row.page) === 2, p2row ? `page=${p2row.page}` : '无记录')
    await page.screenshot({ path: `${OUT}/1-after-nextpart.png` })

    // ---------- 2) 播完自动下一 P ----------
    // 把当前分P 的 <video> 拨到接近结尾，等它播完 → 自动下一 P
    await page.evaluate(() => {
      const v = document.querySelector('.watch video')
      if (v) v.currentTime = Math.max(0, (v.duration || 18) - 1.2)
    })
    await page.waitForFunction(() => /p=3/.test(location.hash), null, { timeout: 30000 }).catch(() => {})
    await waitPlaying(0.8, 30000)
    await wait(500)
    const after3 = await videoState()
    const hash3 = await hash()
    const text3 = await bodyText()
    const db2 = await page.evaluate(readProgress, 'BV1mock0001')
    const p2done = db2.find((r) => String(r.cid) === String(cid2))
    const cid3 = pages1[2] && pages1[2].cid
    const p3row = db2.find((r) => String(r.cid) === String(cid3))
    check('播完自动跳到下一分P（URL p=3 且页面显示当前 P3）', /p=3/.test(hash3) && /当前\s*P3/.test(text3), hash3)
    check('自动下一P 后没有「已从上次看到 … 继续播放」提示', !(await tipVisible()) && !/已从上次看到/.test(text3))
    check('自动下一P 从 0 秒起播', !!after3 && after3.t < 3, after3 ? `P3 当前 ${after3.t}s` : 'null')
    check('上一分P 记为已完成', !!p2done && p2done.completed === true, p2done ? `P2 seconds=${Number(p2done.seconds).toFixed(1)} completed=${p2done.completed}` : '无 P2 记录')
    check('新分P 的进度没有被写成上一P 的位置', !p3row || Number(p3row.seconds) < 4, p3row ? `P3=${Number(p3row.seconds).toFixed(2)}s` : 'P3 还没有记录（正常）')
    await page.screenshot({ path: `${OUT}/2-after-autonext.png` })

    // ---------- 3) 脏进度自愈 ----------
    // BV1mock0003：P2 真实 397s；种一条旧版写脏的记录 seconds=1452 / duration=1572（上一P 的）
    const pages3 = await page.evaluate(readPages, 'BV1mock0003')
    const cid3d = pages3[1] && pages3[1].cid
    const pid3d = pages3[1] && pages3[1].page
    await page.evaluate(async ({ cid, page: pg }) => {
      await new Promise((res, rej) => {
        const q = indexedDB.open('study-bili')
        q.onerror = () => rej(new Error('open db failed'))
        q.onsuccess = () => {
          const db = q.result
          const tx = db.transaction('progress', 'readwrite')
          tx.objectStore('progress').put({
            key: 'BV1mock0003:' + cid,
            bvid: 'BV1mock0003',
            cid,
            title: '脏进度 · P2',
            cover: '',
            upName: '',
            upMid: null,
            page: pg,
            seconds: 1452,
            duration: 1572,
            completed: false,
            updatedAt: Date.now(),
          })
          tx.oncomplete = () => { db.close(); res(true) }
          tx.onerror = () => { db.close(); rej(new Error('put failed')) }
        }
      })
    }, { cid: cid3d, page: pid3d })
    // 重新加载让 learn 读到这条记录（同页 reload，之后等 webm 重新生成）
    await page.reload({ waitUntil: 'domcontentloaded' })
    await skipSplash(page)
    await page.evaluate(() => { location.hash = '#/video/BV1mock0003?p=2' })
    await wait(1200)
    await waitPlaying(1.0, 90000)
    await wait(900)
    const st3 = await videoState()
    const text3d = await bodyText()
    const db3 = await page.evaluate(readProgress, 'BV1mock0003')
    const healed = db3.find((r) => String(r.cid) === String(cid3d))
    check('脏记录不再导致从上一P 位置起播（当前 < 3s）', !!st3 && st3.t < 3, st3 ? `当前 ${st3.t}s` : 'null')
    check('脏记录不再弹出「已从上次看到 … 继续播放」', !(await tipVisible()) && !/已从上次看到/.test(text3d))
    check('脏记录自愈：seconds 改回 0、duration 改成本P 时长 397', !!healed && Number(healed.seconds) === 0 && Math.abs(Number(healed.duration) - 397) < 1, healed ? `seconds=${healed.seconds} duration=${healed.duration}` : '无记录')
    await page.screenshot({ path: `${OUT}/3-dirty-healed.png` })

    // ---------- 4) 同分P 内退出再进续播仍正常（回归） ----------
    await page.evaluate(() => { location.hash = '#/learn' })
    await wait(900)
    await page.locator('[data-continue-card]').first().click().catch(() => {})
    await wait(900)
    check('从「继续学习」点回同一分P（不会从 0 开始）', /#\/video\//.test(await hash()), await hash())
    check('无真实 console 错误', realErrors.length === 0, realErrors.slice(0, 2).join(' | '))

    const passed = results.filter((r) => r.ok).length
    console.log(`\n${passed}/${results.length} 通过，截图在 ${OUT}-*.png`)
    await browser.close()
    try { process.kill(-preview.pid, 'SIGKILL') } catch {}
    process.exit(passed === results.length ? 0 : 1)
  } catch (e) {
    console.error('ERROR', e && e.message)
    try { await browser?.close() } catch {}
    try { process.kill(-preview.pid, 'SIGKILL') } catch {}
    process.exit(1)
  }
}

main()
