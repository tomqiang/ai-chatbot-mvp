// "1 小时 30 分钟" style length, or null when not recorded.
export function formatMinutes(m: number | null | undefined): string | null {
  if (!m) return null
  const h = Math.floor(m / 60)
  const rest = Math.round(m % 60)
  if (h === 0) return `${rest} 分钟`
  return rest === 0 ? `${h} 小时` : `${h} 小时 ${rest} 分钟`
}
