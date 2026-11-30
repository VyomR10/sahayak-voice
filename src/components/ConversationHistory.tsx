import type { ChatTurn, Language } from '../lib/types'
import { uiText } from '../lib/uiText'

interface Props {
  language: Language
  turns: ChatTurn[]
}

/**
 * Conversation history, newest at the bottom. User turns on the right,
 * assistant turns on the left, in large text so an elderly user can read
 * back what was said without scrolling through small print.
 */
export default function ConversationHistory({ language, turns }: Props) {
  const copy = uiText[language]
  if (turns.length === 0) {
    return (
      <p className="text-xl text-slate-500 text-center py-4">
        {copy.emptyHistory}
      </p>
    )
  }
  return (
    <ol className="flex flex-col gap-3" aria-label={copy.history} aria-live="polite" aria-relevant="additions">
      {turns.map((turn) => (
        <li
          key={turn.id}
          className={
            turn.role === 'user'
              ? 'self-end max-w-[90%] rounded-2xl rounded-br-sm bg-orange-100 px-4 py-3'
              : 'self-start max-w-[95%] rounded-2xl rounded-bl-sm bg-green-50 border border-green-200 px-4 py-3'
          }
        >
          <p className="text-base font-bold text-slate-500 mb-1">
            {turn.role === 'user' ? copy.you : 'Sahayak Voice'}
          </p>
          <p className="text-xl leading-relaxed text-slate-900 whitespace-pre-line break-words">{turn.text}</p>
          {turn.schemeName && (
            <p className="text-lg font-semibold text-green-800 mt-2">
              {turn.schemeName}
            </p>
          )}
        </li>
      ))}
    </ol>
  )
}
