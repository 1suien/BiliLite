/**
 * 本机定制 0.4.110：把续播 / 跳转的目标时间夹进 <video> 实际已缓冲的区间。
 *
 * 真实 B 站 DASH 的 ranged 续流里，首个可播帧的 PTS 偶尔比 sidx 段起点晚 0.1~0.3 秒
 * （实测目标 100.0s，MSE buffered 从 100.12s 开始）。这时直接把 currentTime 设为目标值，
 * 目标落在缓冲区间之前，<video> 会一直停在 seeking（readyState=1、时间不走），
 * 表现就是「点了续播一直加载」。把目标夹到区间起点之后就能正常播起来。
 */
export interface BufferedRange {
  start: number
  end: number
}

/**
 * 返回一个「能真正播起来」的时间点；没有可用区间时返回 null（等缓冲，别瞎跳）。
 * - sec 在某个缓冲区间内 → 夹到区间内、离两端各留一点余量
 * - sec 落在某区间 start 之前、差 ≤ tolerance（ranged 首帧比目标晚一点）→ 夹到该区间起点后
 * - sec 远在缓冲之前/之后 → null
 */
export function clampSeekToBuffered(ranges: BufferedRange[], sec: number, tolerance = 3): number | null {
  if (!Array.isArray(ranges) || !ranges.length || !Number.isFinite(sec)) return null
  const sorted = ranges
    .filter((r) => r && Number.isFinite(r.start) && Number.isFinite(r.end) && r.end - r.start > 0.05)
    .map((r) => ({ start: r.start, end: r.end }))
    .sort((a, b) => a.start - b.start)
  if (!sorted.length) return null
  for (const r of sorted) {
    if (sec >= r.start - 0.02 && sec <= r.end) {
      const lo = r.start + 0.05
      const hi = Math.max(lo, r.end - 0.2)
      return Math.max(lo, Math.min(sec, hi))
    }
  }
  for (const r of sorted) {
    if (sec < r.start && r.start - sec <= tolerance) return r.start + 0.05
  }
  return null
}
