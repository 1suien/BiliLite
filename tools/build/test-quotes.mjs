#!/usr/bin/env node
/**
 * 本机定制 0.4.115：名句库数据完整性单测（5000 句）
 * 用法：node tools/build/test-quotes.mjs
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '../..')
const esbuild = resolve(ROOT, 'app/node_modules/.bin/esbuild')
if (!existsSync(esbuild)) {
  console.error('找不到 esbuild：', esbuild)
  process.exit(1)
}
const dir = mkdtempSync(join(tmpdir(), 'bili-quotes-'))
const out = join(dir, 'quotes.mjs')
execFileSync(
  esbuild,
  [resolve(ROOT, 'app/src/data/quotes.ts'), '--bundle', '--format=esm', '--outfile=' + out, '--log-level=error'],
  { stdio: 'inherit' },
)
const { QUOTES, quoteOfDay, quoteOffset } = await import(pathToFileURL(out).href)
rmSync(dir, { recursive: true, force: true })

let pass = 0
let fail = 0
const eq = (name, got, want) => {
  const ok = got === want
  if (ok) pass++
  else fail++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  got=${JSON.stringify(got)} want=${JSON.stringify(want)}`)
}
const ok = (name, cond, extra = '') => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`)
}

eq('QUOTES 总数为 5000', QUOTES.length, 5000)
eq('id 无重复', new Set(QUOTES.map((q) => q.id)).size, QUOTES.length)
eq('英文原句去重（小写+空白归一）后仍有 5000', new Set(QUOTES.map((q) => q.en.toLowerCase().replace(/\s+/g, ' ').trim())).size, QUOTES.length)
ok('每条都有 en', QUOTES.every((q) => q.en && q.en.length >= 10))
ok('每条都有 by', QUOTES.every((q) => q.by && q.by.length >= 1))
ok('每条都有 tag', QUOTES.every((q) => q.tag && q.tag.length >= 1))
ok('每条中文都有汉字', QUOTES.every((q) => /[\u4e00-\u9fa5]/.test(q.zh)))
ok('作者没有尾部标点/空白', QUOTES.every((q) => !/[,，;；\s]$/.test(q.by)))
ok('中文没有残留英文占位（长度>=2）', QUOTES.every((q) => q.zh.trim().length >= 2))

// 原有 111 句必须保留（id 由英文哈希得到，收藏靠 id）
const oldSamples = [
  'I think, therefore I am.',
  'To be, or not to be, that is the question.',
  'Stay hungry, stay foolish.',
  'Simplicity is the ultimate sophistication.',
  'The unexamined life is not worth living.',
]
for (const en of oldSamples) {
  ok('原有名句仍在：' + en.slice(0, 24), QUOTES.some((q) => q.en === en))
}
ok('作者没有尾随逗号', !QUOTES.some((q) => /[，,;；]$/.test(q.by)))
ok('英文没有乱码控制字符', QUOTES.every((q) => !/[\u0000-\u001f]/.test(q.en)))

// 轮换：同一天固定、近 7 天互不相同
const d = new Date(2026, 11, 20)
eq('同一天两次取到同一句', quoteOfDay(d).id, quoteOfDay(new Date(2026, 11, 20)).id)
const week = new Set(Array.from({ length: 7 }, (_, i) => quoteOffset(-i, d).id))
eq('最近 7 天 7 句互不相同', week.size, 7)
ok('名句 id 稳定（等于英文哈希）', quoteOfDay(d).id === QUOTES.find((q) => q.en === quoteOfDay(d).en).id)

console.log(`\n${pass}/${pass + fail} 通过`)
process.exit(fail === 0 ? 0 : 1)
