import type { Language, VoiceStage } from '../lib/types'
import { uiText } from '../lib/uiText'

interface Props {
  language: Language
  stage: VoiceStage
  onPress: () => void
}

export default function MicButton({ language, stage, onPress }: Props) {
  const copy = uiText[language]
  const listening = stage === 'listening'
  const busy = stage === 'processing'
  return (
    <div className="flex flex-col items-center gap-4">
      <button
        type="button"
        onClick={onPress}
        disabled={busy || listening}
        aria-label={copy[stage]}
        className={[
          'w-40 h-40 rounded-full text-white shadow-xl',
          'flex flex-col items-center justify-center',
          'focus:outline-none focus:ring-4 focus:ring-orange-300',
          'active:scale-95 transition-transform',
          listening
            ? 'bg-red-600 animate-pulse'
            : stage === 'error'
              ? 'bg-amber-600 hover:bg-amber-700'
              : 'bg-orange-600 hover:bg-orange-700',
          busy || listening ? 'cursor-wait' : 'cursor-pointer',
        ].join(' ')}
      >
        <span className="text-6xl leading-none" aria-hidden="true">
          🎤
        </span>
        <span className="text-lg font-bold mt-2 px-2 text-center leading-tight">
          {copy.mic}
        </span>
      </button>
      <p role="status" className="text-xl font-semibold text-slate-800 text-center min-h-[2rem]">
        {copy[stage]}
      </p>
      {listening && (
        <p className="text-lg text-slate-600 text-center">
          {copy.silence}
        </p>
      )}
    </div>
  )
}
