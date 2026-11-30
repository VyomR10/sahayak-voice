// Local scheme matcher — the brain of the no-key build.
// It scores the user's spoken (or typed) words against ONLY the 5 verified
// Gujarat schemes in src/data/schemes.json. It never invents a scheme, a fee
// or an eligibility rule: anything unverified is returned as "Not confirmed".
// Pure logic, no DOM — unit-tested by scripts/test-matcher.mjs.

import schemesData from '../data/schemes.json'
import {
  emptyProfile,
  type AssistantResponse,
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

export function normalize(text: string): string {
  let out = ''
  for (const ch of text) {
    out += GUJARATI_DIGITS[ch] ?? DEVANAGARI_DIGITS[ch] ?? ch
  }
  return out
    .toLowerCase()
    .replace(/[?.,!।]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const NUMBER_WORDS: Record<string, number> = {
  sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  'sixty-eight': 68, 'sixty eight': 68, 'sixty-eight years': 68,
  sixtyfive: 65, 'sixty-five': 65, seventyfive: 75, 'seventy-five': 75,
}

// ---------------------------------------------------------------------------
// Out-of-scope topics: things Sahayak Voice must never pretend to answer.
// ---------------------------------------------------------------------------
const OUT_OF_SCOPE: string[] = [
  'train ticket', 'railway ticket', 'book a train', 'train booking',
  'flight', 'air ticket', 'hotel', 'movie ticket', 'recharge',
  'food order', 'pizza', 'cricket score', 'weather', 'news',
  'train', 'ticket', 'bus ticket', 'taxi', 'cab book',
]

export function isOutOfScope(text: string): boolean {
  const t = normalize(text)
  return OUT_OF_SCOPE.some((phrase) => t.includes(phrase))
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
      'vruddh', 'vriddh', 'niradhar', 'budhapa', 'budhape', 'vay vandana',
      'retirement', '60', '68', '70', '80', 'aged', 'old person',
      'પેન્શન', 'વૃદ્ધ', 'નિરાધાર', 'વય વંદના',
      'पेंशन', 'वृद्ध', 'निराधार',
    ],
  },
  {
    name: 'Indira Gandhi National Old Age Pension Scheme (IGNOAPS / Vay Vandana)',
    keywords: [
      'ignoaps', 'vay vandana', 'national old age', 'bpl pension',
      'old age pension', 'pension', 'elderly', '60', '70',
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
      'disability certificate', 'certificate',
      'દિવ્યાંગ', 'વિકલાંગ', 'दिव्यांग', 'विकलांग',
    ],
  },
  {
    name: 'National Family Benefit Scheme (NFBS) — Sankat Mochan',
    keywords: [
      'family benefit', 'sankat mochan', 'sankatmochan', 'nfbs',
      'breadwinner', 'bread winner', 'main earning member died',
      'earning member died', 'death benefit', 'family help after death',
      'સંકટ મોચન', 'કુટુંબ', 'संकट मोचन',
    ],
  },
]

function scoreScheme(text: string, schemeName: string, profile: UserProfile): number {
  const entry = KEYWORDS.find((k) => k.name === schemeName)
  if (!entry) return 0
  let score = 0
  for (const kw of entry.keywords) {
    if (text.includes(kw)) score += kw.length > 6 ? 2 : 1
  }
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
  return scheme.benefit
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
  const t = normalize(text)
  const match = t.match(/\b(\d{1,3})\b/)
  if (match) {
    const n = Number(match[1])
    if (n >= 1 && n <= 120) return n
  }
  for (const [word, value] of Object.entries(NUMBER_WORDS)) {
    if (t.includes(word)) return value
  }
  return null
}

export function extractIncome(text: string): number | null {
  const t = normalize(text)
  const lakh = t.match(/(\d+(?:\.\d+)?)\s*(lakh|lac)/)
  if (lakh) return Math.round(Number(lakh[1]) * 100000)
  const thousand = t.match(/(\d+(?:\.\d+)?)\s*(thousand|hazaa?r)/)
  if (thousand) return Math.round(Number(thousand[1]) * 1000)
  const plain = t.match(/(\d{4,7})/)
  if (plain) return Number(plain[1])
  return null
}

export function extractBpl(text: string): boolean | null {
  const t = normalize(text)
  if (t.includes('bpl')) return true
  if (/\b(yes|ha|haan|yes,|bpl list)\b/.test(t) && t.includes('bpl')) return true
  return null
}

/** Update a profile from one spoken answer, without overwriting known facts. */
export function updateProfileFromText(
  profile: UserProfile,
  text: string,
): UserProfile {
  const next: UserProfile = { ...profile }
  const t = normalize(text)
  const age = extractAge(text)
  if (age !== null) next.age = age
  const income = extractIncome(text)
  if (income !== null) next.yearlyIncome = income
  if (t.includes('bpl')) next.isBpl = true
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
    askAge: string
    askIncome: string
    outOfScope: string
    notSure: string
    noMatch: string
    confirm: string
    intro: (name: string) => string
  }
> = {
  en: {
    askAge: 'May I ask your age? Please say your age.',
    askIncome:
      'Are you on the BPL list? Please say yes or no. And what is your yearly income?',
    outOfScope:
      'Sorry, that is outside my work. I only help with government schemes. Please ask at your nearest CSC or call the government helpline, and a person will help you.',
    notSure:
      'I am not sure about this. I do not want to give you wrong information. Please ask at your nearest CSC or Mamlatdar office, and a person will help you.',
    noMatch:
      'I could not find a scheme for this in my list. Please ask at your nearest CSC or Mamlatdar office, and a person will help you.',
    confirm: 'Is this correct? Please say Yes or No.',
    intro: (name) => `You may be eligible for ${name}. Here is the simple information.`,
  },
  hi: {
    askAge: 'Kya main aapki umar pooch sakta hoon? Apni umar bataiye.',
    askIncome:
      'Kya aap BPL list mein hain? Haan ya naa boliye. Aur aapki saalana aay kitni hai?',
    outOfScope:
      'Maaf kijiye, yeh mere kaam se bahar hai. Main sirf sarkari yojanaon mein madad karta hoon. Apne nazdeeki CSC par poochiye, wahan ek vyakti aapki madad karega.',
    notSure:
      'Mujhe is baare mein pakka nahi pata. Main galat jaankari nahi dena chahta. Apne nazdeeki CSC ya Mamlatdar karyalaya mein poochiye.',
    noMatch:
      'Meri list mein iske liye koi yojana nahi mili. Apne nazdeeki CSC ya Mamlatdar karyalaya mein poochiye.',
    confirm: 'Kya yeh sahi hai? Haan ya Naa boliye.',
    intro: (name) => `Aap ${name} ke liye yogya ho sakte hain. Yeh saral jaankari hai.`,
  },
  gu: {
    askAge: 'Shu hu tamari umar puchi shaku? Tamari umar kaho.',
    askIncome:
      'Shu tame BPL list ma chho? Haan ke naa kaho. Ane tamari varshik aavak ketli chhe?',
    outOfScope:
      'Maaf karsho, aa mara kaam ni bahar chhe. Hu fakt sarkari yojnao ma madad karu chhu. Tamara najik na CSC par puchho, tya ek vyakti tamne madad karse.',
    notSure:
      'Mane aa vishe chokkas khabar nathi. Hu khoti mahiti aapva mangto nathi. Tamara najik na CSC ke Mamlatdar kacheri e puchho.',
    noMatch:
      'Mari list ma aa mate koi yojna nathi. Tamara najik na CSC ke Mamlatdar kacheri e puchho.',
    confirm: 'Shu aa sachu chhe? Haan ke Naa kaho.',
    intro: (name) => `Tame ${name} mate yogya thai shako chho. Aa saral mahiti chhe.`,
  },
}

export function confirmationQuestion(lang: Language): string {
  return TEXTS[lang].confirm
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
    return {
      intent: 'empty',
      answer: texts.notSure,
      missing_fields: [],
      scheme_name: null,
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

  if (isOutOfScope(text)) {
    return {
      intent: 'out_of_scope',
      answer: texts.outOfScope,
      missing_fields: [],
      scheme_name: null,
      scheme_eligibility: null,
      application_steps: null,
      documents: null,
      where_to_apply: null,
      fee: null,
      source: null,
      source_link: null,
      confidence: 0.9,
      is_generic_or_out_of_scope: true,
      needs_human_help: true,
    }
  }

  const ranked = scoreSchemes(text, profile)
  const best = ranked[0]

  if (!best || best.score < 2) {
    return {
      intent: 'scheme_enquiry',
      answer: texts.noMatch,
      missing_fields: [],
      scheme_name: null,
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

  const scheme = best.scheme
  const isPension =
    scheme.scheme_name.includes('Vruddh') ||
    scheme.scheme_name.includes('IGNOAPS')
  const needsIncome =
    isPension || scheme.scheme_name.includes('Disability')

  // Follow-up 1: we cannot judge a pension without an age.
  if (isPension && profile.age === null) {
    return {
      intent: 'scheme_enquiry',
      answer: texts.askAge,
      missing_fields: ['age'],
      scheme_name: scheme.scheme_name,
      scheme_eligibility: null,
      application_steps: null,
      documents: null,
      where_to_apply: null,
      fee: null,
      source: scheme.source,
      source_link: scheme.source_link,
      confidence: 0.75,
      is_generic_or_out_of_scope: false,
      needs_human_help: false,
    }
  }

  // Follow-up 2: income / BPL decides which pension fits.
  if (needsIncome && profile.age !== null && profile.yearlyIncome === null && profile.isBpl === null) {
    return {
      intent: 'scheme_enquiry',
      answer: texts.askIncome,
      missing_fields: ['yearly_income_or_bpl'],
      scheme_name: scheme.scheme_name,
      scheme_eligibility: null,
      application_steps: null,
      documents: null,
      where_to_apply: null,
      fee: null,
      source: scheme.source,
      source_link: scheme.source_link,
      confidence: 0.75,
      is_generic_or_out_of_scope: false,
      needs_human_help: false,
    }
  }

  // Full answer — only from the verified scheme record, nothing invented.
  const benefit = displayBenefit(scheme)
  const confidence = Math.min(
    Math.max(0.35 + best.score * 0.08, 0.6),
    scheme.confidence,
  )
  const answerParts = [
    texts.intro(scheme.scheme_name),
    scheme.answer,
    `Benefit: ${benefit}.`,
    `Who can apply: ${scheme.scheme_eligibility}`,
    `Where to apply: ${scheme.where_to_apply}.`,
    texts.confirm,
  ]

  return {
    intent: 'scheme_enquiry',
    answer: answerParts.join(' '),
    missing_fields: [],
    scheme_name: scheme.scheme_name,
    scheme_eligibility: scheme.scheme_eligibility,
    application_steps: scheme.application_steps,
    documents: displayDocuments(scheme),
    where_to_apply: scheme.where_to_apply,
    fee: scheme.fee.startsWith('Not confirmed') ? 'Not confirmed' : scheme.fee,
    source: scheme.source,
    source_link: scheme.source_link,
    confidence,
    is_generic_or_out_of_scope: false,
    needs_human_help: confidence < 0.6,
  }
}

/** Convenience for the test script and the App: fresh profile + response. */
export function answerQuestion(
  rawText: string,
  lang: Language,
  profile: UserProfile = emptyProfile(),
): { response: AssistantResponse; profile: UserProfile } {
  const nextProfile = updateProfileFromText(profile, rawText)
  const response = buildResponse(rawText, lang, nextProfile)
  return { response, profile: nextProfile }
}
