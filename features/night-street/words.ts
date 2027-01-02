import { VOCAB_AUDIO } from '@/features/japanese/lib/vocabAudio'
import { WORDS } from '@/features/japanese/lib/vocab'

// 街上能听到的词，都来自动漫日语的「听词」，id 和录音是同一份。
// 只在服务器上挑出这几十个传给页面，整本词库不用下载。
export const STREET_WORDS = [
  'v-raamen', 'v-shouyu', 'v-shio', 'v-tamago', 'v-butaniku', 'v-biiru', 'v-gohan', 'v-hashi', 'v-isu', 'v-itadakimasu', 'v-chuumon', 'v-kyou',
  'v-hon', 'v-manga', 'v-shinbun', 'v-megane',
  'v-kissaten', 'v-koohii', 'v-doa', 'v-mado', 'v-keeki',
  'v-izakaya', 'v-osake', 'v-sakana', 'v-toufu', 'v-onigiri', 'v-mizu', 'v-okawari', 'v-gochisousama', 'v-konbanwa',
  'v-karaoke', 'v-geemu', 'v-uta', 'v-iriguchi',
  'v-ofuro', 'v-jitensha',
  'v-konbini', 'v-aisu', 'v-bentou', 'v-kasa', 'v-gomi', 'v-okashi', 'v-okane',
  'v-hana-2', 'v-kirei', 'v-happa',
  'v-ocha', 'v-juusu', 'v-tsumetai', 'v-atatakai', 'v-denwa', 'v-moshimoshi',
  'v-yaoya', 'v-ringo', 'v-mikan', 'v-budou', 'v-momo', 'v-tomato', 'v-fuku', 'v-apaato',
  'v-soba', 'v-udon',
  'v-omocha', 'v-kusuri',
  'v-denki', 'v-michi', 'v-eki', 'v-densha', 'v-jinja', 'v-kaidan', 'v-yume', 'v-ki', 'v-neko', 'v-ame', 'v-tsuki', 'v-hoshi',
] as const

export interface StreetWord {
  id: string
  kana: string
  kanji?: string
  zh: string
  ex: string
  exZh: string
  say: string
  exSay: string
  clip: boolean
}

export function streetWords(): StreetWord[] {
  const byId = new Map(WORDS.map((w) => [w.id, w]))
  return STREET_WORDS.map((id) => {
    const w = byId.get(id)
    if (!w) throw new Error(`动漫日语里没有这个词：${id}`)
    return { id, kana: w.kana, kanji: w.kanji, zh: w.zh, ex: w.ex, exZh: w.exZh, say: w.say ?? w.kana, exSay: w.exSay ?? w.ex, clip: VOCAB_AUDIO.has(id) }
  })
}
