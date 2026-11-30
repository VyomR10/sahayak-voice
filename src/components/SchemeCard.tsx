import type { AssistantResponse } from '../lib/types'

interface Props {
  response: AssistantResponse
}

/**
 * The scheme answer card. Every fact comes from the verified scheme record
 * carried in `response` — this component invents nothing. A benefit that
 * could not be verified is shown as exactly "Not confirmed".
 */
export default function SchemeCard({ response }: Props) {
  if (!response.scheme_name) return null
  return (
    <section
      className="w-full rounded-2xl border-2 border-green-600 bg-white shadow-md p-5"
      aria-label="Scheme details"
    >
      <h2 className="text-2xl font-bold text-green-900 leading-snug">
        {response.scheme_name}
      </h2>

      <dl className="mt-4 flex flex-col gap-4 text-xl leading-relaxed">
        <div>
          <dt className="font-bold text-slate-900">Benefit</dt>
          <dd className="text-slate-800">{benefitFromAnswer(response.answer)}</dd>
        </div>
        {response.scheme_eligibility && (
          <div>
            <dt className="font-bold text-slate-900">Who can apply</dt>
            <dd className="text-slate-800">{response.scheme_eligibility}</dd>
          </div>
        )}
        {response.documents && response.documents.length > 0 && (
          <div>
            <dt className="font-bold text-slate-900">Documents needed</dt>
            <dd>
              <ul className="list-disc pl-6 text-slate-800">
                {response.documents.map((doc) => (
                  <li key={doc}>{doc}</li>
                ))}
              </ul>
            </dd>
          </div>
        )}
        {response.application_steps && (
          <div>
            <dt className="font-bold text-slate-900">How to apply</dt>
            <dd className="text-slate-800">{response.application_steps}</dd>
          </div>
        )}
        {response.where_to_apply && (
          <div>
            <dt className="font-bold text-slate-900">Where to apply</dt>
            <dd className="text-slate-800">{response.where_to_apply}</dd>
          </div>
        )}
        <div>
          <dt className="font-bold text-slate-900">Fee</dt>
          <dd className="text-slate-800">{response.fee ?? 'Not confirmed'}</dd>
        </div>
      </dl>

      {response.source && (
        <p className="text-lg text-slate-600 mt-4">
          Source: {response.source}
          {response.source_link && (
            <>
              {' — '}
              <a
                className="text-blue-700 underline break-all"
                href={response.source_link}
                target="_blank"
                rel="noreferrer"
              >
                Official page
              </a>
            </>
          )}
        </p>
      )}
      {response.confidence < 0.6 && (
        <p className="text-xl font-bold text-amber-700 mt-4">
          I am not fully sure about this. Please confirm at the CSC or
          Mamlatdar office before you apply.
        </p>
      )}
    </section>
  )
}

// The matcher writes "Benefit: <value>." into the spoken answer. Read that
// value back out; a value starting with "Not confirmed" stays exactly that.
function benefitFromAnswer(answer: string): string {
  const marker = 'Benefit: '
  const start = answer.indexOf(marker)
  if (start === -1) return 'Not confirmed'
  const rest = answer.slice(start + marker.length)
  const end = rest.indexOf('.')
  const benefit = (end === -1 ? rest : rest.slice(0, end)).trim()
  if (!benefit) return 'Not confirmed'
  if (benefit.toLowerCase().startsWith('not confirmed')) {
    return 'Not confirmed'
  }
  return benefit
}
