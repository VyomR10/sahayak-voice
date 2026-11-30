import { LANGUAGE_LABELS, LANGUAGE_NAMES, type Language } from '../lib/types'

interface Props {
  onSelect: (lang: Language) => void
}

const LANGUAGES: Language[] = ['gu', 'hi', 'en']

const SUBTITLES: Record<Language, string> = {
  gu: 'Tamari bhasha pasand karo',
  hi: 'Apni bhasha chunein',
  en: 'Choose your language',
}

export default function LanguagePicker({ onSelect }: Props) {
  return (
    <div className="w-full max-w-md mx-auto text-center">
      <p className="text-2xl font-bold text-slate-900 mb-2">
        Sahayak Voice
      </p>
      <p className="text-xl text-slate-700 mb-1">
        Speak. Understand. Apply.
      </p>
      <p className="text-xl text-slate-600 mb-8">
        Sarkari yojanaon ki jaankari, ab awaaz se.
      </p>
      <p className="text-xl font-semibold text-slate-800 mb-4">
        Choose your language
      </p>
      <div className="flex flex-col gap-4">
        {LANGUAGES.map((lang) => (
          <button
            key={lang}
            type="button"
            onClick={() => onSelect(lang)}
            className="w-full min-h-[72px] rounded-2xl bg-orange-600 text-white text-2xl font-bold shadow-lg hover:bg-orange-700 focus:outline-none focus:ring-4 focus:ring-orange-300 active:scale-[0.98]"
            aria-label={`Choose ${LANGUAGE_LABELS[lang]}`}
          >
            {LANGUAGE_NAMES[lang]}
            <span className="block text-lg font-normal opacity-90">
              {LANGUAGE_LABELS[lang]} · {SUBTITLES[lang]}
            </span>
          </button>
        ))}
      </div>
      <p className="text-lg text-slate-500 mt-8">
        For senior citizens and low-literacy users in Gujarat.
        No typing. No forms. Just speak.
      </p>
    </div>
  )
}
