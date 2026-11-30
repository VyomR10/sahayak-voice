import type { ChatTurn } from '../lib/types'

interface Props {
  turns: ChatTurn[]
}

/**
 * Conversation history, newest at the bottom. User turns on the right,
 * assistant turns on the left, in large text so an elderly user can read
 * back what was said without scrolling through small print.
 */
export default function ConversationHistory({ turns }: Props) {
  if (turns.length === 0) {
    return (
      <p className="text-xl text-slate-500 text-center py-4">
        Your conversation will appear here.
      </p>
    )
  }
  return (
    <ol className="flex flex-col gap-3" aria-label="Conversation history">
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
            {turn.role === 'user' ? 'You said' : 'Sahayak Voice'}
          </p>
          <p className="text-xl leading-relaxed text-slate-900">{turn.text}</p>
          {turn.schemeName && (
            <p className="text-lg font-semibold text-green-800 mt-2">
              Scheme: {turn.schemeName}
            </p>
          )}
        </li>
      ))}
    </ol>
  )
}
