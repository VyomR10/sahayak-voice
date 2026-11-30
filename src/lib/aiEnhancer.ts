// Optional AI enhancement — deliberately a no-op in v1.
// The app must work fully with NO key. If VITE_OPENAI_API_KEY is set at
// build time, a future version may call an LLM server-side to polish wording.
// Nothing in v1 ever sends the key, the transcript, or any personal data
// anywhere. Keep it that way until a server-side API exists.

/** True only when an (optional) key was provided at build time. */
export const AI_ENABLED: boolean = Boolean(
  import.meta.env.VITE_OPENAI_API_KEY,
)

/** Short banner text for the UI when no key is present. */
export function aiStatusNote(): string | null {
  if (AI_ENABLED) return null
  return 'AI key not set — running in offline demo mode'
}
