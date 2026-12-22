import OpenAI from 'openai'

// Create the OpenAI client lazily, on first use.
// Creating it at import time makes `next build` fail when OPENAI_API_KEY is
// not set (Next.js imports every route while collecting page data), and it
// stops the API routes from returning their own "key not configured" error.
let client: OpenAI | null = null

export function getOpenAI(): OpenAI {
  if (!client) {
    // 全站统一超时与重试上限：SDK 默认 10 分钟超时 + 重试 2 次，会让实际
    // 尝试次数超过每日限额计数、账本漏记。个别调用可传 options 覆盖（如日记）。
    client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 50_000, maxRetries: 1 })
  }
  return client
}
