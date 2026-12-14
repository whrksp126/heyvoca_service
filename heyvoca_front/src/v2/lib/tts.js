// 단어 발음 — 기존 TTS 유틸(getTextSound)만 가져다 쓴다.
import { getTextSound, stopCurrentSound } from '../../utils/common'
import { readingSpeech } from '../../utils/lang'

const JA_RE = /[぀-ヿ㐀-鿿]/

/** target = { word, reading?, language? } */
export function speakWord(target) {
  if (!target?.word) return
  const lang = target.language || (JA_RE.test(target.word) ? 'ja' : 'en')
  const text = lang === 'ja' ? readingSpeech(target.word, target.reading) : target.word
  getTextSound(text, lang)
}

export const stopSpeak = stopCurrentSound
