/**
 * 清晰度表（qn -> 名称、排序）
 * 还原自 quality-gN7BsY4u.js（原 chunk 只有 23 行，导出 Q/a/q/s 四个符号）
 *
 * 用法：
 *   qualityName(80)               -> '1080P'
 *   qualityName(999)              -> 'qn999'   （第二参可给兜底文案）
 *   sortQualities([64, 127, 80])  -> [127, 80, 64]（按清晰度从高到低）
 */

/** qn -> 展示名（与 B 站 playurl 的 accept_quality 对齐） */
export const QUALITY_NAMES: Record<number, string> = {
  6: '240P',
  16: '360P',
  32: '480P',
  64: '720P',
  74: '720P60',
  80: '1080P',
  100: '智能修复',
  112: '1080P+',
  116: '1080P60',
  120: '4K',
  125: 'HDR',
  126: '杜比视界',
  127: '8K',
}

/** 清晰度优先级（从高到低），用于排序 accept_quality */
export const QUALITY_ORDER: number[] = [127, 126, 125, 120, 116, 112, 100, 80, 74, 64, 32, 16, 6]

/** qn -> 名称；未知档位回退到 fallback，再回退到 `qn{id}` */
export function qualityName(qn: number | string, fallback?: string): string {
  const id = Number(qn)
  return QUALITY_NAMES[id] || fallback || `qn${qn}`
}

/** 按清晰度优先级排序（不修改入参） */
export function sortQualities(list: number[] = []): number[] {
  return [...list].sort((a, b) => QUALITY_ORDER.indexOf(a) - QUALITY_ORDER.indexOf(b))
}

/** 常规清晰度阶梯（从高到低），用于「网络慢自动降档」 */
export const QUALITY_LADDER: number[] = [127, 126, 125, 120, 116, 112, 100, 80, 74, 64, 32, 16, 6]

/** 自动降档优先用的「标准档」阶梯：跳过 60fps / 智能修复等变体，降一档就是真的降码率 */
export const DOWNGRADE_LADDER: number[] = [127, 126, 125, 120, 116, 112, 100, 80, 64, 32, 16, 6]

/**
 * 选出比当前清晰度低的下一档。
 *
 * @param current 当前 qn
 * @param available 服务端返回的 accept_quality（为空时用 QUALITY_LADDER 兜底）
 * @returns 下一档 qn；已经是最低档（或没有更低档）时返回 current
 */
export function nextLowerQuality(current: number, available: number[] = []): number {
  const cur = Number(current) || 0
  const pool = (available.length ? sortQualities(available) : DOWNGRADE_LADDER).filter(
    (q) => Number.isFinite(q) && q > 0,
  )
  // 已按从高到低排序：第一个比 cur 小的就是「最接近的低一档」
  const lower = pool.find((q) => q < cur)
  return lower == null ? cur : lower
}
