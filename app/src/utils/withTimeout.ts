/**
 * 给任意 Promise 加一个超时（本机构建 0.4.106）
 *
 * 背景：安卓上「导出全部数据」走的原生链路（BackupStore 写 MediaStore / Filesystem 写文件 /
 * Share.share 等系统面板返回）在某些情况下可能永远不 settle——原生调用本身没有超时，
 * 渲染层的 busy 就一直为 true，按钮永远转圈、也没有报错。
 * 这里统一给这些 await 加一把超时伞：到点就 reject 一个带阶段的错误，让调用方恢复界面并提示原因。
 *
 * 注意：
 *  - 原 Promise 迟到 settle 时不再影响结果（也已挂 catch，避免 unhandledrejection）；
 *  - 只 reject，不 abort 底层操作（原生调用没有取消语义，让它自己结束即可）。
 */
export function withTimeout<T>(p: Promise<T>, ms: number, label = '操作'): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let done = false
    const timer = setTimeout(() => {
      if (done) return
      done = true
      reject(new Error(`${label}超时（${Math.max(1, Math.round(ms / 1000))} 秒）`))
    }, ms)
    p.then(
      (v) => {
        if (done) return
        done = true
        clearTimeout(timer)
        resolve(v)
      },
      (e) => {
        if (done) return
        done = true
        clearTimeout(timer)
        reject(e)
      },
    ).catch(() => {
      /* 超时后原 Promise 的迟到 rejection 在这里被吞掉 */
    })
  })
}
