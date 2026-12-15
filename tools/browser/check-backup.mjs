#!/usr/bin/env node
/**
 * 浏览器验收（本机构建 0.4.105）：全部数据备份 —— 只保留手动备份
 *  - 首次打开 / 重载都不自动拍快照、不写「下载/BiliLite」副本
 *  - 「立即备份」→ 一条手动快照（不写副本）；保留最近 7 份
 *  - 「导出全部数据」→ JSON schema 3（含 noteFolders/noteDocs/quoteFavs + 设置 + 番茄），文件名带版本
 *  - 合并导入 / 覆盖导入｜合并：同一取新、笔记去重、设置不被覆盖；覆盖：空表清空、设置与番茄整体替换
 *  - 导入 / 恢复前不再自动拍快照（快照数不变）
 *  - 从已有「手动」快照恢复；确认框不再说「自动先备份」
 *  - 「下载/BiliLite」副本提示只读（mock 注入 2 条验证显示）
 *
 * 用法：node tools/browser/check-backup.mjs [--port 4211]
 */
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const APP = resolve(ROOT, 'app')
const argv = process.argv.slice(2)
const argPort = argv.indexOf('--port')
const PORT = argPort >= 0 ? Number(argv[argPort + 1]) : 4211
const BASE = `http://127.0.0.1:${PORT}/`
const VER = JSON.parse(readFileSync(resolve(ROOT, 'app/package.json'), 'utf8')).version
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
  notes: [{ bvid: 'BV1mock0001', cid: 181112, at: 5000, text: '验收笔记', part: '正片' }],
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
  version: VER,
  exportedAt: '2026-12-15T01:00:00.000Z',
  data: {
    progress: [
      { key: 'BV1mock9002:181112', bvid: 'BV1mock9002', cid: 181112, title: '测试视频', seconds: 77, duration: 600, updatedAt: 999 },
      { key: 'BV1mock9002:2', bvid: 'BV1mock9002', cid: 2, title: '新进度', seconds: 5, duration: 100, updatedAt: 900 },
    ],
    notes: [
      { bvid: 'BV1mock0001', cid: 181112, at: 5000, text: '验收笔记', part: '正片' },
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
  version: VER,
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
    const ctx = await browser.newContext({ viewport: { width: 1180, height: 900 }, locale: 'zh-CN', acceptDownloads: true })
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
    const snapLatest = () =>
      page.evaluate(() => {
        try {
          const list = JSON.parse(localStorage.getItem('study-bili-snapshots') || '[]') || []
          return list[0] ? list[0].text : ''
        } catch {
          return ''
        }
      })
    const themeOf = () => page.evaluate(() => document.documentElement.dataset.theme)
    const pomoFocusMin = () =>
      page.evaluate(() => {
        try {
          return JSON.parse(localStorage.getItem('study-bili-pomodoro') || '{}').focusMin
        } catch {
          return null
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
    const waitToastErr = async (timeout = 2500) => {
      const t0 = Date.now()
      while (Date.now() - t0 < timeout) {
        try {
          const t = await page.locator('.toast.err').last().innerText({ timeout: 400 })
          if (t) return t
        } catch {}
        await wait(120)
      }
      return ''
    }

    /* ---------- 0. 首次启动：不再自动备份 ---------- */
    await openSettings()
    check('首次打开不自动拍快照（空态可见）', (await snapCount()) === 0 && (await page.locator('[data-snap-empty]').isVisible()), `snaps=${await snapCount()}`)
    const hint0 = await page.locator('[data-snap-hint]').innerText()
    check('提示写明不会自动备份', /不会自动备份/.test(hint0), hint0.trim())
    check('首次打开不写「下载/BiliLite」副本', (await publicCount()) === 0, `public=${await publicCount()}`)
    const pubHint0 = await page.locator('[data-public-copies]').innerText()
    check('副本提示为空态且说明导出时写', /还没有备份副本/.test(pubHint0) && /导出全部数据/.test(pubHint0), pubHint0.trim())

    /* ---------- 1. 造数据（含三张新表） + 设 mock 备份目录 → 重载：仍不自动拍 ---------- */
    for (const [table, rows] of Object.entries(SEED)) await idbPut(table, rows)
    await page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem('bililite.mock.settings') || '{}')
      s.backupPath = 'documents'
      localStorage.setItem('bililite.mock.settings', JSON.stringify(s))
    })
    await reload()
    check('重载也不自动拍快照、不写副本', (await snapCount()) === 0 && (await publicCount()) === 0, `snaps=${await snapCount()} public=${await publicCount()}`)

    /* ---------- 2. 立即备份（手动） ---------- */
    await page.locator('[data-backup-now]').click()
    await wait(500)
    const t1 = await waitToastOk()
    check('立即备份提示条数与大小', /已备份 \d+ 条数据/.test(t1), t1)
    const afterManual = await snapTexts()
    check('多出一条「手动」快照', afterManual.length === 1 && /手动/.test(afterManual[0]), afterManual.join(' | '))
    check('手动备份不写「下载/BiliLite」副本', (await publicCount()) === 0, `public=${await publicCount()}`)
    const manPayload = JSON.parse((await snapLatest()) || '{}')
    check(`快照 payload 是 schema 3 且带版本 ${VER}`, manPayload.schema === 3 && manPayload.version === VER, `schema=${manPayload.schema} v=${manPayload.version}`)
    check('快照含设置与番茄', !!manPayload.prefs?.settings?.theme && !!manPayload.prefs?.pomodoro?.focusMin, `${manPayload.prefs?.settings?.theme} / ${manPayload.prefs?.pomodoro?.focusMin}`)
    check(
      '快照含三张新表（文件夹 / 独立笔记 / 名句收藏）',
      manPayload.data.noteFolders.length === 1 && manPayload.data.noteDocs.length === 1 && manPayload.data.quoteFavs.length === 1,
      `folders=${manPayload.data.noteFolders.length} docs=${manPayload.data.noteDocs.length} favs=${manPayload.data.quoteFavs.length}`,
    )

    /* ---------- 3. 导出全部数据（下载捕获，检查 JSON 内容与文件名） ---------- */
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 8000 }),
      page.locator('button', { hasText: '导出全部数据' }).click(),
    ])
    const dlPath = await download.path()
    const exp = JSON.parse(readFileSync(dlPath, 'utf8'))
    const dlName = download.suggestedFilename()
    check(`导出文件名带版本 ${VER}`, new RegExp(`bililite-backup-v${VER.replace(/\./g, '\\.')}-\\d{4}-\\d{2}-\\d{2}-\\d{2}-\\d{2}-\\d{2}\\.json`).test(dlName), dlName)
    check('导出 JSON 是 schema 3 = 全量表 + 设置 + 番茄', exp.schema === 3 && exp.version === VER && !!exp.prefs?.settings && !!exp.prefs?.pomodoro, `schema=${exp.schema} v=${exp.version}`)
    check(
      '导出包含笔记文件夹 / 独立笔记 / 名句收藏三张新表',
      exp.data.noteFolders.length === 1 && exp.data.noteDocs.length === 1 && exp.data.quoteFavs.length === 1,
      `folders=${exp.data.noteFolders.length} docs=${exp.data.noteDocs.length} favs=${exp.data.quoteFavs.length}`,
    )
    check(
      '导出包含其它表（进度/笔记/清单/习惯/打卡/专注）',
      exp.data.progress.some((r) => r.key === 'BV1mock9002:181112') &&
        exp.data.notes.length === 1 &&
        exp.data.shelf.some((r) => r.bvid === 'BV1mock9003') &&
        exp.data.habits.some((h) => h.id === 101) &&
        exp.data.focus.length >= 1 &&
        exp.data.habitLogs.some((h) => h.key === '101:2026-12-14'),
      `tables=${Object.keys(exp.data).filter((k) => exp.data[k].length).length}`,
    )
    check('导出（mock 非安卓）不写下载目录副本', (await publicCount()) === 0, `public=${await publicCount()}`)
    const tExp = await waitToastOk(2000)
    check('导出按钮给出写入路径', /已写入：documents\/bililite-backup-v/.test(tExp), tExp)

    /* ---------- 4. 合并导入 ---------- */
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
    check('合并：设置不被覆盖（主题仍深色）', (await themeOf()) === 'dark')
    check('合并：番茄设置保留本机（非 50）', (await pomoFocusMin()) !== 50)
    check('合并导入前不自动拍快照（快照数不变）', (await snapCount()) === 1, `snaps=${await snapCount()}`)
    check('合并导入也不写副本', (await publicCount()) === 0, `public=${await publicCount()}`)

    /* ---------- 5. 覆盖导入 ---------- */
    await page.locator('input[type="file"][accept*="json"]').setInputFiles({ name: 'replace.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(replacePayload)) })
    await page.locator('[data-import-modal]').waitFor({ timeout: 8000 })
    await page.locator('[data-import-mode="replace"]').click()
    const goText = await page.locator('[data-import-go]').innerText()
    check('覆盖模式按钮文案变化', /覆盖导入/.test(goText), goText.trim())
    const modalReplaceText = await page.locator('[data-import-modal]').innerText()
    check('覆盖模式说明不再称会自动备份', /不会自动备份/.test(modalReplaceText) && !/覆盖前会自动/.test(modalReplaceText), modalReplaceText.replace(/\n/g, ' | ').slice(0, 150))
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
    check('覆盖：设置换成备份里的（主题变浅色）', (await themeOf()) === 'light')
    check('覆盖：番茄设置换成备份里的（45 分钟）', (await pomoFocusMin()) === 45)
    check('覆盖导入前不自动拍快照（快照数不变）', (await snapCount()) === 1, `snaps=${await snapCount()}`)

    /* ---------- 6. 从已有「手动」快照恢复 ---------- */
    const manualItem = page.locator('[data-snapshot-item]', { hasText: '手动' }).first()
    await manualItem.locator('[data-snapshot-restore]').click()
    await page.locator('.overlay .modal .btn.danger').waitFor({ timeout: 6000 })
    const confirmText = await page.locator('.overlay .modal').innerText()
    check('恢复确认框说明会整体替换、且不会自动备份', /整体替换/.test(confirmText) && /不会自动备份/.test(confirmText) && !/自动先备份/.test(confirmText), confirmText.replace(/\n/g, ' | ').slice(0, 90))
    await page.locator('.overlay .modal .btn.danger').click()
    await wait(650)
    const t5 = await waitToastOk(1500)
    check('恢复成功提示', /已恢复到/.test(t5), t5)
    await wait(1300)
    await skipSplash(page)
    await wait(900)
    check('恢复：数据回来（笔记 1 / 标记 1 / 文件夹 1 / 独立笔记 1 / 名句收藏 1）', (await idbAll('notes')).length === 1 && (await idbAll('marks')).length === 1 && (await idbAll('noteFolders')).length === 1 && (await idbAll('noteDocs')).length === 1 && (await idbAll('quoteFavs')).length === 1, `notes=${(await idbAll('notes')).length} marks=${(await idbAll('marks')).length}`)
    check('恢复：主题回到深色', (await themeOf()) === 'dark')
    check('恢复：番茄回 25 分钟', (await pomoFocusMin()) === 25)
    check('恢复前不自动拍快照（快照数不变）', (await snapCount()) === 1, `snaps=${await snapCount()}`)

    /* ---------- 7. 多拍几份：快照只保留最近 7 份 ---------- */
    for (let i = 0; i < 8; i++) {
      await wait(1150)
      await page.locator('[data-backup-now]').click()
      await wait(500)
    }
    await wait(400)
    const finalSnaps = await snapTexts()
    check('快照最多保留 7 份（超出删最旧）', finalSnaps.length === 7, `count=${finalSnaps.length}`)
    check('最新的在最前（手动）', /手动/.test(finalSnaps[0] || ''), finalSnaps[0] || '')
    check('快照全都是「手动」（没有自动拍的）', !finalSnaps.some((t) => /每日自动|导入前|恢复前/.test(t)), finalSnaps.map((t) => t.slice(0, 12)).join(' | '))

    /* ---------- 8. 「下载/BiliLite」副本提示（mock 注入 2 条验证显示与计数） ---------- */
    await page.evaluate(() => {
      const mk = (n) => ({ name: `bililite-backup-v${'0.4.106'}-2026-12-15-03-0${n}-00.json`, size: 1000 + n, at: 1797000000000 + n * 1000, text: '{}' })
      localStorage.setItem('study-bili-public-backups', JSON.stringify([mk(1), mk(2)]))
    })
    await page.reload({ waitUntil: 'domcontentloaded' })
    await skipSplash(page)
    await wait(1500)
    const pubHint2 = await page.locator('[data-public-copies]').innerText()
    check('副本提示显示「已有 2 份备份副本」', /已有 2 份备份副本/.test(pubHint2), pubHint2.trim())

    /* ---------- 9. 导出失败 / 超时兜底（本机构建 0.4.106） ---------- */
    const waitToastErrMatch = async (re, timeout = 12000) => {
      const t0 = Date.now()
      while (Date.now() - t0 < timeout) {
        try {
          const t = await page.locator('.toast.err').last().innerText({ timeout: 400 })
          if (re.test(t)) return t
        } catch {}
        await wait(150)
      }
      return ''
    }
    await page.evaluate(() => {
      window.__origBackupWrite = window.bili.backup.write
      window.bili.backup.write = () => Promise.reject(new Error('模拟写入失败'))
    })
    const expBtn = page.locator('button', { hasText: '导出全部数据' })
    await expBtn.click()
    const err1 = await waitToastErrMatch(/导出失败（写入备份文件）/, 6000)
    check('导出失败时红色提示带阶段与原因', /导出失败（写入备份文件）/.test(err1) && /模拟写入失败/.test(err1), err1.trim())
    await wait(500)
    check('导出失败后按钮恢复可点（不再转圈）', (await expBtn.isEnabled()) === true && (await expBtn.innerText()).includes('导出全部数据'))

    // 挂起路径：永不 resolve → 约 9 秒后超时报错，按钮恢复
    await page.evaluate(() => {
      window.bili.backup.write = () => new Promise(() => {})
    })
    await expBtn.click()
    await wait(600)
    check('导出进行中按钮禁用（转圈）', (await expBtn.isEnabled()) === false)
    const err2 = await waitToastErrMatch(/导出失败（写入备份文件）.*超时/, 12000)
    check('导出挂起时按超时报错（含阶段与「超时」）', /导出失败（写入备份文件）/.test(err2) && /超时/.test(err2), err2.trim())
    await wait(500)
    check('超时后按钮恢复可点', (await expBtn.isEnabled()) === true)
    await page.evaluate(() => {
      window.bili.backup.write = window.__origBackupWrite
    })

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
