// Sahayak Voice test — runs the real schemeMatcher in Node (no browser).
// Bundles src/lib/schemeMatcher.ts with esbuild, then checks the 3 README
// scenarios plus the "never invent a scheme" guard. Exit 0 = all pass.
import { build } from 'esbuild'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const outDir = await mkdtemp(join(tmpdir(), 'sahayak-test-'))
const outFile = join(outDir, 'matcher.mjs')
await build({
  entryPoints: ['src/lib/schemeMatcher.ts'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: outFile,
  logLevel: 'silent',
})
const { answerQuestion, buildResponse, updateProfileFromText } = await import(pathToFileURL(outFile).href)

let passed = 0
let failed = 0
function check(name, ok, detail = '') {
  if (ok) {
    passed += 1
    console.log(`PASS  ${name}`)
  } else {
    failed += 1
    console.log(`FAIL  ${name} ${detail}`)
  }
}

const ALLOWED = new Set([
  'Niradhar Vruddh Pension Yojana (Gujarat state old-age pension)',
  'Indira Gandhi National Old Age Pension Scheme (IGNOAPS / Vay Vandana)',
  'Ganga Swarupa Yojana (Gujarat widow pension)',
  'Indira Gandhi National Disability Pension Scheme (IGNDPS)',
  'National Family Benefit Scheme (NFBS) — Sankat Mochan',
])

// Scenario 1 — 68-year-old pension question in Gujarati, full flow.
const q1 = 'Mara mate koi pension scheme chhe?'
const step1 = answerQuestion(q1, 'gu')
check(
  '1a pension asks for age first',
  step1.response.missing_fields.includes('age') &&
    (step1.response.scheme_name ?? '').includes('Niradhar'),
  JSON.stringify(step1.response),
)
const step2Profile = updateProfileFromText(step1.profile, '૬૮', 'age')
const step2 = { profile: step2Profile, response: buildResponse(q1, 'gu', step2Profile) }
check(
  '1b age 68 recorded, then asks income/BPL',
  step2.profile.age === 68 &&
    step2.response.missing_fields.includes('yearly_income_or_bpl'),
  JSON.stringify(step2.response),
)
const step3Profile = updateProfileFromText(step2.profile, 'હા', 'yearly_income_or_bpl')
const step3 = { response: buildResponse(q1, 'gu', step3Profile) }
check(
  '1c BPL pension answer names Niradhar Vruddh Pension',
  (step3.response.scheme_name ?? '').includes('Niradhar'),
  JSON.stringify(step3.response),
)
check(
  '1d pension benefit quotes Rs. 1,000 / Rs. 1,250',
  step3.response.benefit?.includes('1,000') &&
    step3.response.benefit.includes('1,250'),
  step3.response.answer,
)
check(
  '1e pension confidence is 0.6 or higher',
  step3.response.confidence >= 0.6,
  String(step3.response.confidence),
)
check(
  '1f pension answer lists documents and Mamlatdar',
  (step3.response.documents ?? []).length > 0 &&
    (step3.response.where_to_apply ?? '').includes('મામલતદાર'),
  JSON.stringify(step3.response.documents),
)

// Scenario 2 — disability certificate.
const d = answerQuestion('I need a disability certificate', 'en')
check(
  '2a disability matches IGNDPS',
  (d.response.scheme_name ?? '').includes('Disability'),
  JSON.stringify(d.response),
)
check(
  '2b disability amount is Not confirmed, never invented',
  d.response.benefit === 'Not confirmed',
  d.response.answer,
)
check(
  '2c disability eligibility mentions 80% and BPL',
  (d.response.scheme_eligibility ?? '').includes('80%') &&
    (d.response.scheme_eligibility ?? '').includes('BPL'),
  d.response.scheme_eligibility ?? '',
)

// Scenario 3 — out of scope (train ticket).
const o = answerQuestion('Book a train ticket', 'en')
check(
  '3a train ticket is out of scope',
  o.response.is_generic_or_out_of_scope === true &&
    o.response.scheme_name === null,
  JSON.stringify(o.response),
)
check(
  '3b out of scope guides to a human',
  o.response.needs_human_help === true &&
    o.response.answer.toLowerCase().includes('csc'),
  o.response.answer,
)

// Guard — every named scheme must be one of the 5 verified schemes.
for (const r of [step1.response, step3.response, d.response]) {
  if (r.scheme_name) {
    check(
      `guard scheme is verified: ${r.scheme_name.slice(0, 30)}…`,
      ALLOWED.has(r.scheme_name),
      r.scheme_name,
    )
  }
}

console.log(`\n${passed} passed, ${failed} failed`)
await writeFile(join(outDir, 'done.txt'), 'ok')
process.exit(failed === 0 ? 0 : 1)
