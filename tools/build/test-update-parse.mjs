#!/usr/bin/env node
/**
 * 更新清单解析单测（0.4.97）
 *
 * 用 esbuild 把 `app/src/utils/updateParse.ts` 打成临时 ESM 再在 node 里断言，
 * 不依赖浏览器/原生，覆盖 update.json 与 GitHub Releases 两种格式和版本比较。
 *
 * 用法：node tools/build/test-update-parse.mjs
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '../..')
const APP = resolve(ROOT, 'app')
const esbuild = resolve(APP, 'node_modules/.bin/esbuild')
if (!existsSync(esbuild)) {
  console.error('找不到 esbuild：', esbuild)
  process.exit(1)
}

const outDir = mkdtempSync(resolve(tmpdir(), 'update-parse-'))
const outFile = resolve(outDir, 'updateParse.mjs')
execFileSync(esbuild, [resolve(APP, 'src/utils/updateParse.ts'), '--bundle', '--format=esm', '--platform=node', `--outfile=${outFile}`], {
  stdio: 'inherit',
})

const mod = await import(pathToFileURL(outFile).href)
const { normalizeVersion, compareVersions, parseManifestBody, parseGithubRelease, parseUpdateBody, isNewer } = mod

let passed = 0
const failures = []
function eq(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  if (ok) passed++
  else failures.push(`${name}: 期望 ${JSON.stringify(expected)}，实际 ${JSON.stringify(actual)}`)
}
function ok(name, cond, extra = '') {
  if (cond) passed++
  else failures.push(`${name}${extra ? ` — ${extra}` : ''}`)
}

// 1) 版本号归一化 / 比较
eq('normalizeVersion(v0.4.96-restore)', normalizeVersion('v0.4.96-restore'), '0.4.96')
eq('normalizeVersion(0.4.96)', normalizeVersion('0.4.96'), '0.4.96')
ok('0.4.96 > 0.4.95', compareVersions('0.4.96', '0.4.95') > 0)
ok('0.4.9 < 0.4.10', compareVersions('0.4.9', '0.4.10') < 0)
ok('0.4.100 > 0.4.99', compareVersions('v0.4.100-restore', '0.4.99') > 0)
eq('0.4.96 == 0.4.96', compareVersions('v0.4.96-restore', '0.4.96'), 0)

// 2) 本机清单 update.json（含 GitHub 资产地址）
const manifest = {
  versionCode: 101,
  versionName: '0.4.97',
  apk: 'https://github.com/1suien/BiliLite/releases/download/v0.4.97-restore/BiliLite-0.4.97-debug.apk',
  sha256: 'abc123',
  size: 7600000,
  publishedAt: '2026-12-13T10:00:00+08:00',
  notes: ['应用内更新修复'],
}
const pm = parseManifestBody(JSON.stringify(manifest))
ok('清单解析成功', !!pm)
eq('清单 versionCode', pm && pm.versionCode, 101)
eq('清单 versionName', pm && pm.versionName, '0.4.97')
eq('清单 apk', pm && pm.apk, manifest.apk)
eq('清单 sha256', pm && pm.sha256, 'abc123')
eq('清单 notes', pm && pm.notes, ['应用内更新修复'])

// 3) GitHub Releases API 格式
const gh = {
  tag_name: 'v0.4.97-restore',
  name: 'BiliLite 0.4.97（本机构建）',
  body: '### 这一版\n\n- 修复应用内更新\n- 默认更新源改 GitHub\n\n下载与安装说明…\n\n校验 sha256：abc\n',
  published_at: '2026-12-13T02:00:00Z',
  assets: [
    { name: 'BiliLite-latest.apk', browser_download_url: 'https://example.com/latest.apk', size: 1, digest: 'sha256:zzz' },
    { name: 'BiliLite-0.4.97-debug.apk', browser_download_url: 'https://example.com/0.4.97.apk', size: 7600000, digest: 'sha256:abc123' },
  ],
}
const pg = parseGithubRelease(JSON.stringify(gh))
ok('GitHub 解析成功', !!pg)
eq('GitHub versionName', pg && pg.versionName, '0.4.97')
eq('GitHub apk 选带版本号的资产', pg && pg.apk, 'https://example.com/0.4.97.apk')
eq('GitHub sha256 取 digest', pg && pg.sha256, 'abc123')
eq('GitHub size', pg && pg.size, 7600000)
ok('GitHub notes 取列表要点（最多 6 条）', pg && pg.notes.length > 0 && pg.notes.length <= 6, JSON.stringify(pg && pg.notes))
eq('GitHub notes 优先取 - 列表项', pg && pg.notes, ['修复应用内更新', '默认更新源改 GitHub'])
// 0.4.119：没有列表项时才退回普通短句；跳过标题、纯版本行与下载/安装等章节
const ghPlain = {
  ...gh,
  body: '# BiliLite 0.4.98（本机构建）\n\nBiliLite v0.4.98\n\n这一版主要改进了登录时的网络超时处理，并在失败时给出更清楚的提示。\n\n下载：见附件\n',
}
const pgPlain = parseGithubRelease(JSON.stringify(ghPlain))
ok('无列表时退回普通短句', pgPlain && pgPlain.notes.length === 1 && pgPlain.notes[0].includes('网络超时'), JSON.stringify(pgPlain && pgPlain.notes))
const ghManyBullets = {
  ...gh,
  body: '- 一\n- 二\n- 三\n- 四\n- 五\n- 六\n- 七\n- 八\n',
}
const pgMany = parseGithubRelease(JSON.stringify(ghManyBullets))
ok('列表要点最多 6 条', pgMany && pgMany.notes.length === 6, JSON.stringify(pgMany && pgMany.notes))

// 4) 自动识别 + isNewer
ok('parseUpdateBody 识别清单', !!parseUpdateBody(JSON.stringify(manifest)))
ok('parseUpdateBody 识别 GitHub', !!parseUpdateBody(JSON.stringify(gh)))
ok('parseUpdateBody 识别垃圾返回 null', parseUpdateBody('<html>404</html>') === null)
const cur = { versionCode: 100, versionName: '0.4.96' }
ok('GitHub 0.4.97 比 0.4.96 新', isNewer({ versionCode: 0, versionName: '0.4.97' }, cur) === true)
ok('GitHub 0.4.95 比 0.4.96 旧', isNewer({ versionCode: 0, versionName: '0.4.95' }, cur) === false)
ok('GitHub 0.4.96 与当前相同不算新', isNewer({ versionCode: 0, versionName: '0.4.96' }, cur) === false)
ok('清单 versionCode 101 > 100', isNewer({ versionCode: 101, versionName: '0.4.97' }, cur) === true)
ok('清单 versionCode 100 不算新', isNewer({ versionCode: 100, versionName: '0.4.97' }, cur) === false)
ok('远端版本解析不出来时不报新', isNewer({ versionCode: 0, versionName: '' }, cur) === false)

// 5) 边界：asssets 里没有 apk → 返回 null（避免弹出下载不了）
const noApk = { ...gh, assets: [{ name: 'notes.txt', browser_download_url: 'https://example.com/x.txt' }] }
ok('没有 apk 资产时解析为 null', parseGithubRelease(JSON.stringify(noApk)) === null)

console.log(`\n${passed}/${passed + failures.length} 通过`)
if (failures.length) {
  for (const f of failures) console.error('FAIL ', f)
  process.exit(1)
}
console.log('更新清单解析单测全部通过')
