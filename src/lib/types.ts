// Shared types for Sahayak Voice.
// Everything here is session-only by design: no Aadhaar, bank details,
// OTP or password is ever stored in any of these structures.

export type Language = 'hi' | 'gu' | 'en'

export type VoiceStage =
  | 'idle'
  | 'listening'
  | 'processing'
  | 'error'

export type VoiceErrorKind =
  | 'mic-denied'
  | 'no-speech'
  | 'network'
  | 'unsupported-language'
  | 'transcript'
  | 'not-supported'
  | 'unknown'

export interface Scheme {
  scheme_name: string
  answer: string
  benefit: string
  scheme_eligibility: string
  application_steps: string
  documents: string[]
  where_to_apply: string
  fee: string
  source: string
  source_link: string
  confidence: number
  verification_note?: string
  translations?: Partial<Record<Language, { name: string } & Pick<Scheme,
    'answer' | 'benefit' | 'scheme_eligibility' | 'application_steps' | 'documents' | 'where_to_apply'
  >>>
}

export interface SchemeData {
  note: string
  schemes: Scheme[]
  sources_checked_2026_11_30?: string[]
}

/** The validated JSON contract the assistant must return — no extra fields. */
export interface AssistantResponse {
  intent: string
  answer: string
  summary: string
  missing_fields: FollowUpField[]
  scheme_name: string | null
  display_name: string | null
  benefit: string | null
  scheme_eligibility: string | null
  application_steps: string | null
  documents: string[] | null
  where_to_apply: string | null
  fee: string | null
  source: string | null
  source_link: string | null
  confidence: number
  is_generic_or_out_of_scope: boolean
  needs_human_help: boolean
}

/** What the app has learned about the speaker, this session only. */
export interface UserProfile {
  age: number | null
  yearlyIncome: number | null
  isBpl: boolean | null
  area: 'rural' | 'urban' | null
  isWidow: boolean
  hasDisability: boolean
  breadwinnerDied: boolean
}

export function emptyProfile(): UserProfile {
  return {
    age: null,
    yearlyIncome: null,
    isBpl: null,
    area: null,
    isWidow: false,
    hasDisability: false,
    breadwinnerDied: false,
  }
}

export interface ChatTurn {
  id: number
  role: 'user' | 'assistant'
  text: string
  schemeName?: string | null
}

export type FollowUpField = 'age' | 'yearly_income_or_bpl' | 'yearly_income' | 'area'

export const LANGUAGE_NAMES: Record<Language, string> = {
  hi: 'हिन्दी',
  gu: 'ગુજરાતી',
  en: 'English',
}

export const LANGUAGE_LABELS: Record<Language, string> = {
  hi: 'Hindi',
  gu: 'Gujarati',
  en: 'English',
}

/** BCP-47 tags used for the Web Speech API in each language. */
export const SPEECH_LANG: Record<Language, string> = {
  hi: 'hi-IN',
  gu: 'gu-IN',
  en: 'en-IN',
}
