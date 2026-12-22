import { timingSafeEqual } from 'crypto'

// 常量时间比较密钥，避免逐字符短路泄露。长度不同直接不等。
export function secretsMatch(provided: string | null | undefined, expected: string | null | undefined): boolean {
  if (!provided || !expected) return false
  const a = Buffer.from(provided)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}
