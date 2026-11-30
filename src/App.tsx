import { useEffect, useRef, useState } from 'react'
import ConversationHistory from './components/ConversationHistory'
import LanguagePicker from './components/LanguagePicker'
import MicButton from './components/MicButton'
import SchemeCard from './components/SchemeCard'
import { aiStatusNote } from './lib/aiEnhancer'
import {
  answerQuestion,
  buildResponse,
  confirmationQuestion,
  isOutOfScope,
  normalize,
  normalizeDigits,
  uncertainAnswer,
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
  type FollowUpField,
  type Language,
  type UserProfile,
  type VoiceErrorKind,
  type VoiceStage,
} from './lib/types'
import { uiText } from './lib/uiText'

const COMMANDS = {
  'start-over': ['start over', 'restart', 'clear', 'shuru', 'फिर से शुरू करें', 'फिर से शुरू करो', 'ફરીથી શરૂ કરો'],
  'change-language': ['change language', 'bhasha badlo', 'भाषा बदलें', 'भाषा बदलो', 'ભાષા બદલો'],
  slowly: ['speak slowly', 'slowly', 'dhire', 'dhime', 'धीरे', 'धीरे बोलें', 'धीरे बोलो', 'ધીમે બોલો'],
  repeat: ['repeat', 'repeat that', 'again', 'phir se', 'fari', 'फिर से', 'दोहराएँ', 'दोहराएं', 'दोहराओ', 'ફરીથી', 'ફરીથી કહો'],
  help: ['help', 'madad', 'मदद', 'મદદ'],
  yes: ['yes', 'ha', 'haan', 'haa', 'sahi', 'sachu', 'હા', 'हाँ', 'हां', 'हा', 'जी हाँ'],
  no: ['no', 'naa', 'na', 'nahi', 'nathi', 'khota', 'ના', 'નથી', 'नहीं', 'नही', 'ना'],
}

function detectCommand(text: string): string | undefined {
  const phrase = normalize(text).replace(/-/g, ' ').replace(/^please | please$/g, '')
  return Object.entries(COMMANDS).find(([, variants]) => variants.includes(phrase))?.[0]
}

function containsSensitiveData(text: string): boolean {
  const digits = normalizeDigits(text)
  const words = normalize(text)
  return /\b(?:\d[\s,.-]*){12}\b/.test(digits)
    || /^(?:\s*\d){8,}\s*$/.test(digits)
    || /\b[a-z]{4}0[a-z0-9]{6}\b/i.test(digits)
    || /(?:^| )(?:otp|password|passcode|bank pin|ओटीपी|ओ टी पी|पासवर्ड|ઓટીપી|ઓ ટી પી|પાસવર્ડ)(?: |$)/.test(words)
    || /(?:^| )(?:aadhaar number|aadhar number|bank account|account number|ifsc|आधार नंबर|खाता संख्या|આધાર નંબર|ખાતા નંબર)(?: |$)/.test(words)
    || (/\d/.test(digits) && /aadhaar|aadhar|account|ifsc|bank details|debit card|credit card|आधार|खाता|આધાર|ખાતા/.test(words))
}

const EXAMPLES: Record<Language, string[]> = {
  en: ['Mara mate koi pension scheme chhe?', 'I am 68 years old. Is there any pension scheme for me?', 'I need a disability certificate', 'Book a train ticket'],
  hi: ['मेरे लिए कोई पेंशन योजना है?', 'मेरी उम्र 68 साल है। क्या मुझे पेंशन मिलेगी?', 'मुझे दिव्यांगता प्रमाणपत्र चाहिए।', 'ट्रेन टिकट बुक करें।'],
  gu: ['મારા માટે કોઈ પેન્શન યોજના છે?', 'હું 68 વર્ષનો છું. શું મને પેન્શન મળશે?', 'મારે દિવ્યાંગતાનું પ્રમાણપત્ર જોઈએ છે.', 'ટ્રેનની ટિકિટ બુક કરો.'],
}

const UNSURE = ['not sure', 'i don t know', 'don t know', 'pata nahi', 'पता नहीं', 'खबर नहीं', 'ખબર નથી', 'મને ખબર નથી']

export default function App() {
  const [language, setLanguage] = useState<Language | null>(null)
  const [stage, setStage] = useState<VoiceStage>('idle')
  const [errorKind, setErrorKind] = useState<VoiceErrorKind | null>(null)
  const [history, setHistory] = useState<ChatTurn[]>([])
  const [profile, setProfile] = useState<UserProfile>(emptyProfile())
  const [pendingField, setPendingField] = useState<FollowUpField | null>(null)
  const [awaitingConfirm, setAwaitingConfirm] = useState(false)
  const [lastResponse, setLastResponse] = useState<AssistantResponse | null>(null)
  const [lastAnswer, setLastAnswer] = useState('')
  const [slowSpeech, setSlowSpeech] = useState(false)
  const [soundOn, setSoundOn] = useState(true)
  const [helpOpen, setHelpOpen] = useState(false)

  const turnId = useRef(0)
  const lastIntentRef = useRef('')
  const recording = useRef<AbortController | null>(null)
  const questionInput = useRef<HTMLInputElement>(null)
  const copy = uiText[language ?? 'en']

  useEffect(() => {
    document.documentElement.lang = language ?? 'en'
  }, [language])

  const cancelRecording = () => {
    const controller = recording.current
    recording.current = null
    controller?.abort()
  }

  const nextId = () => {
    turnId.current += 1
    return turnId.current
  }

  const addTurn = (role: 'user' | 'assistant', text: string, schemeName?: string | null) => {
    const id = nextId()
    setHistory((prev) => [...prev, { id, role, text, schemeName }])
  }

  const say = (text: string, lang: Language, slow = slowSpeech) => {
    if (!soundOn) return
    speak(text, { language: lang, slow })
  }

  const resetAll = () => {
    cancelRecording()
    stopSpeaking()
    setHistory([])
    setProfile(emptyProfile())
    setPendingField(null)
    setAwaitingConfirm(false)
    setLastResponse(null)
    setLastAnswer('')
    if (questionInput.current) questionInput.current.value = ''
    setHelpOpen(false)
    setErrorKind(null)
    setStage('idle')
    lastIntentRef.current = ''
  }

  // -- The core flow: one spoken/typed sentence in, one answer out. --------
  const handleTranscript = (rawText: string, confidence = 1, newQuestion = false) => {
    if (!language) return
    const text = rawText.trim()
    if (!text) return
    cancelRecording()
    setStage('idle')
    setErrorKind(null)

    if (containsSensitiveData(text)) {
      addTurn('assistant', copy.sensitive)
      say(copy.sensitive, language)
      return
    }

    if (confidence < 0.6) {
      const message = uncertainAnswer(language)
      addTurn('assistant', message)
      say(message, language)
      return
    }

    const command = newQuestion ? undefined : detectCommand(text)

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
      setSlowSpeech(true)
      addTurn('assistant', copy.slower)
      say(copy.slower, language, true)
      return
    }
    if (command === 'repeat') {
      const message = lastAnswer || copy.noAnswer
      if (!lastAnswer) addTurn('assistant', message)
      const prompt = awaitingConfirm ? '\n' + confirmationQuestion(language) : ''
      say(message + prompt, language)
      return
    }
    if (command === 'help') {
      setHelpOpen(true)
      say(copy.helpSteps.join('\n'), language)
      return
    }

    if (awaitingConfirm && !newQuestion && !isOutOfScope(text)) {
      if (command === 'yes') {
        addTurn('user', text)
        addTurn('assistant', copy.thanks)
        say(copy.thanks, language)
        setAwaitingConfirm(false)
      } else if (command === 'no') {
        addTurn('user', text)
        addTurn('assistant', copy.retry)
        say(copy.retry, language)
        setAwaitingConfirm(false)
        setLastResponse(null)
        setLastAnswer(copy.retry)
        setProfile(emptyProfile())
      } else {
        const msg = confirmationQuestion(language)
        addTurn('user', text)
        addTurn('assistant', msg)
        say(msg, language)
      }
      return
    }

    const field = newQuestion || isOutOfScope(text) ? null : pendingField
    if (field && UNSURE.includes(normalize(text))) {
      const message = uncertainAnswer(language)
      setPendingField(null)
      setLastResponse(null)
      setLastAnswer(message)
      lastIntentRef.current = ''
      addTurn('user', text)
      addTurn('assistant', message)
      say(message, language)
      return
    }
    const intent = field ? lastIntentRef.current : text
    const next = field
      ? updateProfileFromText(profile, text, field)
      : profile
    const result = field
      ? { response: buildResponse(intent, language, next), profile: next }
      : answerQuestion(intent, language, next)
    const { response } = result
    const followUp = response.missing_fields[0] ?? null
    const shouldConfirm = !followUp && response.scheme_name !== null && !response.needs_human_help
    const spoken = shouldConfirm ? response.answer + '\n' + confirmationQuestion(language) : response.answer

    setProfile(result.profile)
    addTurn('user', text)
    addTurn('assistant', response.summary, response.display_name)
    setLastResponse(response)
    setLastAnswer(response.answer)
    setPendingField(followUp)
    lastIntentRef.current = followUp ? intent : ''
    setAwaitingConfirm(shouldConfirm)
    say(spoken, language)
  }

  const startListening = () => {
    if (!language) return
    if (recording.current) return
    if (!isSpeechSupported()) {
      setErrorKind('not-supported')
      setStage('error')
      return
    }
    stopSpeaking()
    setErrorKind(null)
    setStage('listening')
    const controller = new AbortController()
    recording.current = controller
    listenOnce({
      language,
      silenceMs: 2000,
      signal: controller.signal,
    })
      .then(({ transcript, confidence }) => {
        if (recording.current !== controller) return
        setStage('processing')
        window.setTimeout(() => {
          if (recording.current !== controller) return
          recording.current = null
          handleTranscript(transcript, confidence)
        }, 120)
      })
      .catch((kind) => {
        if (recording.current !== controller) return
        recording.current = null
        setErrorKind(kind as VoiceErrorKind)
        setStage('error')
      })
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
        <p lang="en" className="text-lg text-amber-700 bg-amber-50 border border-amber-300 rounded-xl px-4 py-3 mt-8 max-w-md text-center">
          {aiStatusNote()}
        </p>
      </main>
    )
  }

  // -- Main assistant screen ------------------------------------------------
  return (
    <main className="min-h-screen flex flex-col items-center px-4 py-6 max-w-2xl mx-auto w-full">
      <header className="w-full text-center mb-4">
        <h1 lang="en" className="text-3xl font-bold text-slate-900">Sahayak Voice</h1>
        <p lang="en" className="text-xl text-slate-600">
          Speak. Understand. Apply. · {LANGUAGE_LABELS[language]}
        </p>
        <p lang="en" className="text-lg text-amber-700 bg-amber-50 border border-amber-300 rounded-xl px-3 py-2 mt-3">
          {aiStatusNote()}
        </p>
        {!isSpeechSupported() && (
          <p className="text-lg text-amber-700 bg-amber-50 border border-amber-300 rounded-xl px-3 py-2 mt-3">
            {copy.errors['not-supported']}
          </p>
        )}
      </header>

      <div className="w-full flex flex-wrap justify-center gap-3 mb-6">
        <button
          type="button"
          onClick={() => setHelpOpen(true)}
          className="px-5 rounded-xl bg-white border-2 border-slate-300 text-xl font-bold text-slate-800"
        >
          {copy.help}
        </button>
        <button
          type="button"
          onClick={() => {
            if (soundOn) stopSpeaking()
            setSoundOn(!soundOn)
          }}
          className="px-5 rounded-xl bg-white border-2 border-slate-300 text-xl font-bold text-slate-800"
          aria-pressed={soundOn}
        >
          {copy.sound} · {soundOn ? copy.on : copy.off}
        </button>
        <button
          type="button"
          onClick={() => setSlowSpeech((v) => !v)}
          className="px-5 rounded-xl bg-white border-2 border-slate-300 text-xl font-bold text-slate-800"
          aria-pressed={slowSpeech}
        >
          {copy.slowly} · {slowSpeech ? copy.on : copy.off}
        </button>
        <button
          type="button"
          onClick={() => {
            resetAll()
            setLanguage(null)
          }}
          className="px-5 rounded-xl bg-white border-2 border-slate-300 text-xl font-bold text-slate-800"
        >
          {copy.changeLanguage}
        </button>
        <button
          type="button"
          onClick={resetAll}
          className="px-5 rounded-xl bg-white border-2 border-slate-300 text-xl font-bold text-slate-800"
        >
          {copy.startOver}
        </button>
      </div>

      <MicButton language={language} stage={stage} onPress={startListening} />

      {stage === 'error' && errorKind && (
        <p
          role="alert"
          className="w-full text-xl font-semibold text-amber-800 bg-amber-50 border-2 border-amber-400 rounded-2xl px-4 py-3 mt-4"
        >
          {copy.errors[errorKind]}
        </p>
      )}

      <section className="w-full mt-6 flex flex-col gap-4" aria-label={copy.history}>
        {lastResponse && lastResponse.missing_fields.length === 0 && (
          <SchemeCard language={language} response={lastResponse} />
        )}
        {(awaitingConfirm || pendingField === 'yearly_income_or_bpl') && (
          <div className="w-full text-xl text-blue-900 bg-blue-50 border border-blue-300 rounded-2xl px-4 py-3">
            <p>{awaitingConfirm ? confirmationQuestion(language) : lastResponse?.answer}</p>
            <div className="flex gap-3 mt-3">
              {[copy.yes, copy.no].map((label) => (
                <button
                  key={label}
                  type="button"
                  className="flex-1 rounded-xl bg-white border-2 border-blue-300 px-4 py-2 font-bold"
                  onClick={() => handleTranscript(label)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
        {pendingField && pendingField !== 'yearly_income_or_bpl' && (
          <p className="w-full text-xl text-blue-900 bg-blue-50 border border-blue-300 rounded-2xl px-4 py-3">
            {copy.prompt}
          </p>
        )}
        <ConversationHistory language={language} turns={history} />
      </section>

      <section className="w-full mt-6" aria-label={copy.examples}>
        <p className="text-xl font-bold text-slate-800 mb-3">
          {copy.examples}
        </p>
        <div className="flex flex-col gap-3">
          {EXAMPLES[language].map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => handleTranscript(example, 1, true)}
              className="text-left w-full rounded-2xl bg-white border-2 border-orange-300 px-4 py-3 text-xl text-slate-800 hover:bg-orange-50"
            >
              {example}
            </button>
          ))}
        </div>
      </section>

      <section className="w-full mt-6" aria-label={copy.typeQuestion}>
        <label htmlFor="typed-question" className="text-xl font-bold text-slate-800">
          {copy.typeQuestion}
        </label>
        <form className="flex gap-3 mt-2" onSubmit={(event) => {
          event.preventDefault()
          const input = questionInput.current
          if (!input) return
          const text = input.value
          input.value = ''
          handleTranscript(text)
        }}>
          <input
            id="typed-question"
            type="text"
            ref={questionInput}
            autoComplete="off"
            maxLength={500}
            placeholder={copy.placeholder}
            className="flex-1 min-w-0 rounded-2xl border-2 border-slate-300 px-4 py-3 text-xl"
          />
          <button
            type="submit"
            className="px-6 rounded-2xl bg-green-700 text-white text-xl font-bold"
          >
            {copy.ask}
          </button>
        </form>
      </section>

      <footer className="w-full text-center mt-8 mb-4">
        <p className="text-lg text-slate-500">
          {copy.privacy}
        </p>
      </footer>

      {helpOpen && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50"
          role="dialog"
          aria-label={copy.helpTitle}
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 max-h-[85vh] overflow-y-auto">
            <h2 className="text-2xl font-bold text-slate-900 mb-4">
              {copy.helpTitle}
            </h2>
            <ol className="list-decimal pl-6 flex flex-col gap-3 text-xl text-slate-800">
              {copy.helpSteps.map((step) => <li key={step}>{step}</li>)}
              <li>{copy.privacy}</li>
            </ol>
            <button
              type="button"
              onClick={() => setHelpOpen(false)}
              className="w-full mt-6 rounded-2xl bg-orange-600 text-white text-xl font-bold py-3"
            >
              {copy.closeHelp}
            </button>
          </div>
        </div>
      )}
    </main>
  )
}
