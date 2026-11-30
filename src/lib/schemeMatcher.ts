// Local scheme matcher — the brain of the no-key build.
// It scores the user's spoken (or typed) words against ONLY the 5 verified
// Gujarat schemes in src/data/schemes.json. It never invents a scheme, a fee
// or an eligibility rule: anything unverified is returned as "Not confirmed".
// Pure logic, no DOM — unit-tested by scripts/test-matcher.mjs.

import schemesData from '../data/schemes.json'
import {
  emptyProfile,
  type AssistantResponse,
  type FollowUpField,
  type Language,
  type Scheme,
  type SchemeData,
  type UserProfile,
} from './types'

const DATA = schemesData as unknown as SchemeData
export const SCHEMES: Scheme[] = DATA.schemes

// ---------------------------------------------------------------------------
// Normalisation: lower-case, fold Gujarati + Devanagari digits to 0-9,
// strip punctuation. This lets "૬૮" and "68" and "६८" all mean 68.
// ---------------------------------------------------------------------------
const GUJARATI_DIGITS: Record<string, string> = {
  '૦': '0', '૧': '1', '૨': '2', '૩': '3', '૪': '4',
  '૫': '5', '૬': '6', '૭': '7', '૮': '8', '૯': '9',
}
const DEVANAGARI_DIGITS: Record<string, string> = {
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
  '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
}

export function normalizeDigits(text: string): string {
  let out = ''
  for (const ch of text) {
    out += GUJARATI_DIGITS[ch] ?? DEVANAGARI_DIGITS[ch] ?? ch
  }
  return out
}

export function normalize(text: string): string {
  return normalizeDigits(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const NUMBER_WORDS: Record<string, number> = {
  'અડસઠ': 68, 'अड़सठ': 68,
  'સાઠ': 60, 'સિત્તેર': 70, 'એંસી': 80, 'साठ': 60, 'सत्तर': 70, 'अस्सी': 80,
}

function containsPhrase(text: string, phrase: string): boolean {
  return (' ' + text + ' ').includes(' ' + phrase + ' ')
}

// ---------------------------------------------------------------------------
// Out-of-scope topics: things Sahayak Voice must never pretend to answer.
// ---------------------------------------------------------------------------
const OUT_OF_SCOPE: string[] = [
  'train ticket', 'railway ticket', 'book a train', 'train booking',
  'flight', 'air ticket', 'hotel', 'movie ticket', 'recharge',
  'food order', 'pizza', 'cricket score', 'weather', 'news',
  'train', 'ticket', 'bus ticket', 'taxi', 'cab book',
  'ટ્રેનની ટિકિટ', 'ટ્રેન ટિકિટ', 'ट्रेन टिकट', 'रेल टिकट',
]

export function isOutOfScope(text: string): boolean {
  const t = normalize(text)
  return OUT_OF_SCOPE.some((phrase) => containsPhrase(t, phrase))
}

// ---------------------------------------------------------------------------
// Keyword scoring. Each scheme has English keywords, transliterated
// Hindi/Gujarati keywords, and Gujarati-script keywords.
// ---------------------------------------------------------------------------
interface SchemeKeywords {
  name: string
  keywords: string[]
}

const KEYWORDS: SchemeKeywords[] = [
  {
    name: 'Niradhar Vruddh Pension Yojana (Gujarat state old-age pension)',
    keywords: [
      'pension', 'old age', 'old-age', 'elderly', 'senior citizen', 'senior',
      'vruddh', 'vriddh', 'niradhar', 'budhapa', 'budhape',
      'retirement', 'aged', 'old person',
      'પેન્શન', 'પેંશન', 'વૃદ્ધ', 'વૃદ્ધાવસ્થા', 'નિરાધાર',
      'पेंशन', 'वृद्ध', 'निराधार',
    ],
  },
  {
    name: 'Indira Gandhi National Old Age Pension Scheme (IGNOAPS / Vay Vandana)',
    keywords: [
      'ignoaps', 'vay vandana', 'national old age', 'bpl pension',
      'old age pension', 'pension', 'elderly',
      'પેન્શન', 'વય વંદના', 'पेंशन',
    ],
  },
  {
    name: 'Ganga Swarupa Yojana (Gujarat widow pension)',
    keywords: [
      'widow', 'vidhwa', 'vidhva', 'ganga swarupa', 'ganga swaroopa',
      'husband died', 'husband passed', 'widow pension',
      'વિધવા', 'ગંગા સ્વરૂપા', 'विधवा', 'गंगा स्वरूपा',
    ],
  },
  {
    name: 'Indira Gandhi National Disability Pension Scheme (IGNDPS)',
    keywords: [
      'disability', 'disabled', 'divyang', 'viklang', 'vikalaang',
      'handicap', 'ig ndps', 'igndps', 'disability pension',
      'disability certificate', 'disability benefits',
      'દિવ્યાંગ', 'વિકલાંગ', 'દિવ્યાંગતા', 'દિવ્યાંગતાનું', 'દિવ્યાંગનું',
      'દિવ્યાંગતાનો દાખલો', 'दिव्यांग', 'विकलांग', 'दिव्यांगता', 'विकलांगता',
    ],
  },
  {
    name: 'National Family Benefit Scheme (NFBS) — Sankat Mochan',
    keywords: [
      'family benefit', 'sankat mochan', 'sankatmochan', 'nfbs',
      'breadwinner', 'bread winner', 'main earning member died',
      'earning member died', 'death benefit', 'family help after death',
      'સંકટ મોચન', 'કમાઉ સભ્યનું અવસાન', 'संकट मोचन', 'कमाने वाले की मृत्यु',
    ],
  },
]

function scoreScheme(text: string, schemeName: string, profile: UserProfile): number {
  const entry = KEYWORDS.find((k) => k.name === schemeName)
  if (!entry) return 0
  let score = 0
  for (const kw of entry.keywords) {
    if (containsPhrase(text, kw)) score += kw.includes(' ') ? 3 : 2
  }
  if (score === 0) return 0
  // Profile bonuses — only from what the user actually told us.
  if (schemeName.includes('Vruddh') || schemeName.includes('IGNOAPS')) {
    if (profile.age !== null && profile.age >= 60) score += 3
    if (profile.isBpl === true) score += 2
  }
  if (schemeName.includes('Ganga Swarupa') && profile.isWidow) score += 4
  if (schemeName.includes('Disability') && profile.hasDisability) score += 4
  if (schemeName.includes('Family Benefit') && profile.breadwinnerDied) score += 4
  return score
}

export interface ScoredScheme {
  scheme: Scheme
  score: number
}

export function scoreSchemes(text: string, profile: UserProfile): ScoredScheme[] {
  const t = normalize(text)
  return SCHEMES.map((scheme) => ({
    scheme,
    score: scoreScheme(t, scheme.scheme_name, profile),
  })).sort((a, b) => b.score - a.score)
}

/** A benefit that starts with "Not confirmed" must never be quoted as a fact. */
export function displayBenefit(scheme: Scheme): string {
  if (scheme.benefit.trim().toLowerCase().startsWith('not confirmed')) {
    return 'Not confirmed'
  }
  return scheme.benefit.replace(/ \(amount raised from .*$/, '')
}

export function displayDocuments(scheme: Scheme): string[] {
  if (
    scheme.documents.length === 1 &&
    scheme.documents[0].toLowerCase().startsWith('not confirmed')
  ) {
    return ['Not confirmed — please ask at the Mamlatdar office.']
  }
  return scheme.documents
}

// ---------------------------------------------------------------------------
// Extracting facts from what the user said (age, income, BPL, life events).
// ---------------------------------------------------------------------------
export function extractAge(text: string): number | null {
  const t = normalize(text).replace(/-/g, ' ')
  const number = t.match(/^(\d{1,3})$/)
    ?? t.match(/(?:^| )(\d{1,3}) (?:years?|saal|varas|varsh|વર્ષની|વર્ષનો|વર્ષ|વરસ|साल|वर्ष)(?: |$)/)
    ?? t.match(/(?:^| )(?:age|aged|i am|i m|umar|ઉંમર|ઉમર|उम्र|उमर) (?:is |છે |है )?(\d{1,3})(?: |$)/)
  if (number && Number(number[1]) >= 1 && Number(number[1]) <= 120) return Number(number[1])

  const tens: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 }
  const units = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']
  const words = t.match(/(?:^| )(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?: (one|two|three|four|five|six|seven|eight|nine))?(?= years?(?: |$)|$)/)
  if (words) return tens[words[1]] + units.indexOf(words[2] ?? '')

  for (const [word, value] of Object.entries(NUMBER_WORDS)) {
    if (containsPhrase(t, word)) return value
  }
  return null
}

export function extractIncome(text: string): number | null {
  const t = normalizeDigits(text).toLowerCase().replace(/,/g, '')
  const lakh = t.match(/(\d+(?:\.\d+)?)\s*(?:lakh|lac|લાખ|लाख)/)
  if (lakh) return Math.round(Number(lakh[1]) * 100000)
  const thousand = t.match(/(\d+(?:\.\d+)?)\s*(?:thousand|hazaa?r|હજાર|हज़ार|हजार)/)
  if (thousand) return Math.round(Number(thousand[1]) * 1000)
  const plain = t.match(/(?:^|\D)(\d{4,7})(?!\d)/)
  if (plain) return Number(plain[1])
  if (t.trim() === '0') return 0
  return null
}

export function extractBpl(text: string, isFollowUp = false): boolean | null {
  const t = normalize(text)
  const hasBpl = ['bpl', 'બીપીએલ', 'બી પી એલ', 'बीपीएल', 'बी पी एल'].some((word) => containsPhrase(t, word))
  if (!hasBpl && !isFollowUp) return null
  if (!isFollowUp && !/(?:^| )(?:i am|i m|have|my name|we are|હું|મારું|મારી|मैं|मेरा|मेरे)(?: |$)/.test(t)) return null
  if (['no', 'not', 'naa', 'nahi', 'nathi', 'ના', 'નથી', 'नहीं', 'नही', 'ना'].some((word) => containsPhrase(t, word))) return false
  if (isFollowUp && ['na', 'nope'].includes(t)) return false
  if (hasBpl || ['yes', 'ha', 'haa', 'haan', 'હા', 'हाँ', 'हां', 'हा', 'जी हाँ'].includes(t)) return true
  return null
}

/** Read only the details the current question calls for. */
export function updateProfileFromText(
  profile: UserProfile,
  text: string,
  field?: FollowUpField,
): UserProfile {
  const next: UserProfile = { ...profile }
  const t = normalize(text)
  const age = !field || field === 'age' ? extractAge(text) : null
  if (age !== null) next.age = age
  const mentionsIncome = /(?:^| )(?:income|earn|salary|aavak|avak|aay|આવક|આમદની|आय|आमदनी|कमाई)(?: |$)/.test(t)
  const income = (!field && mentionsIncome) || field === 'yearly_income_or_bpl' || field === 'yearly_income'
    ? extractIncome(text)
    : null
  if (income !== null) next.yearlyIncome = income
  const bpl = extractBpl(text, field === 'yearly_income_or_bpl')
  if (bpl !== null) next.isBpl = bpl
  if (['rural', 'village', 'gaam', 'gaon', 'ગ્રામ્ય', 'ગામ', 'गाँव', 'गांव', 'ग्रामीण'].some((word) => containsPhrase(t, word))) next.area = 'rural'
  if (['urban', 'city', 'sheher', 'shahar', 'શહેર', 'શહેરી', 'शहर', 'शहरी'].some((word) => containsPhrase(t, word))) next.area = 'urban'
  if (t.includes('widow') || t.includes('vidhwa') || t.includes('વિધવા') || t.includes('विधवा')) {
    next.isWidow = true
  }
  if (
    t.includes('disab') || t.includes('divyang') || t.includes('viklang') ||
    t.includes('દિવ્યાંગ') || t.includes('दिव्यांग')
  ) {
    next.hasDisability = true
  }
  if (
    t.includes('breadwinner') || t.includes('earning member died') ||
    t.includes('husband died') || t.includes('main earning')
  ) {
    next.breadwinnerDied = true
    if (t.includes('husband died')) next.isWidow = true
  }
  return next
}

// ---------------------------------------------------------------------------
// Localised wording. Short, simple sentences — the user may be listening,
// not reading.
// ---------------------------------------------------------------------------
const TEXTS: Record<
  Language,
  {
    followUps: Record<FollowUpField, string>
    outOfScope: string
    notSure: string
    noMatch: string
    confirm: string
    intro: (name: string) => string
    benefit: string
    eligibility: string
    documents: string
    applyAt: string
    unconfirmed: string
  }
> = {
  en: {
    followUps: {
      age: 'How old are you?',
      yearly_income_or_bpl: 'Are you on the BPL list? Say yes or no, or tell me your yearly income.',
      yearly_income: 'What is your yearly income?',
      area: 'Do you live in a village or a city in Gujarat?',
    },
    outOfScope:
      'Sorry, that is outside my work. I only help with government schemes. Please ask at your nearest CSC or call the government helpline, and a person will help you.',
    notSure:
      'I am not sure about this. I do not want to give you wrong information. Please ask at your nearest CSC or Mamlatdar office, and a person will help you.',
    noMatch:
      'Not confirmed. I could not find a scheme for this in my list. Please ask at your nearest CSC or Mamlatdar office, and a person will help you.',
    confirm: 'Is this correct? Please say Yes or No.',
    intro: (name) => 'Here are the rules for ' + name + '.',
    benefit: 'Benefit',
    eligibility: 'Who can apply',
    documents: 'Documents needed',
    applyAt: 'Where to apply',
    unconfirmed: 'Not confirmed',
  },
  hi: {
    followUps: {
      age: 'आपकी उम्र कितनी है?',
      yearly_income_or_bpl: 'क्या आपका नाम बीपीएल सूची में है? हाँ या नहीं कहें, या अपनी सालाना आमदनी बताएं।',
      yearly_income: 'आपकी सालाना आमदनी कितनी है?',
      area: 'आप गुजरात में गाँव में रहते हैं या शहर में?',
    },
    outOfScope:
      'मैं सिर्फ सरकारी योजनाओं में मदद करता हूँ। अपने नज़दीकी सीएससी केंद्र में किसी कर्मचारी से पूछें।',
    notSure:
      'मुझे इस बारे में पक्की जानकारी नहीं है। अपने नज़दीकी सीएससी केंद्र या मामलतदार कार्यालय में पूछें।',
    noMatch:
      'इस बारे में पक्की जानकारी नहीं है। अपने नज़दीकी सीएससी केंद्र या मामलतदार कार्यालय में पूछें।',
    confirm: 'क्या यह सही है? हाँ या नहीं कहें।',
    intro: (name) => name + ' की जानकारी सुनिए।',
    benefit: 'लाभ',
    eligibility: 'कौन आवेदन कर सकता है',
    documents: 'ज़रूरी दस्तावेज़',
    applyAt: 'कहाँ आवेदन करें',
    unconfirmed: 'पुष्टि नहीं हुई है',
  },
  gu: {
    followUps: {
      age: 'તમારી ઉંમર કેટલી છે?',
      yearly_income_or_bpl: 'શું તમારું નામ બીપીએલ યાદીમાં છે? હા કે ના કહો, અથવા તમારી વાર્ષિક આવક જણાવો.',
      yearly_income: 'તમારી વાર્ષિક આવક કેટલી છે?',
      area: 'તમે ગુજરાતમાં ગામમાં રહો છો કે શહેરમાં?',
    },
    outOfScope:
      'હું ફક્ત સરકારી યોજનાઓમાં મદદ કરું છું. નજીકના સીએસસી કેન્દ્રમાં કોઈ કર્મચારીને પૂછો.',
    notSure:
      'મને આ વિશે ચોક્કસ ખબર નથી. નજીકના સીએસસી કેન્દ્ર કે મામલતદાર કચેરીમાં પૂછો.',
    noMatch:
      'આ વિશે ચોક્કસ માહિતી નથી. નજીકના સીએસસી કેન્દ્ર કે મામલતદાર કચેરીમાં પૂછો.',
    confirm: 'શું આ સાચું છે? હા કે ના કહો.',
    intro: (name) => name + ' વિશે માહિતી સાંભળો.',
    benefit: 'લાભ',
    eligibility: 'કોણ અરજી કરી શકે',
    documents: 'જરૂરી દસ્તાવેજો',
    applyAt: 'ક્યાં અરજી કરવી',
    unconfirmed: 'ખાતરી થઈ નથી',
  },
}

export function confirmationQuestion(lang: Language): string {
  return TEXTS[lang].confirm
}

export function uncertainAnswer(lang: Language): string {
  return TEXTS[lang].notSure
}

export function schemeLabels(lang: Language) {
  const { benefit, eligibility, documents, applyAt } = TEXTS[lang]
  return { benefit, eligibility, documents, applyAt }
}

function emptyResponse(answer: string): AssistantResponse {
  return {
    intent: 'scheme_enquiry',
    answer,
    summary: answer,
    missing_fields: [],
    scheme_name: null,
    display_name: null,
    benefit: null,
    scheme_eligibility: null,
    application_steps: null,
    documents: null,
    where_to_apply: null,
    fee: null,
    source: null,
    source_link: null,
    confidence: 0.4,
    is_generic_or_out_of_scope: false,
    needs_human_help: true,
  }
}

// ---------------------------------------------------------------------------
// The main entry point: text + language + profile -> validated JSON response.
// ---------------------------------------------------------------------------
export function buildResponse(
  rawText: string,
  lang: Language,
  profile: UserProfile,
): AssistantResponse {
  const texts = TEXTS[lang]
  const text = normalize(rawText)

  if (!text) {
    return { ...emptyResponse(texts.notSure), intent: 'empty' }
  }

  if (isOutOfScope(text)) {
    return {
      ...emptyResponse(texts.outOfScope),
      intent: 'out_of_scope',
      confidence: 0.9,
      is_generic_or_out_of_scope: true,
    }
  }

  const ranked = scoreSchemes(text, profile)
  const best = ranked[0]

  if (!best || best.score < 2) {
    return emptyResponse(texts.noMatch)
  }

  const scheme = best.scheme
  const isPension =
    scheme.scheme_name.includes('Vruddh') ||
    scheme.scheme_name.includes('IGNOAPS')
  const usesIncome = scheme.scheme_name.includes('Vruddh')
  const needsIncome = isPension || (scheme.scheme_name.includes('Disability') && profile.age !== null)
  let followUp: FollowUpField | null = null
  if (isPension && profile.age === null) {
    followUp = 'age'
  } else if (needsIncome && profile.yearlyIncome === null && profile.isBpl === null) {
    followUp = 'yearly_income_or_bpl'
  } else if (usesIncome && profile.isBpl === false && profile.yearlyIncome === null) {
    followUp = 'yearly_income'
  } else if (usesIncome && profile.isBpl !== true && profile.yearlyIncome !== null && profile.area === null) {
    followUp = 'area'
  }

  const localized = scheme.translations?.[lang]
  const details = { ...scheme, ...localized }
  const displayName = localized?.name ?? scheme.scheme_name
  if (followUp) {
    return {
      ...emptyResponse(texts.followUps[followUp]),
      missing_fields: [followUp],
      scheme_name: scheme.scheme_name,
      display_name: displayName,
      source: scheme.source,
      source_link: scheme.source_link,
      confidence: 0.75,
      needs_human_help: false,
    }
  }

  // Full answer — only from the verified scheme record, nothing invented.
  const benefit = displayBenefit(scheme) === 'Not confirmed' ? 'Not confirmed' : displayBenefit(details)
  const documents = displayDocuments(scheme)
  const documentsConfirmed = !documents[0]?.startsWith('Not confirmed')
  const localizedDocuments = localized?.documents ?? documents
  const eligibility = details.scheme_eligibility.replace(
    'Verify income / destitute conditions',
    'Income and destitute conditions are Not confirmed. Verify them',
  )
  const confidence = Math.min(
    Math.max(0.35 + best.score * 0.08, 0.6),
    scheme.confidence,
  )
  if (confidence < 0.6) return emptyResponse(texts.notSure)

  const answerParts = [
    texts.intro(displayName),
    details.answer,
    texts.benefit + '. ' + (benefit === 'Not confirmed' ? texts.unconfirmed : benefit.replace(/[.।]$/, '')) + '.',
    texts.eligibility + '. ' + eligibility,
    texts.documents + '. ' + (documentsConfirmed ? localizedDocuments.join(', ') : texts.unconfirmed) + '.',
    texts.applyAt + '. ' + details.where_to_apply + '.',
  ]

  return {
    intent: 'scheme_enquiry',
    answer: answerParts.join('\n'),
    summary: details.answer,
    missing_fields: [],
    scheme_name: scheme.scheme_name,
    display_name: displayName,
    benefit,
    scheme_eligibility: eligibility,
    application_steps: details.application_steps,
    documents: localizedDocuments,
    where_to_apply: details.where_to_apply,
    fee: scheme.fee.startsWith('Not confirmed') ? 'Not confirmed' : scheme.fee,
    source: scheme.source,
    source_link: scheme.source_link,
    confidence,
    is_generic_or_out_of_scope: false,
    needs_human_help: false,
  }
}

/** Convenience for the test script and the App: fresh profile + response. */
export function answerQuestion(
  rawText: string,
  lang: Language,
  profile: UserProfile = emptyProfile(),
): { response: AssistantResponse; profile: UserProfile } {
  if (isOutOfScope(rawText)) return { response: buildResponse(rawText, lang, profile), profile }
  const nextProfile = updateProfileFromText(profile, rawText)
  const response = buildResponse(rawText, lang, nextProfile)
  return { response, profile: nextProfile }
}
