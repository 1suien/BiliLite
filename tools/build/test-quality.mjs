#!/usr/bin/env node
/**
 * 清晰度阶梯单测（0.4.99）
 *
 * 用 esbuild 把 `app/src/player/quality.ts` 打成临时 ESM 再断言，
 * 覆盖「网络慢自动降档」用到的 nextLowerQuality。
 *
 * 用法：node tools/build/test-quality.mjs
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync } from 'node:fs'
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

const outDir = mkdtempSync(resolve(tmpdir(), 'quality-'))
const outFile = resolve(outDir, 'quality.mjs')
execFileSync(esbuild, [resolve(APP, 'src/player/quality.ts'), '--bundle', '--format=esm', '--platform=node', `--outfile=${outFile}`], { stdio: 'inherit' })

const { nextLowerQuality, qualityName, sortQualities } = await import(pathToFileURL(outFile).href)

let passed = 0
const failures = []
function eq(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  if (ok) passed++
  else failures.push(`${name}: 期望 ${JSON.stringify(expected)}，实际 ${JSON.stringify(actual)}`)
}

eq('1080P 降到 720P（默认阶梯）', nextLowerQuality(80), 64)
eq('720P 降到 480P', nextLowerQuality(64), 32)
eq('480P 降到 360P', nextLowerQuality(32), 16)
eq('360P 降到 240P', nextLowerQuality(16), 6)
eq('最低档 240P 保持', nextLowerQuality(6), 6)
eq('1080P60 降到 1080P+', nextLowerQuality(116), 112)
eq('HDR 125 降到 4K 120', nextLowerQuality(125), 120)
eq('优先用服务端档位（[80,64]）', nextLowerQuality(80, [80, 64]), 64)
eq('服务端没有更低档时保持', nextLowerQuality(80, [80]), 80)
eq('服务端档位乱序也按清晰度排序', nextLowerQuality(80, [32, 64]), 64)
eq('当前档不在服务端列表时取下一个更低', nextLowerQuality(74, [80, 64, 32]), 64)
eq('可用列表只有更高档时保持', nextLowerQuality(80, [112, 120]), 80)
eq('未知档位 999 取最高可用档', nextLowerQuality(999, [80, 64]), 80)
eq('qualityName(80)', qualityName(80), '1080P')
eq('qualityName(64)', qualityName(64), '720P')
eq('qualityName(32)', qualityName(32), '480P')
eq('sortQualities 从高到低', sortQualities([32, 80, 64]), [80, 64, 32])

if (failures.length) {
  console.error(`\n${passed}/${passed + failures.length} 通过，${failures.length} 条失败：`)
  for (const f of failures) console.error(' -', f)
  process.exit(1)
}
console.log(`${passed}/${passed} 通过`)
console.log('清晰度阶梯单测全部通过')
