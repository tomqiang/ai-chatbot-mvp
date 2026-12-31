import type { Sport } from './constants'
import type { Entry, EntryBody } from './schema'

// 滑雪在数据库里存成「只记练了什么」的健身条目（gym、滑雪、session），滑雪 app、手表和已装的
// 手机应用都按这个样子读写，存法不改。读出来时（storage.ts）才归成单独的一项「滑雪」。
// 这里两种样子都认，滑雪就不会算成力量训练。

export const SKI_NAME = '滑雪'
export const isSki = (e: EntryBody) =>
  e.sport === 'ski' || (e.sport === 'gym' && e.gym.session === true && /^(滑雪|单板|双板|ski(ing)?|snowboard(ing)?)$/i.test(e.gym.exercise.trim()))
/** 页面上算哪一项。 */
export const sportOf = (e: EntryBody): Sport => (isSki(e) ? 'ski' : e.sport)
export const isEasy = (e: Entry) =>
  e.sport === 'gym' && e.gym.session === true && !isSki(e) && /拉伸|散步|走路|瑜伽|恢复|放松|泡沫轴|stretch|walk|yoga|mobility|foam/i.test(e.gym.exercise)
/** 真的是力量或体能训练。 */
export const isStrength = (e: Entry) => e.sport === 'gym' && !isSki(e) && !isEasy(e)
