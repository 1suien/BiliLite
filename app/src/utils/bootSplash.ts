/**
 * 开屏（本机 0.4.69）
 *
 * 目标：冷启动和「从后台回前台」都展示同一张开屏，最少 2 秒，点击/按键可立即跳过。
 * 开屏节点本身在 index.html 里（首帧就能画出来，不等 JS），这里只负责显示/隐藏和计时。
 */

/** 最少展示时长（ms） */
export const SPLASH_MIN_MS = 2000
/** 淡出动画时长（ms），与 index.html 里的 CSS 保持一致 */
const FADE_MS = 280

let shownAt = 0
let fadeTimer: number | undefined
let skipTimer: number | undefined
let bound = false

function el(): HTMLElement | null {
  return document.getElementById('boot-splash')
}

function isHidden(e: HTMLElement) {
  return e.classList.contains('hidden')
}

/** 立即开始淡出 */
function startFade() {
  const e = el()
  if (!e || isHidden(e) || e.classList.contains('out')) return
  e.classList.add('out')
  fadeTimer = window.setTimeout(() => {
    e.classList.remove('out')
    e.classList.add('hidden')
  }, FADE_MS)
}

/** 点击 / 按键跳过：立即淡出 */
function skip() {
  if (skipTimer) window.clearTimeout(skipTimer)
  startFade()
}

/** 显示开屏（冷启动时它本来就在，这里用于回前台重放） */
export function showBootSplash() {
  const e = el()
  if (!e) return
  if (fadeTimer) window.clearTimeout(fadeTimer)
  if (skipTimer) window.clearTimeout(skipTimer)
  e.classList.remove('hidden')
  e.classList.remove('out')
  shownAt = performance.now()
  if (!bound) {
    bound = true
    // 任意点击 / 按键都能提前跳过（capture 阶段，避免被页面其它 handler 吞掉）
    const onSkip = () => skip()
    e.addEventListener('pointerdown', onSkip, true)
    window.addEventListener('keydown', onSkip, true)
  }
}

/** 收起开屏：从显示时刻起算，最少撑满 SPLASH_MIN_MS（默认 2 秒） */
export function hideBootSplash(minMs = SPLASH_MIN_MS) {
  const wait = Math.max(0, minMs - (performance.now() - shownAt))
  if (skipTimer) window.clearTimeout(skipTimer)
  skipTimer = window.setTimeout(() => {
    const e = el()
    if (!e) return
    // 回前台重放时节点还在，需要应用内再等待
    startFade()
  }, Math.max(0, wait))
}

/** 当前是否正在显示（用于避免重复触发展示） */
export function isBootSplashVisible() {
  const e = el()
  return !!e && !isHidden(e) && !e.classList.contains('out')
}
