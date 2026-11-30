// Web Speech API wrapper — the only voice engine in the no-key build.
// SpeechRecognition and speechSynthesis are free, built into Chrome, and
// need no API key. Everything here is original code written for this app.

import { SPEECH_LANG, type Language, type VoiceErrorKind } from './types'

// Minimal local declarations: webkitSpeechRecognition is not in TS's DOM lib.
interface SpeechRecognitionResultItem {
  transcript: string
  confidence: number
  isFinal: boolean
}
interface SpeechRecognitionResult {
  isFinal: boolean
  length: number
  [index: number]: SpeechRecognitionResultItem
}
interface SpeechRecognitionEvent {
  results: ArrayLike<SpeechRecognitionResult>
  resultIndex: number
}
interface SpeechRecognitionErrorEvent {
  error: string
  message?: string
}
interface SpeechRecognitionLike {
  lang: string
  interimResults: boolean
  continuous: boolean
  maxAlternatives: number
  onstart: (() => void) | null
  onspeechstart: (() => void) | null
  onspeechend: (() => void) | null
  onresult: ((event: SpeechRecognitionEvent) => void) | null
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}
type RecognitionConstructor = new () => SpeechRecognitionLike

declare global {
  interface Window {
    SpeechRecognition?: RecognitionConstructor
    webkitSpeechRecognition?: RecognitionConstructor
  }
}

export function isSpeechSupported(): boolean {
  if (typeof window === 'undefined') return false
  return Boolean(
    window.SpeechRecognition || window.webkitSpeechRecognition,
  )
}

export function isTtsSupported(): boolean {
  if (typeof window === 'undefined') return false
  return 'speechSynthesis' in window
}

/** Map a raw SpeechRecognition error string to a plain-language kind. */
export function mapRecognitionError(error: string): VoiceErrorKind {
  switch (error) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'mic-denied'
    case 'no-speech':
      return 'no-speech'
    case 'network':
      return 'network'
    case 'language-not-supported':
      return 'unsupported-language'
    case 'aborted':
      return 'unknown'
    default:
      return 'transcript'
  }
}

export interface ListenOptions {
  language: Language
  /** Stop recording after this many ms of silence (default 2000). */
  silenceMs?: number
  signal?: AbortSignal
}

export interface ListenResult {
  transcript: string
  confidence: number
}

/**
 * Listen once. Resolves with the final transcript, or rejects with a
 * VoiceErrorKind. Stops automatically after `silenceMs` without new speech
 * (the 2-second silence rule), and also stops when the browser ends the
 * recognition session. Never throws a raw browser error to the UI.
 */
export function listenOnce(options: ListenOptions): Promise<ListenResult> {
  const { language, silenceMs = 2000, signal } = options
  return new Promise((resolve, reject) => {
    const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!Ctor) {
      reject('not-supported' as VoiceErrorKind)
      return
    }
    const recognition: SpeechRecognitionLike = new Ctor()
    recognition.lang = SPEECH_LANG[language]
    recognition.interimResults = true
    recognition.continuous = true
    recognition.maxAlternatives = 1

    const finalResults: SpeechRecognitionResultItem[] = []
    let settled = false
    let speaking = false
    let silenceTimer: ReturnType<typeof setTimeout> | null = null

    const clearSilenceTimer = () => {
      if (silenceTimer !== null) {
        clearTimeout(silenceTimer)
        silenceTimer = null
      }
    }
    const armSilenceTimer = () => {
      if (settled) return
      clearSilenceTimer()
      silenceTimer = setTimeout(() => {
        try {
          recognition.stop()
        } catch {
          settle(() => reject('unknown' as VoiceErrorKind))
        }
      }, silenceMs)
    }
    const settle = (fn: () => void) => {
      if (settled) return
      settled = true
      clearSilenceTimer()
      signal?.removeEventListener('abort', cancel)
      fn()
    }

    const cancel = () => {
      settle(() => reject('unknown' as VoiceErrorKind))
      try {
        recognition.abort()
      } catch {
        // The browser has already stopped.
      }
    }
    if (signal?.aborted) {
      cancel()
      return
    }
    signal?.addEventListener('abort', cancel, { once: true })

    recognition.onstart = armSilenceTimer
    recognition.onspeechstart = () => {
      speaking = true
      clearSilenceTimer()
    }
    recognition.onspeechend = () => {
      speaking = false
      armSilenceTimer()
    }

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i]
        const item = result[0]
        if (item && result.isFinal) finalResults[i] = item
      }
      if (!speaking) armSilenceTimer()
    }

    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      // 'no-speech' fires when nothing was heard; treat it as a soft
      // failure the UI explains in plain language.
      settle(() => reject(mapRecognitionError(event.error || 'unknown')))
    }

    recognition.onend = () => {
      settle(() => {
        const text = finalResults.map((item) => item.transcript.trim()).join(' ').trim()
        if (text) {
          const confidence = finalResults.reduce((lowest, item) => Math.min(lowest, item.confidence), 1)
          resolve({ transcript: text, confidence })
        } else {
          reject('no-speech' as VoiceErrorKind)
        }
      })
    }

    try {
      recognition.start()
    } catch {
      settle(() => reject('unknown' as VoiceErrorKind))
    }
  })
}

export interface SpeakOptions {
  language: Language
  /** Speak more slowly for elderly users (default rate 0.9, slow 0.7). */
  slow?: boolean
  onEnd?: () => void
}

/** Pick the best available voice for the language, preferring a local one. */
function pickVoice(langTag: string): SpeechSynthesisVoice | null {
  if (!isTtsSupported()) return null
  const voices = window.speechSynthesis.getVoices()
  if (voices.length === 0) return null
  const prefix = langTag.slice(0, 2)
  return voices.find((voice) => voice.lang === langTag && voice.localService)
    ?? voices.find((voice) => voice.lang === langTag)
    ?? voices.find((voice) => voice.lang.startsWith(prefix) && voice.localService)
    ?? voices.find((voice) => voice.lang.startsWith(prefix))
    ?? null
}

/**
 * Speak text aloud in the user's language. Returns false when TTS is not
 * available (the app still shows the written answer). Gujarati voices are
 * not installed on every device — that is a browser limitation, not a bug:
 * the written answer is available on every device.
 */
export function speak(text: string, options: SpeakOptions): boolean {
  if (!isTtsSupported() || !text.trim()) return false
  try {
    window.speechSynthesis.cancel()
    const lang = SPEECH_LANG[options.language]
    const voice = pickVoice(lang)
    const parts = text.split('\n').filter((part) => part.trim())
    parts.forEach((part, index) => {
      const utterance = new SpeechSynthesisUtterance(part)
      utterance.lang = lang
      utterance.rate = options.slow ? 0.7 : 0.9
      if (voice) utterance.voice = voice
      if (index === parts.length - 1 && options.onEnd) {
        utterance.onend = options.onEnd
        utterance.onerror = options.onEnd
      }
      window.speechSynthesis.speak(utterance)
    })
    return true
  } catch {
    return false
  }
}

export function stopSpeaking(): void {
  if (isTtsSupported()) {
    try {
      window.speechSynthesis.cancel()
    } catch {
      // Ignore — speech was already stopped.
    }
  }
}
