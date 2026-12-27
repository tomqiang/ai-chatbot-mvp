import type { Entry } from './schema'

// 健身记录里只有健身、高尔夫、抱石三种，滑雪和拉伸这类存成「只记练了什么」的健身条目。
// 存法不改（旧记录照样能用），统计时用这里认出来，滑雪就不会算成力量训练。

export const SKI_NAME = '滑雪'
export const SKI_COLOR = '#7fb8ff'
export const isSki = (e: Entry) => e.sport === 'gym' && e.gym.session === true && /^(滑雪|单板|双板|ski(ing)?|snowboard(ing)?)$/i.test(e.gym.exercise.trim())
export const isEasy = (e: Entry) =>
  e.sport === 'gym' && e.gym.session === true && !isSki(e) && /拉伸|散步|走路|瑜伽|恢复|放松|泡沫轴|stretch|walk|yoga|mobility|foam/i.test(e.gym.exercise)
/** 真的是力量或体能训练。 */
export const isStrength = (e: Entry) => e.sport === 'gym' && !isSki(e) && !isEasy(e)
