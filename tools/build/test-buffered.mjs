#!/usr/bin/env node
/**
 * 本机定制 0.4.110：续播 seek 夹进缓冲区间（纯函数单测）
 * 用法：node tools/build/test-buffered.mjs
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
const dir = mkdtempSync(join(tmpdir(), 'bili-buffered-'))
const out = join(dir, 'buffered.mjs')
execFileSync(
  esbuild,
  [resolve(ROOT, 'app/src/player/buffered.ts'), '--bundle', '--format=esm', '--outfile=' + out, '--log-level=error'],
  { stdio: 'inherit' },
)
const { clampSeekToBuffered } = await import(pathToFileURL(out).href)
rmSync(dir, { recursive: true, force: true })

let pass = 0
let fail = 0
const eq = (name, got, want) => {
  const ok = got === want
  if (ok) pass++
  else fail++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  got=${JSON.stringify(got)} want=${JSON.stringify(want)}`)
}
const near = (name, got, want, eps = 1e-6) => {
  const ok = typeof got === 'number' && Math.abs(got - want) <= eps
  if (ok) pass++
  else fail++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  got=${JSON.stringify(got)} want≈${want}`)
}

eq('空缓冲返回 null', clampSeekToBuffered([], 100), null)
eq('非数组返回 null', clampSeekToBuffered(undefined, 100), null)
eq('目标为 NaN 返回 null', clampSeekToBuffered([{ start: 0, end: 10 }], NaN), null)
eq('区间无效（start>=end）返回 null', clampSeekToBuffered([{ start: 10, end: 10 }], 5), null)

// 真实 bug 场景：目标 100.0，首帧 PTS 让 buffered 从 100.12 开始
const buggy = [{ start: 100.12, end: 146 }]
const bugfix = clampSeekToBuffered(buggy, 100)
eq('目标在区间起点之前 0.12s → 夹进区间', typeof bugfix === 'number', true)
near('夹入点为区间起点 + 0.05', bugfix, 100.17)
eq('目标比区间起点早超过容差 → null（还没缓冲到）', clampSeekToBuffered(buggy, 96), null)

// 目标已在区间内
near('区间正中 → 原值', clampSeekToBuffered([{ start: 0, end: 50 }], 20), 20)
near('区间起点 → 起点 + 0.05', clampSeekToBuffered([{ start: 0, end: 50 }], 0), 0.05)
near('区间末尾 → 末尾 - 0.2', clampSeekToBuffered([{ start: 0, end: 50 }], 49.99), 49.8)

// 多区间 / 乱序 / 缝隙
const two = [{ start: 200, end: 260 }, { start: 100, end: 150 }]
near('乱序区间取到正确的一段', clampSeekToBuffered(two, 120), 120)
near('落在第二段起点前小缝 → 夹进第二段', clampSeekToBuffered(two, 199.5), 200.05)
eq('落在两段之间大缝 → null', clampSeekToBuffered(two, 170), null)
eq('目标在全部缓冲之后 → null', clampSeekToBuffered(two, 300), null)

// 极小容差的自定义 tolerance
eq('tolerance=0.1 时早 0.12s 不夹', clampSeekToBuffered(buggy, 100, 0.1), null)
near('tolerance=0.2 时早 0.12s 会夹', clampSeekToBuffered(buggy, 100, 0.2), 100.17)

// 极短区间：不返回小于 start 或大于 end 的点
const tiny = [{ start: 5, end: 5.1 }]
const t = clampSeekToBuffered(tiny, 5.01)
eq('极短区间返回合法点', typeof t === 'number' && t >= 5 && t <= 5.1, true)

console.log(`\n${pass}/${pass + fail} 通过`)
process.exit(fail ? 1 : 0)
