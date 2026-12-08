export type AbrUpFactor = 0.7 | 0.75 | 0.8
export const DEFAULT_ABR_UP_FACTOR: AbrUpFactor = 0.7

/**
 * 只用于有证据的 A/B 记录，查询参数不会改变默认值。参数非法时静默使用默认值。
 */
export function abrUpFactorExperiment(search = ''): AbrUpFactor {
  const value = new URLSearchParams(search).get('sanyeAbrUpFactor')
  if (value === '0.75') return 0.75
  if (value === '0.8') return 0.8
  return DEFAULT_ABR_UP_FACTOR
}
