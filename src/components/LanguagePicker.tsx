import { LANGUAGE_LABELS, LANGUAGE_NAMES, type Language } from '../lib/types'

interface Props {
  onSelect: (lang: Language) => void
}

const LANGUAGES: Language[] = ['gu', 'hi', 'en']

const SUBTITLES: Record<Language, string> = {
  gu: 'તમારી ભાષા પસંદ કરો',
  hi: 'अपनी भाषा चुनें',
  en: 'Choose your language',
}

export default function LanguagePicker({ onSelect }: Props) {
  return (
    <div className="w-full max-w-md mx-auto text-center">
      <h1 className="text-2xl font-bold text-slate-900 mb-2">
        Sahayak Voice
      </h1>
      <p className="text-xl text-slate-700 mb-1">
        Speak. Understand. Apply.
      </p>
      <p className="text-xl font-semibold text-slate-800 mt-8 mb-4">
        Choose your language
      </p>
      <div className="flex flex-col gap-4">
        {LANGUAGES.map((lang) => (
          <button
            key={lang}
            type="button"
            onClick={() => onSelect(lang)}
            className="w-full min-h-[72px] rounded-2xl bg-orange-600 px-4 py-2 text-white text-2xl font-bold shadow-lg hover:bg-orange-700 focus:outline-none focus:ring-4 focus:ring-orange-300 active:scale-[0.98]"
            aria-label={`Choose ${LANGUAGE_LABELS[lang]}`}
          >
            <span lang={lang}>{LANGUAGE_NAMES[lang]}</span>
            <span className="block text-lg font-normal opacity-90">
              {LANGUAGE_LABELS[lang]} · <span lang={lang}>{SUBTITLES[lang]}</span>
            </span>
          </button>
        ))}
      </div>
      <p className="text-lg text-slate-500 mt-8">
        Speak or type to ask about government schemes in Gujarat.
      </p>
    </div>
  )
}
