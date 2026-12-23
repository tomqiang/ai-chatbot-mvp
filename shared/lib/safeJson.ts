// Redis 里某个 JSON 字段坏了时返回 undefined，不让整页读不出来。
// 只用于可有可无的附带字段（锚点、建议词这类）；整份数据的解析失败仍要抛错，
// 免得下一次保存把原数据覆盖掉。
export function safeJsonField<T>(raw: string | undefined): T | undefined {
  if (!raw) return undefined
  try {
    return JSON.parse(raw) as T
  } catch {
    console.error('Unreadable JSON field, ignored:', raw.slice(0, 120))
    return undefined
  }
}
