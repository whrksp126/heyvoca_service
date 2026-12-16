// 발음 — 기존 앱과 같은 TTS 경로(getTextSound → /tts/resolve → Edge TTS 캐시)를 그대로 쓴다.
import { getTextSound, stopCurrentSound, prefetchTextSound } from '../../utils/common'
import { readingSpeech } from '../../utils/lang'

const JA_RE = /[぀-ヿ㐀-鿿]/

/** 단어 객체 → [읽을 텍스트, 언어]. 일본어 한자 단어는 후리가나 읽기로 (기존 wordSpeech 와 같음) */
export function wordSay(target) {
  if (!target?.word) return null
  const lang = target.language || (JA_RE.test(target.word) ? 'ja' : 'en')
  return [lang === 'ja' ? readingSpeech(target.word, target.reading) : target.word, lang]
}

/** 뜻 읽기 — 기존 앱처럼 앞 2개만 이어 읽는다(너무 길어지지 않게) */
export const meaningSay = (m) => {
  const s = String(m || '').split(/\s*[,;·]\s*/).filter(Boolean).slice(0, 2).join(', ')
  return s ? [s, 'ko'] : null
}

/** 화면 강조 표시·태그를 걷어 낸 문장 */
export const plain = (t) => String(t || '').replace(/<[^>]+>/g, '').replace(/\*\*|__/g, '').replace(/\s+/g, ' ').trim()

/** target = { word, reading?, language? } */
export function speakWord(target) {
  const s = wordSay(target)
  if (s) getTextSound(s[0], s[1])
}

export const speakText = (text, lang) => { const t = plain(text); if (t) getTextSound(t, lang) }

/** 다음 문제 음성을 미리 받아 둔다 → 넘길 때 바로 재생(기존 앱 takeTest 와 같은 방식) */
export const prefetchSay = (say) => { if (say?.[0]) prefetchTextSound(plain(say[0]), say[1]) }

export const stopSpeak = stopCurrentSound
