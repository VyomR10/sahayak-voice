import type { VoiceStage } from '../lib/types'

interface Props {
  stage: VoiceStage
  onPress: () => void
}

const LABELS: Record<VoiceStage, string> = {
  idle: 'Tap to speak',
  listening: 'Listening… speak now',
  processing: 'Processing… please wait',
  error: 'Tap to try again',
}

export default function MicButton({ stage, onPress }: Props) {
  const listening = stage === 'listening'
  const busy = stage === 'processing'
  return (
    <div className="flex flex-col items-center gap-4">
      <button
        type="button"
        onClick={onPress}
        disabled={busy}
        aria-label={LABELS[stage]}
        aria-live="polite"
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
          busy ? 'opacity-70 cursor-wait' : 'cursor-pointer',
        ].join(' ')}
      >
        <span className="text-6xl leading-none" aria-hidden="true">
          🎤
        </span>
        <span className="text-lg font-bold mt-2 px-2 text-center leading-tight">
          {listening ? 'Listening…' : 'Mic'}
        </span>
      </button>
      <p className="text-xl font-semibold text-slate-800 text-center min-h-[2rem]">
        {LABELS[stage]}
      </p>
      {listening && (
        <p className="text-lg text-slate-600 text-center">
          Speak now. I will stop after 2 seconds of silence.
        </p>
      )}
    </div>
  )
}
