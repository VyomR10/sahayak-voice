import { useRef, useState } from 'react'
import ConversationHistory from './components/ConversationHistory'
import LanguagePicker from './components/LanguagePicker'
import MicButton from './components/MicButton'
import SchemeCard from './components/SchemeCard'
import { AI_ENABLED, aiStatusNote } from './lib/aiEnhancer'
import {
  answerQuestion,
  buildResponse,
  confirmationQuestion,
  normalize,
  updateProfileFromText,
} from './lib/schemeMatcher'
import {
  isSpeechSupported,
  listenOnce,
  speak,
  stopSpeaking,
} from './lib/speech'
import {
  LANGUAGE_LABELS,
  emptyProfile,
  type AssistantResponse,
  type ChatTurn,
  type Language,
  type UserProfile,
  type VoiceErrorKind,
  type VoiceStage,
} from './lib/types'

// ---------------------------------------------------------------------------
// Spoken commands, in English, Hindi and Gujarati (transliterated + script).
// Checked before the scheme matcher, so "Yes" after a confirmation never
// gets mistaken for a new scheme question.
// ---------------------------------------------------------------------------
function wordsOf(text: string): string[] {
  return normalize(text).split(' ').filter(Boolean)
}

function detectCommand(text: string): string | null {
  const t = normalize(text)
  const words = new Set(wordsOf(text))
  const has = (...candidates: string[]) =>
    candidates.some((c) => (c.includes(' ') ? t.includes(c) : words.has(c)))
  if (has('start over', 'restart', 'clear', 'shuru', 'naya', 'ફરીથી', 'फिर से')) return 'start-over'
  if (has('change language', 'bhasha badlo', 'bhasha', 'भाषा')) return 'change-language'
  if (has('speak slowly', 'slowly', 'dhire', 'dhime', 'धीरे')) return 'slowly'
  if (has('repeat', 'again', 'phir se', 'fari', 'ફરીથી')) return 'repeat'
  if (has('help', 'madad', 'મદદ', 'मदद')) return 'help'
  if (has('yes', 'ha', 'haan', 'haa', 'sahi', 'sachu', 'હા', 'हाँ')) return 'yes'
  if (has('no', 'naa', 'na', 'nahi', 'nathi', 'khota', 'ના', 'नहीं')) return 'no'
  return null
}

const ERROR_TEXT: Record<VoiceErrorKind, string> = {
  'mic-denied':
    'Please allow microphone access, then tap the mic again. You can also type your question below.',
  'no-speech': 'I did not hear anything. Please speak again, a little louder.',
  network:
    'There was a network problem with voice recognition. Please check your connection and try again — or type your question below.',
  'unsupported-language':
    'This language is not supported for voice on this device. Please pick another language, or type your question.',
  transcript: 'Sorry, I could not understand that. Please try again.',
  'not-supported':
    'Voice input is not supported in this browser. Please use Chrome. You can still type your question below.',
  unknown: 'Something went wrong with the microphone. Please try again.',
}

const THANK_YOU: Record<Language, string> = {
  en: 'Thank you! Please take this information to the CSC or Mamlatdar office. They will help you apply.',
  hi: 'Dhanyavaad! Yeh jaankari CSC ya Mamlatdar karyalaya le jaiye. Wahan aapki madad hogi.',
  gu: 'Aabhar! Aa mahiti CSC ke Mamlatdar kacheri e lai jajo. Tya tamne madad malse.',
}

const SENSITIVE_WARNING: Record<Language, string> = {
  en: 'Please do not say your Aadhaar number, bank details, OTP or password here. I do not need them, and I will not save them. Please ask your question again without those details.',
  hi: 'Kripya apna Aadhaar number, bank details, OTP ya password yahan na boliye. Mujhe inki zaroorat nahi hai. Apna sawal dobara poochiye.',
  gu: 'Krupaya tamaro Aadhaar number, bank details, OTP ke password ahi na kaho. Mane eni jarur nathi. Tamaro saval fari puchho.',
}

/** 12 digits in a row looks like an Aadhaar number — never store or repeat it. */
function containsSensitiveData(text: string): boolean {
  return /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/.test(text) || /\botp\b/i.test(text)
}

const EXAMPLES: { label: string; text: string }[] = [
  { label: 'Pension — Gujarati', text: 'Mara mate koi pension scheme chhe?' },
  {
    label: 'Pension — English, 68 years',
    text: 'I am 68 years old. Is there any pension scheme for me?',
  },
  { label: 'Disability certificate', text: 'I need a disability certificate' },
  { label: 'Out of scope', text: 'Book a train ticket' },
]

export default function App() {
  const [language, setLanguage] = useState<Language | null>(null)
  const [stage, setStage] = useState<VoiceStage>('idle')
  const [errorKind, setErrorKind] = useState<VoiceErrorKind | null>(null)
  const [liveTranscript, setLiveTranscript] = useState('')
  const [typedText, setTypedText] = useState('')
  const [history, setHistory] = useState<ChatTurn[]>([])
  const [profile, setProfile] = useState<UserProfile>(emptyProfile())
  const [pendingField, setPendingField] = useState<string | null>(null)
  const [awaitingConfirm, setAwaitingConfirm] = useState(false)
  const [lastResponse, setLastResponse] = useState<AssistantResponse | null>(null)
  const [lastAnswer, setLastAnswer] = useState('')
  const [slowSpeech, setSlowSpeech] = useState(false)
  const [soundOn, setSoundOn] = useState(true)
  const [helpOpen, setHelpOpen] = useState(false)

  const turnId = useRef(0)
  const lastIntentRef = useRef('')

  const nextId = () => {
    turnId.current += 1
    return turnId.current
  }

  const addTurn = (role: 'user' | 'assistant', text: string, schemeName?: string | null) => {
    setHistory((prev) => [...prev, { id: nextId(), role, text, schemeName }])
  }

  const say = (text: string, lang: Language) => {
    if (!soundOn) return
    speak(text, { language: lang, slow: slowSpeech })
  }

  const resetAll = () => {
    stopSpeaking()
    setHistory([])
    setProfile(emptyProfile())
    setPendingField(null)
    setAwaitingConfirm(false)
    setLastResponse(null)
    setLastAnswer('')
    setLiveTranscript('')
    setTypedText('')
    setErrorKind(null)
    setStage('idle')
    lastIntentRef.current = ''
  }

  // -- The core flow: one spoken/typed sentence in, one answer out. --------
  const handleTranscript = (rawText: string) => {
    if (!language) return
    const text = rawText.trim()
    if (!text) return
    setLiveTranscript('')
    setStage('processing')
    setErrorKind(null)

    // Safety first: never store or repeat sensitive numbers.
    if (containsSensitiveData(text)) {
      const warning = SENSITIVE_WARNING[language]
      addTurn('assistant', warning)
      say(warning, language)
      setStage('idle')
      return
    }

    const command = detectCommand(text)

    if (command === 'start-over') {
      resetAll()
      return
    }
    if (command === 'change-language') {
      resetAll()
      setLanguage(null)
      return
    }
    if (command === 'slowly') {
      setSlowSpeech((v) => !v)
      const msg = slowSpeech
        ? 'Okay, I will speak at normal speed now.'
        : 'Okay, I will speak slowly now.'
      addTurn('assistant', msg)
      say(msg, language)
      setStage('idle')
      return
    }
    if (command === 'repeat' && lastAnswer) {
      say(lastAnswer, language)
      setStage('idle')
      return
    }
    if (command === 'help') {
      setHelpOpen(true)
      setStage('idle')
      return
    }

    // Confirmation step: the app repeats key details and asks Yes/No.
    if (awaitingConfirm) {
      if (command === 'yes') {
        const thanks = THANK_YOU[language]
        addTurn('user', text)
        addTurn('assistant', thanks)
        setLastAnswer(thanks)
        say(thanks, language)
        setAwaitingConfirm(false)
      } else if (command === 'no') {
        const msg =
          language === 'gu'
            ? 'Theek chhe. Krupaya tamaro saval fari bolo.'
            : language === 'hi'
              ? 'Theek hai. Kripya apna sawal dobara boliye.'
              : 'Okay. Please say your question again.'
        addTurn('user', text)
        addTurn('assistant', msg)
        say(msg, language)
        setAwaitingConfirm(false)
        setLastResponse(null)
      } else {
        const msg = confirmationQuestion(language)
        addTurn('user', text)
        addTurn('assistant', msg)
        say(msg, language)
      }
      setStage('idle')
      return
    }

    // Normal question, or an answer to a follow-up (age / income / BPL).
    // A bare follow-up answer ("68") carries no keywords, so re-ask the
    // original question together with it to keep the intent.
    const effectiveText = pendingField
      ? `${lastIntentRef.current} ${text}`
      : text
    const newProfile = updateProfileFromText(profile, text)
    const response = pendingField
      ? buildResponse(effectiveText, language, newProfile)
      : answerQuestion(text, language, profile).response
    const finalProfile = pendingField
      ? newProfile
      : answerQuestion(text, language, profile).profile

    setProfile(finalProfile)
    addTurn('user', text)
    addTurn('assistant', response.answer, response.scheme_name)
    setLastResponse(response)
    setLastAnswer(response.answer)

    if (response.missing_fields.length > 0) {
      setPendingField(response.missing_fields[0])
      lastIntentRef.current = effectiveText
      setAwaitingConfirm(false)
    } else {
      setPendingField(null)
      lastIntentRef.current = ''
      setAwaitingConfirm(
        response.scheme_name !== null &&
          !response.is_generic_or_out_of_scope &&
          response.confidence >= 0.6,
      )
    }
    say(response.answer, language)
    setStage('idle')
  }

  const startListening = () => {
    if (!language) return
    if (stage === 'listening' || stage === 'processing') return
    if (!isSpeechSupported()) {
      setErrorKind('not-supported')
      setStage('error')
      return
    }
    stopSpeaking()
    setErrorKind(null)
    setLiveTranscript('')
    setStage('listening')
    listenOnce({
      language,
      silenceMs: 2000,
      onInterim: (text) => setLiveTranscript(text),
    })
      .then(({ transcript }) => {
        handleTranscript(transcript)
      })
      .catch((kind) => {
        setErrorKind(kind as VoiceErrorKind)
        setStage('error')
      })
  }

  const submitTyped = () => {
    const text = typedText.trim()
    if (!text) return
    setTypedText('')
    handleTranscript(text)
  }

  // -- Language selection screen -------------------------------------------
  if (!language) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center px-5 py-8">
        <LanguagePicker
          onSelect={(lang) => {
            resetAll()
            setLanguage(lang)
          }}
        />
        {!AI_ENABLED && (
          <p className="text-lg text-amber-700 bg-amber-50 border border-amber-300 rounded-xl px-4 py-3 mt-8 max-w-md text-center">
            {aiStatusNote()}
          </p>
        )}
      </main>
    )
  }

  // -- Main assistant screen ------------------------------------------------
  return (
    <main className="min-h-screen flex flex-col items-center px-4 py-6 max-w-2xl mx-auto w-full">
      <header className="w-full text-center mb-4">
        <h1 className="text-3xl font-bold text-slate-900">Sahayak Voice</h1>
        <p className="text-xl text-slate-600">
          Speak. Understand. Apply. · {LANGUAGE_LABELS[language]}
        </p>
        {!AI_ENABLED && (
          <p className="text-lg text-amber-700 bg-amber-50 border border-amber-300 rounded-xl px-3 py-2 mt-3">
            {aiStatusNote()}
          </p>
        )}
        {!isSpeechSupported() && (
          <p className="text-lg text-amber-700 bg-amber-50 border border-amber-300 rounded-xl px-3 py-2 mt-3">
            Voice input needs Chrome. You can still type your question below.
          </p>
        )}
      </header>

      <div className="w-full flex flex-wrap justify-center gap-3 mb-6">
        <button
          type="button"
          onClick={() => setHelpOpen(true)}
          className="px-5 rounded-xl bg-white border-2 border-slate-300 text-xl font-bold text-slate-800"
        >
          Help
        </button>
        <button
          type="button"
          onClick={() => setSoundOn((v) => !v)}
          className="px-5 rounded-xl bg-white border-2 border-slate-300 text-xl font-bold text-slate-800"
          aria-pressed={soundOn}
        >
          Sound: {soundOn ? 'On' : 'Off'}
        </button>
        <button
          type="button"
          onClick={() => setSlowSpeech((v) => !v)}
          className="px-5 rounded-xl bg-white border-2 border-slate-300 text-xl font-bold text-slate-800"
          aria-pressed={slowSpeech}
        >
          Speak slowly: {slowSpeech ? 'On' : 'Off'}
        </button>
        <button
          type="button"
          onClick={() => {
            resetAll()
            setLanguage(null)
          }}
          className="px-5 rounded-xl bg-white border-2 border-slate-300 text-xl font-bold text-slate-800"
        >
          Change language
        </button>
        <button
          type="button"
          onClick={resetAll}
          className="px-5 rounded-xl bg-white border-2 border-slate-300 text-xl font-bold text-slate-800"
        >
          Start over
        </button>
      </div>

      <MicButton stage={stage} onPress={startListening} />

      {liveTranscript && (
        <p className="w-full text-xl text-slate-700 bg-white border rounded-2xl px-4 py-3 mt-4">
          <span className="font-bold">Hearing: </span>
          {liveTranscript}
        </p>
      )}

      {stage === 'error' && errorKind && (
        <p
          role="alert"
          className="w-full text-xl font-semibold text-amber-800 bg-amber-50 border-2 border-amber-400 rounded-2xl px-4 py-3 mt-4"
        >
          {ERROR_TEXT[errorKind]}
        </p>
      )}

      {pendingField && (
        <p className="w-full text-xl text-blue-900 bg-blue-50 border border-blue-300 rounded-2xl px-4 py-3 mt-4">
          I need one more detail before I can answer. Please speak or type it.
        </p>
      )}

      <section className="w-full mt-6 flex flex-col gap-4" aria-label="Answer">
        {lastResponse && lastResponse.missing_fields.length === 0 && (
          <SchemeCard response={lastResponse} />
        )}
        <ConversationHistory turns={history} />
      </section>

      <section className="w-full mt-6" aria-label="Try an example">
        <p className="text-xl font-bold text-slate-800 mb-3">
          Try an example — tap one:
        </p>
        <div className="flex flex-col gap-3">
          {EXAMPLES.map((ex) => (
            <button
              key={ex.text}
              type="button"
              onClick={() => handleTranscript(ex.text)}
              className="text-left w-full rounded-2xl bg-white border-2 border-orange-300 px-4 py-3 text-xl text-slate-800 hover:bg-orange-50"
            >
              <span className="font-bold">{ex.label}: </span>
              {ex.text}
            </button>
          ))}
        </div>
      </section>

      <section className="w-full mt-6" aria-label="Type your question">
        <label htmlFor="typed-question" className="text-xl font-bold text-slate-800">
          Or type your question:
        </label>
        <div className="flex gap-3 mt-2">
          <input
            id="typed-question"
            type="text"
            value={typedText}
            onChange={(e) => setTypedText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submitTyped()
            }}
            placeholder="Type here, e.g. pension scheme for 68 years"
            className="flex-1 min-w-0 rounded-2xl border-2 border-slate-300 px-4 py-3 text-xl"
          />
          <button
            type="button"
            onClick={submitTyped}
            className="px-6 rounded-2xl bg-green-700 text-white text-xl font-bold"
          >
            Ask
          </button>
        </div>
      </section>

      <footer className="w-full text-center mt-8 mb-4">
        <p className="text-lg text-slate-500">
          We never ask for Aadhaar, bank details, OTP or password. Nothing you
          say is saved after this session. If an answer is not confirmed,
          please check at the CSC or Mamlatdar office.
        </p>
      </footer>

      {helpOpen && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50"
          role="dialog"
          aria-label="How to use Sahayak Voice"
        >
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 max-h-[85vh] overflow-y-auto">
            <h2 className="text-2xl font-bold text-slate-900 mb-4">
              How to use Sahayak Voice
            </h2>
            <ol className="list-decimal pl-6 flex flex-col gap-3 text-xl text-slate-800">
              <li>Choose your language: Hindi, Gujarati or English.</li>
              <li>Tap the big mic button and speak your question.</li>
              <li>Answer the simple questions it asks — age, income, BPL.</li>
              <li>Listen to the answer. It will ask: Is this correct? Say Yes or No.</li>
              <li>Say “Repeat” to hear it again, “Speak slowly” for slow speech, or “Start over” to begin again.</li>
              <li>Never say your Aadhaar number, bank details, OTP or password.</li>
            </ol>
            <button
              type="button"
              onClick={() => setHelpOpen(false)}
              className="w-full mt-6 rounded-2xl bg-orange-600 text-white text-xl font-bold py-3"
            >
              Close help
            </button>
          </div>
        </div>
      )}
    </main>
  )
}
