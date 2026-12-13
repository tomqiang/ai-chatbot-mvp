import OpenAI from 'openai'

// Create the OpenAI client lazily, on first use.
// Creating it at import time makes `next build` fail when OPENAI_API_KEY is
// not set (Next.js imports every route while collecting page data), and it
// stops the API routes from returning their own "key not configured" error.
let client: OpenAI | null = null

export function getOpenAI(): OpenAI {
  if (!client) {
    client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  }
  return client
}
