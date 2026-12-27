// 洛杉矶日期 YYYY-MM-DD。全站按天记的东西都用它。
export function laDate(now = new Date()): string {
  return now.toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })
}
