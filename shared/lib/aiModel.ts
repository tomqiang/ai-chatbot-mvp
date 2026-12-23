// 模型名和请求参数放在一处：下次 OpenAI 停用模型时只改这里。

export const DEFAULT_MODEL = 'gpt-6-luna'
// 低频高价值的创作/总结类调用用强档（故事、日记、健身周总结）。
export const STRONG_MODEL = 'gpt-6-sol'

// OpenAI 停用表（developers.openai.com/api/docs/deprecations）：gpt-5 / mini / nano / pro
// 和 o3 于 2026-12-11 停用，gpt-4o、gpt-4.1 一族于 2027-01-14 停用。
// gpt-5.1 以后带小数点的型号不在内。
const RETIRED = /^(gpt-(3|4)|o\d)|^gpt-5(-(mini|nano|pro|chat))*(-latest|-\d{4}-\d{2}-\d{2})?$/i

export function isRetiredModel(model: string): boolean {
  return RETIRED.test(model.trim())
}

// 环境变量可以换模型；填的是已停用的型号就用默认的，免得功能整个坏掉。
export function modelFromEnv(name: string, fallback = DEFAULT_MODEL): string {
  const value = process.env[name]?.trim()
  if (!value) return fallback
  if (isRetiredModel(value)) {
    console.warn(`${name}=${value} 已被 OpenAI 停用，改用 ${fallback}`)
    return fallback
  }
  return value
}

// Chat Completions 的长度和文风参数。gpt-6 起 max_tokens 换成 max_completion_tokens，
// 而且只有不推理（none）时才能调 temperature。写故事和对白不需要推理，关掉更快，
// 输出额度也不会被推理用掉。没有 none 这一档的型号用 low，不带 temperature，多留推理的额度。
const NO_REASONING = /^gpt-6-(luna|sol)(-|$)/i

export function chatParams(model: string, maxTokens: number, temperature: number) {
  const params = NO_REASONING.test(model)
    ? { reasoning_effort: 'none', temperature, max_completion_tokens: maxTokens }
    : { reasoning_effort: 'low', max_completion_tokens: maxTokens + 4000 }
  // openai v4 的类型还没有 none 这一档。
  return params as { reasoning_effort: 'low'; temperature?: number; max_completion_tokens: number }
}
