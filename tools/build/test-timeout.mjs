#!/usr/bin/env node
/**
 * withTimeout 单测（0.4.106）
 *
 * 用 esbuild 把 `app/src/utils/withTimeout.ts` 打成临时 ESM 再断言：
 *  - 按时 resolve 透传值
 *  - 超时 reject，文案「{label}超时（N 秒）」
 *  - 原 promise 提前 reject 时透传原始错误（快拒绝）
 *  - 超时后原 promise 迟到 reject 不会产生未处理 rejection
 *
 * 用法：node tools/build/test-timeout.mjs
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '../..')
const APP = resolve(ROOT, 'app')
const esbuild = resolve(APP, 'node_modules/.bin/esbuild')
if (!existsSync(esbuild)) {
  console.error('找不到 esbuild：', esbuild)
  process.exit(1)
}

const outDir = mkdtempSync(resolve(tmpdir(), 'withtimeout-'))
const outFile = resolve(outDir, 'withTimeout.mjs')
execFileSync(esbuild, [resolve(APP, 'src/utils/withTimeout.ts'), '--bundle', '--format=esm', '--platform=node', `--outfile=${outFile}`], { stdio: 'inherit' })

const { withTimeout } = await import(pathToFileURL(outFile).href)

let passed = 0
const failures = []
function check(name, ok, extra = '') {
  if (ok) {
    passed++
    console.log(`PASS  ${name}`)
  } else {
    failures.push(`${name}${extra ? ' — ' + extra : ''}`)
    console.log(`FAIL  ${name}${extra ? ' — ' + extra : ''}`)
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let unhandled = 0
process.on('unhandledRejection', () => {
  unhandled++
})

// 1. 按时 resolve
{
  const v = await withTimeout(Promise.resolve('ok'), 1000, '测试')
  check('按时完成时透传结果', v === 'ok', String(v))
}

// 2. 按时 resolve（延迟一点）
{
  const v = await withTimeout(sleep(30).then(() => 42), 1000, '测试')
  check('延迟但未超时也正常返回', v === 42, String(v))
}

// 3. 快拒绝：透传原始错误，不改成超时
{
  let msg = ''
  try {
    await withTimeout(Promise.reject(new Error('原生写入失败')), 1000, '写入「下载/BiliLite」')
  } catch (e) {
    msg = String(e && e.message)
  }
  check('提前失败时透传原始错误', msg === '原生写入失败', msg)
}

// 4. 超时：按 label 报错（秒数四舍五入）
{
  let msg = ''
  const t0 = Date.now()
  try {
    await withTimeout(new Promise(() => {}), 150, '写入备份文件')
  } catch (e) {
    msg = String(e && e.message)
  }
  const elapsed = Date.now() - t0
  check('超时抛错，文案含 label 与秒数', msg === '写入备份文件超时（1 秒）', msg)
  check('确实等到了超时点才返回', elapsed >= 140, `elapsed=${elapsed}`)
}

// 5. 超时后原 promise 迟到 reject：不产生 unhandledRejection
{
  let rejectLater
  const slow = new Promise((_, rej) => {
    rejectLater = rej
  })
  try {
    await withTimeout(slow, 80, '慢操作')
  } catch {}
  rejectLater(new Error('迟到失败'))
  await sleep(80)
  check('超时后迟到的 rejection 被吞掉', unhandled === 0, `unhandled=${unhandled}`)
}

// 6. 超时后原 promise 迟到 resolve：结果被忽略
{
  let resolveLater
  const slow = new Promise((res) => {
    resolveLater = res
  })
  let result = 'none'
  try {
    result = await withTimeout(slow, 80, '慢操作')
  } catch {
    result = 'timeout'
  }
  resolveLater('late')
  await sleep(60)
  check('超时后迟到的 resolve 不会改结果', result === 'timeout', result)
}

// 7. 毫秒数取整到秒（<1s 也至少显示 1 秒）
{
  let msg = ''
  try {
    await withTimeout(new Promise(() => {}), 60, '写入「下载/BiliLite」')
  } catch (e) {
    msg = String(e && e.message)
  }
  check('毫秒四舍五入为秒并保留标签', msg === '写入「下载/BiliLite」超时（1 秒）', msg)
}

console.log(`\n${passed}/${passed + failures.length} 通过`)
if (failures.length) {
  console.error('失败：\n' + failures.join('\n'))
  process.exitCode = 1
}
