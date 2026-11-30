import { schemeLabels } from '../lib/schemeMatcher'
import type { AssistantResponse, Language } from '../lib/types'
import { uiText } from '../lib/uiText'

interface Props {
  language: Language
  response: AssistantResponse
}

/**
 * The scheme answer card. Every fact comes from the verified scheme record
 * carried in `response` — this component invents nothing. A benefit that
 * could not be verified is shown as exactly "Not confirmed".
 */
export default function SchemeCard({ language, response }: Props) {
  if (!response.scheme_name) return null
  const copy = uiText[language]
  const labels = schemeLabels(language)
  return (
    <section
      className="w-full rounded-2xl border-2 border-green-600 bg-white shadow-md p-5"
      aria-label={response.display_name ?? response.scheme_name}
    >
      <h2 className="text-2xl font-bold text-green-900 leading-snug">
        {response.display_name ?? response.scheme_name}
      </h2>
      <p className="mt-3 text-xl text-slate-800">{response.summary}</p>

      <dl className="mt-4 flex flex-col gap-4 text-xl leading-relaxed">
        <div>
          <dt className="font-bold text-slate-900">{labels.benefit}</dt>
          <dd className="text-slate-800">{response.benefit ?? 'Not confirmed'}</dd>
        </div>
        {response.scheme_eligibility && (
          <div>
            <dt className="font-bold text-slate-900">{labels.eligibility}</dt>
            <dd className="text-slate-800">{response.scheme_eligibility}</dd>
          </div>
        )}
        {response.documents && response.documents.length > 0 && (
          <div>
            <dt className="font-bold text-slate-900">{labels.documents}</dt>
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
            <dt className="font-bold text-slate-900">{copy.howToApply}</dt>
            <dd className="text-slate-800">{response.application_steps}</dd>
          </div>
        )}
        {response.where_to_apply && (
          <div>
            <dt className="font-bold text-slate-900">{labels.applyAt}</dt>
            <dd className="text-slate-800">{response.where_to_apply}</dd>
          </div>
        )}
        <div>
          <dt className="font-bold text-slate-900">{copy.fee}</dt>
          <dd className="text-slate-800">{response.fee ?? 'Not confirmed'}</dd>
        </div>
      </dl>

      {response.source && (
        <p className="text-lg text-slate-600 mt-4">
          <span lang="en">{response.source}</span>
          {response.source_link && (
            <>
              {' — '}
              <a
                className="text-blue-700 underline break-all"
                href={response.source_link}
                target="_blank"
                rel="noreferrer"
              >
                {copy.source}
              </a>
            </>
          )}
        </p>
      )}
    </section>
  )
}
