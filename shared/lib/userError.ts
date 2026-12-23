// 把服务器内部错误翻成页面上能直接给人看的一句话。
// 自己写的中文提示（「保存冲突，请重试。」这类）原样保留；
// 英文的库错误、带主机名/连接串的技术细节一律换成固定文案，
// 细节只进服务器日志，不上页面。

const TECH = /redis|enotfound|econn|etimedout|wrongpass|vercel blob|openai|https?:\/\/|@[\w.-]+:\d+/i
const CJK = /[一-鿿]/

// Zod 校验失败：schema 里写了中文提示的就用那句（「至少点 3 个手点」），
// 没写的英文默认消息（"String must contain at most..."）不给用户看。
export function zodUserMessage(issues: { message: string }[]): string {
  const chinese = issues.find((issue) => CJK.test(issue.message) && !TECH.test(issue.message))
  return chinese ? chinese.message : '数据格式不对，请检查后重试。'
}

export function userFacingError(error: unknown): string {
  const message = error instanceof Error ? error.message.trim() : ''
  if (!message) return '服务器暂时出了点问题，请稍后再试。'
  if (/redis|enotfound|econn|etimedout|wrongpass/i.test(message)) {
    return '数据库暂时连不上，数据都还在，请稍后再试。'
  }
  // 中文提示且不带技术细节：是我们自己写给用户看的。
  if (CJK.test(message) && !TECH.test(message)) return message.slice(0, 300)
  return '服务器暂时出了点问题，请稍后再试。'
}
