#!/usr/bin/env node
/**
 * 浏览器验收（本机构建 0.4.104）：全部数据备份
 *  - 每日自动快照 + 「下载/BiliLite」可见副本（mock 侧落 localStorage）
 *  - 立即备份、快照列表、从快照恢复（先自动拍「恢复前」）
 *  - 导出 JSON（schema 3，含 noteFolders/noteDocs/quoteFavs + 设置 + 番茄）
 *  - 合并导入 / 覆盖导入（含设置与番茄）、导入前自动快照
 *  - 快照保留 7 份 / 可见副本 ≤ 14 份
 *
 * 用法：node tools/browser/check-backup.mjs [--port 4211]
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
const PORT = argPort >= 0 ? Number(argv[argPort + 1]) : 4211
const BASE = `http://127.0.0.1:${PORT}/`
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

/* 造的数据（mock 桥自带一份演示数据，这里用不冲突的 key / id） */
const SEED = {
  noteFolders: [{ id: 1, name: '验收文件夹', createdAt: 1000 }],
  noteDocs: [{ id: 1, folderId: 1, title: '验收笔记', content: '内容 A', createdAt: 2000, updatedAt: 3000 }],
  quoteFavs: [{ quoteId: 'q-abc', at: 4000 }],
  notes: [{ bvid: 'BV1mock0001', cid: 181112, at: 5000, text: '导出笔记', part: '正片' }],
  marks: [{ bvid: 'BV1mock0001', cid: 181112, sec: 12 }],
  progress: [
    { key: 'BV1mock9002:181112', bvid: 'BV1mock9002', cid: 181112, title: '测试视频', cover: '', upName: 'UP', seconds: 30, duration: 600, completed: false, updatedAt: 100 },
  ],
  shelf: [{ bvid: 'BV1mock9003', title: '验收收藏', at: 200 }],
  habits: [{ id: 101, name: '验收习惯', targetDays: 30, remindAt: '07:00', remindOn: false, note: '', archived: 0, createdAt: 1 }],
  habitLogs: [{ key: '101:2026-12-14', habitId: 101, date: '2026-12-14', at: 5, note: '' }],
}

const mergePayload = {
  app: 'study-bili',
  schema: 3,
  version: '0.4.104',
  exportedAt: '2026-12-15T01:00:00.000Z',
  data: {
    progress: [
      { key: 'BV1mock9002:181112', bvid: 'BV1mock9002', cid: 181112, title: '测试视频', seconds: 77, duration: 600, updatedAt: 999 },
      { key: 'BV1mock9002:2', bvid: 'BV1mock9002', cid: 2, title: '新进度', seconds: 5, duration: 100, updatedAt: 900 },
    ],
    notes: [
      { bvid: 'BV1mock0001', cid: 181112, at: 5000, text: '导出笔记', part: '正片' },
      { bvid: 'BV1mock0001', cid: 181112, at: 6000, text: '合并新增的笔记', part: '正片' },
    ],
    shelf: [
      { bvid: 'BV1mock9003', title: '验收收藏（备份里更新）', at: 300 },
      { bvid: 'BV1mock9004', title: '备份新增收藏', at: 310 },
    ],
    daily: [
      { date: '2026-12-14', seconds: 9999, videos: 90 },
      { date: '2026-12-20', seconds: 60, videos: 1 },
    ],
    noteFolders: [{ id: 9, name: '导入文件夹', createdAt: 8000 }],
    noteDocs: [{ id: 9, folderId: 9, title: '导入独立笔记', content: '导入内容', createdAt: 8000, updatedAt: 9000 }],
    quoteFavs: [
      { quoteId: 'q-abc', at: 4000 },
      { quoteId: 'q-new', at: 9000 },
    ],
    marks: [],
  },
  prefs: { settings: { theme: 'light', accent: 'blue' }, pomodoro: { focusMin: 50, breakMin: 15 } },
  meta: { counts: {}, bytes: 0 },
}

const replacePayload = {
  app: 'study-bili',
  schema: 3,
  version: '0.4.104',
  exportedAt: '2026-12-15T02:00:00.000Z',
  data: {
    // 放一条 progress：mock 的 dev/seed.ts 在 progress 为空时会重新种演示数据；
    // 覆盖后 progress 非空 → 不会再种（这样才能验证其它表确实被清空）
    progress: [{ key: 'BV1mock9009:1', bvid: 'BV1mock9009', cid: 1, title: '覆盖里的进度', seconds: 11, duration: 100, updatedAt: 1 }],
    notes: [{ bvid: 'BV1mock0009', cid: 1, at: 1, text: '只剩这一条笔记', part: '正片' }],
    shelf: [{ bvid: 'BV1mock0009', title: '只剩这一条收藏', at: 9 }],
    noteFolders: [],
    noteDocs: [],
    quoteFavs: [],
    marks: [],
  },
  prefs: { settings: { theme: 'light', accent: 'cyan' }, pomodoro: { focusMin: 45, breakMin: 10 } },
  meta: { counts: {}, bytes: 0 },
}

async function main() {
  const preview = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
    cwd: APP,
    stdio: 'ignore',
    detached: true,
  })
  const browser = await chromium.launch({ headless: true, env: browserEnv() })
  try {
    if (!(await waitServer(BASE))) throw new Error(`vite preview 未在 ${PORT} 端口启动`)
    const ctx = await browser.newContext({ viewport: { width: 1180, height: 900 }, locale: 'zh-CN' })
    const page = await ctx.newPage()
    const errors = []
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    page.on('pageerror', (e) => errors.push(String(e && e.message)))

    const openSettings = async () => {
      await page.goto(`${BASE}?mock=1#/settings`, { waitUntil: 'domcontentloaded' })
      await skipSplash(page)
      await wait(1500)
    }
    const reload = async () => {
      await page.reload({ waitUntil: 'domcontentloaded' })
      await skipSplash(page)
      await wait(1500)
    }
    const idbAll = (table) =>
      page.evaluate(
        (t) =>
          new Promise((res) => {
            const req = indexedDB.open('study-bili')
            req.onsuccess = () => {
              const db = req.result
              if (!db.objectStoreNames.contains(t)) {
                db.close()
                res(null)
                return
              }
              const tx = db.transaction(t, 'readonly')
              const r = tx.objectStore(t).getAll()
              r.onsuccess = () => {
                db.close()
                res(r.result)
              }
              r.onerror = () => {
                db.close()
                res(null)
              }
            }
            req.onerror = () => res(null)
          }),
        table,
      )
    const idbPut = (table, rows) =>
      page.evaluate(
        ({ t, rows }) =>
          new Promise((res, rej) => {
            const req = indexedDB.open('study-bili')
            req.onsuccess = () => {
              const db = req.result
              const tx = db.transaction(t, 'readwrite')
              const os = tx.objectStore(t)
              for (const r of rows) os.put(r)
              tx.oncomplete = () => {
                db.close()
                res(true)
              }
              tx.onerror = () => {
                db.close()
                rej(tx.error)
              }
            }
            req.onerror = () => rej(req.error)
          }),
        { t: table, rows },
      )
    const snapCount = () => page.locator('[data-snapshot-item]').count()
    const snapTexts = async () => (await page.locator('[data-snapshot-item]').allInnerTexts()).map((t) => t.replace(/\n/g, ' '))
    const publicList = () =>
      page.evaluate(() => {
        try {
          return JSON.parse(localStorage.getItem('study-bili-public-backups') || '[]') || []
        } catch {
          return []
        }
      })
    const publicCount = async () => (await publicList()).length
    const publicLatest = async () => (await publicList())[0]?.text || ''
    const snapLatest = () =>
      page.evaluate(() => {
        try {
          const list = JSON.parse(localStorage.getItem('study-bili-snapshots') || '[]') || []
          return list[0] ? list[0].text : ''
        } catch {
          return ''
        }
      })
    const waitToastOk = async (timeout = 3000) => {
      const t0 = Date.now()
      while (Date.now() - t0 < timeout) {
        try {
          const t = await page.locator('.toast.ok').last().innerText({ timeout: 400 })
          if (t) return t
        } catch {}
        await wait(120)
      }
      return ''
    }

    /* ---------- 0. 首次启动：mock 演示数据 → 自动拍一份每日快照 + 可见副本 ---------- */
    await openSettings()
    const autoTexts = await snapTexts()
    check('首次启动自动拍「每日自动」快照', autoTexts.length === 1 && /每日自动/.test(autoTexts[0]), autoTexts.join(' | '))
    check('自动快照含条数/大小', /\d+ 条 · \d+(\.\d+)? (B|KB|MB)/.test(autoTexts[0] || ''), autoTexts[0] || '')
    check('自动快照同时写「下载/BiliLite」可见副本', (await publicCount()) === 1, `public=${await publicCount()}`)
    const pubHint = await page.locator('[data-public-copies]').innerText()
    check('设置页显示可见副本数量', /已有 1 份备份副本/.test(pubHint), pubHint.trim())
    const autoPayload = JSON.parse((await snapLatest()) || '{}')
    check('快照 payload 是 schema 3 且带版本 0.4.104', autoPayload.schema === 3 && autoPayload.version === '0.4.104', `schema=${autoPayload.schema} v=${autoPayload.version}`)
    check('快照含设置与番茄', !!autoPayload.prefs?.settings?.theme && !!autoPayload.prefs?.pomodoro?.focusMin, `${autoPayload.prefs?.settings?.theme} / ${autoPayload.prefs?.pomodoro?.focusMin}`)

    /* ---------- 1. 造数据（含三张新表） + 设 mock 备份目录 → 重载 ---------- */
    for (const [table, rows] of Object.entries(SEED)) await idbPut(table, rows)
    await page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem('bililite.mock.settings') || '{}')
      s.backupPath = 'documents'
      localStorage.setItem('bililite.mock.settings', JSON.stringify(s))
    })
    await reload()
    check('同一天重载不重复自动备份', (await snapCount()) === 1 && (await publicCount()) === 1, `snaps=${await snapCount()} public=${await publicCount()}`)

    /* ---------- 2. 立即备份 ---------- */
    await page.locator('[data-backup-now]').click()
    await wait(500)
    const t1 = await waitToastOk()
    check('立即备份提示条数与大小', /已备份 \d+ 条数据/.test(t1), t1)
    const afterManual = await snapTexts()
    check('多出一条手动快照（最新）', afterManual.length === 2 && /手动/.test(afterManual[0]), afterManual.join(' | '))
    check('手动备份也写可见副本', (await publicCount()) === 2, `public=${await publicCount()}`)

    /* ---------- 3. 导出内容检查（用最新一份可见副本的 payload） ---------- */
    const exportText = await publicLatest()
    let exp = null
    try {
      exp = JSON.parse(exportText)
    } catch {}
    check(
      '导出包含笔记文件夹 / 独立笔记 / 名句收藏三张新表',
      !!exp && exp.data.noteFolders.length === 1 && exp.data.noteDocs.length === 1 && exp.data.quoteFavs.length === 1,
      exp ? `folders=${exp.data.noteFolders.length} docs=${exp.data.noteDocs.length} favs=${exp.data.quoteFavs.length}` : '',
    )
    check(
      '导出包含其它表（进度/笔记/清单/习惯/专注/打卡）与设置、番茄',
      !!exp &&
        exp.data.progress.some((r) => r.key === 'BV1mock9002:181112') &&
        exp.data.notes.length === 1 &&
        exp.data.shelf.some((r) => r.bvid === 'BV1mock9003') &&
        exp.data.habits.some((h) => h.id === 101) &&
        exp.data.focus.length >= 1 &&
        exp.data.habitLogs.some((h) => h.key === '101:2026-12-14') &&
        !!exp.prefs.settings &&
        !!exp.prefs.pomodoro,
      exp ? `tables=${Object.keys(exp.data).filter((k) => exp.data[k].length).length}` : '',
    )

    /* ---------- 4. 导出按钮：文件名带版本 ---------- */
    await page.locator('button', { hasText: '导出全部数据' }).click()
    await wait(500)
    const t2 = await waitToastOk()
    check('导出按钮给出文件名（带版本）', /bililite-backup-v0\.4\.104-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}\.json/.test(t2), t2)
    check('导出到本机目录不新增可见副本', (await publicCount()) === 2, `public=${await publicCount()}`)

    /* ---------- 5. 合并导入 ---------- */
    const fileInput = page.locator('input[type="file"][accept*="json"]')
    await fileInput.setInputFiles({ name: 'merge.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(mergePayload)) })
    await page.locator('[data-import-modal]').waitFor({ timeout: 8000 })
    const modalText = await page.locator('[data-import-modal]').innerText()
    check('导入弹层预览每类条数', /观看进度 2 条/.test(modalText) && /笔记 2 条/.test(modalText) && /独立笔记 1 条/.test(modalText), modalText.replace(/\n/g, ' | ').slice(0, 120))
    check('导入弹层注明本地视频文件本体不备份', /视频文件本体不在备份里/.test(modalText))
    check('导入弹层默认选中合并', (await page.locator('[data-import-mode="merge"]').getAttribute('class'))?.includes('on') === true)
    await page.locator('[data-import-go]').click()
    await wait(650)
    const t3 = await waitToastOk(1500)
    check('合并导入成功提示', /已合并/.test(t3), t3)
    await wait(1300)
    await skipSplash(page)
    await wait(900)
    const progAfterMerge = await idbAll('progress')
    const p1 = progAfterMerge.find((r) => r.key === 'BV1mock9002:181112')
    const p2 = progAfterMerge.find((r) => r.key === 'BV1mock9002:2')
    check('合并：同一进度取 updatedAt 更新者', p1 && p1.seconds === 77, `seconds=${p1 && p1.seconds}`)
    check('合并：新进度被加入', !!p2)
    check('合并：笔记按分P去重 + 新增', (await idbAll('notes')).length === 2, `notes=${(await idbAll('notes')).length}`)
    check('合并：daily 取较大值', (await idbAll('daily')).find((d) => d.date === '2026-12-14').seconds === 9999)
    check('合并：新表数据入库', (await idbAll('noteFolders')).length === 2 && (await idbAll('noteDocs')).length === 2 && (await idbAll('quoteFavs')).length === 2, `folders=${(await idbAll('noteFolders')).length} docs=${(await idbAll('noteDocs')).length} favs=${(await idbAll('quoteFavs')).length}`)
    check('合并：设置不被覆盖（主题仍深色）', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark')
    check('合并：番茄设置保留本机（非 50）', (await page.evaluate(() => { try { return JSON.parse(localStorage.getItem('study-bili-pomodoro') || '{}').focusMin } catch { return null } })) !== 50)
    const afterMerge = await snapTexts()
    check('导入前自动拍了快照', afterMerge.length === 3 && /导入前/.test(afterMerge[0]), afterMerge.join(' | '))
    check('导入前快照不写可见副本（副本数不变）', (await publicCount()) === 2, `public=${await publicCount()}`)

    /* ---------- 6. 覆盖导入 ---------- */
    await page.locator('input[type="file"][accept*="json"]').setInputFiles({ name: 'replace.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(replacePayload)) })
    await page.locator('[data-import-modal]').waitFor({ timeout: 8000 })
    await page.locator('[data-import-mode="replace"]').click()
    const goText = await page.locator('[data-import-go]').innerText()
    check('覆盖模式按钮文案变化', /覆盖导入/.test(goText), goText.trim())
    await page.locator('[data-import-go]').click()
    await wait(650)
    const t4 = await waitToastOk(1500)
    check('覆盖导入成功提示含设置', /已按备份覆盖/.test(t4) && /设置/.test(t4), t4)
    await wait(1300)
    await skipSplash(page)
    await wait(900)
    const notesAfterReplace = await idbAll('notes')
    check('覆盖：notes 只剩备份里的 1 条', notesAfterReplace.length === 1 && notesAfterReplace[0].text === '只剩这一条笔记', `notes=${notesAfterReplace.length}`)
    const progAfterReplace = await idbAll('progress')
    check(
      '覆盖：进度只剩备份里的那一条（新 key 覆盖旧进度）',
      progAfterReplace.length === 1 && progAfterReplace[0].key === 'BV1mock9009:1' && progAfterReplace[0].seconds === 11,
      `progress=${progAfterReplace.length}`,
    )
    check(
      '覆盖：备份里为空的表被清空（标记/习惯/打卡/文件夹/独立笔记/名句收藏/每日/专注）',
      (await idbAll('marks')).length === 0 &&
        (await idbAll('habits')).length === 0 &&
        (await idbAll('habitLogs')).length === 0 &&
        (await idbAll('noteFolders')).length === 0 &&
        (await idbAll('noteDocs')).length === 0 &&
        (await idbAll('quoteFavs')).length === 0 &&
        (await idbAll('daily')).length === 0 &&
        (await idbAll('focus')).length === 0,
      `marks=${(await idbAll('marks')).length} habits=${(await idbAll('habits')).length} focus=${(await idbAll('focus')).length} daily=${(await idbAll('daily')).length}`,
    )
    check('覆盖：设置换成备份里的（主题变浅色）', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'light')
    check('覆盖：番茄设置换成备份里的（45 分钟）', (await page.evaluate(() => { try { return JSON.parse(localStorage.getItem('study-bili-pomodoro') || '{}').focusMin } catch { return null } })) === 45)
    const afterReplace = await snapTexts()
    check('覆盖前也自动拍了快照', afterReplace.length === 4 && /导入前/.test(afterReplace[0]), afterReplace.join(' | '))

    /* ---------- 7. 从快照恢复（用「手动」快照：含种子数据、深色主题、25 分钟） ---------- */
    const autoItem = page.locator('[data-snapshot-item]', { hasText: '手动' }).first()
    await autoItem.locator('[data-snapshot-restore]').click()
    await page.locator('.overlay .modal .btn.danger').waitFor({ timeout: 6000 })
    const confirmText = await page.locator('.overlay .modal').innerText()
    check('恢复确认框说明会整体替换 + 自动先备份', /整体替换/.test(confirmText) && /自动先备份/.test(confirmText), confirmText.replace(/\n/g, ' | ').slice(0, 90))
    await page.locator('.overlay .modal .btn.danger').click()
    await wait(650)
    const t5 = await waitToastOk(1500)
    check('恢复成功提示', /已恢复到/.test(t5), t5)
    await wait(1300)
    await skipSplash(page)
    await wait(900)
    check('恢复：种子数据回来（笔记 1 / 标记 1 / 文件夹 1 / 独立笔记 1 / 名句收藏 1）', (await idbAll('notes')).length === 1 && (await idbAll('marks')).length === 1 && (await idbAll('noteFolders')).length === 1 && (await idbAll('noteDocs')).length === 1 && (await idbAll('quoteFavs')).length === 1, `notes=${(await idbAll('notes')).length} marks=${(await idbAll('marks')).length}`)
    check('恢复：主题回到深色', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark')
    check('恢复：番茄回 25 分钟', (await page.evaluate(() => { try { return JSON.parse(localStorage.getItem('study-bili-pomodoro') || '{}').focusMin } catch { return null } })) === 25)
    const afterRestore = await snapTexts()
    check('恢复前自动拍了快照', afterRestore.length === 5 && /恢复前/.test(afterRestore[0]), afterRestore.join(' | '))

    /* ---------- 8. 快照只留最近 7 份 / 可见副本 ≤ 14 份 ---------- */
    for (let i = 0; i < 6; i++) {
      await wait(1150)
      await page.locator('[data-backup-now]').click()
      await wait(600)
    }
    await wait(500)
    const finalSnaps = await snapTexts()
    check('快照最多保留 7 份（超出删最旧）', finalSnaps.length === 7, `count=${finalSnaps.length}`)
    check('最新的在最前（手动）', /手动/.test(finalSnaps[0] || ''), finalSnaps[0] || '')
    check('最旧的快照已被裁掉（无「每日自动」）', !finalSnaps.some((t) => /每日自动/.test(t)), finalSnaps.map((t) => t.slice(0, 12)).join(' | '))
    check('可见副本不超过 14 份且持续累积', (await publicCount()) <= 14 && (await publicCount()) >= 8, `public=${await publicCount()}`)

    const realErrors = errors.filter((e) => !/mock:\/\/|Content Security Policy|Fetch API cannot load mock/.test(e))
    check('无真实 console error / pageerror', realErrors.length === 0, realErrors.slice(0, 3).join(' | '))
  } finally {
    await browser.close().catch(() => {})
    try {
      process.kill(-preview.pid, 'SIGKILL')
    } catch {
      preview.kill('SIGKILL')
    }
  }
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} 通过`)
  if (failed.length) process.exitCode = 1
}

main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
