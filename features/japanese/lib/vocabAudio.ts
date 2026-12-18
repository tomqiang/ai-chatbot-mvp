// 听词已经生成好的 VOICEVOX 音频（玄野武宏，沉稳男声），由 scripts/japanese-audio.py 生成后自动改写这个文件。
// 在这里的词：词本身放 /audio/japanese/vocab/<id>.mp3，例句放 <id>-ex.mp3。不在这里的词用浏览器自带的日语语音读。
export const VOCAB_AUDIO_VOICE = 'VOICEVOX:玄野武宏'
export const VOCAB_AUDIO = new Set<string>([])

export const wordClip = (id: string) => (VOCAB_AUDIO.has(id) ? `/audio/japanese/vocab/${id}.mp3` : undefined)
export const exampleClip = (id: string) => (VOCAB_AUDIO.has(id) ? `/audio/japanese/vocab/${id}-ex.mp3` : undefined)
