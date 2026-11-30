# AGENTS.md — Sahayak Voice build instructions (Codex: follow this)

Theme 1: Public infrastructure and civic services. Mobile-first React + Vite + TypeScript, Tailwind.

## Hard rules (judges will test these)
1. App MUST start with NO API keys and show its main screen. Default voice = browser Web Speech API (SpeechRecognition hi-IN / gu-IN / en-IN + speechSynthesis). Local matcher over src/data/schemes.json (5 verified Gujarat schemes only — DO NOT invent schemes, fees or eligibility).
2. If VITE_OPENAI_API_KEY is set, optionally enhance wording. If not, show "AI key not set — running in offline demo mode" and keep working fully.
3. Docker: Dockerfile node:20-alpine, npm ci, npm run build, preview on port 3000 host 0.0.0.0. docker-compose.yml ports "3000:3000". .env.example with empty placeholders. Must start without a .env file.
4. Write >300 lines of your own code. Do not ship a starter template with only small changes.
5. Never collect/store Aadhaar, bank details, OTP or password. Session-only audio/transcripts.
6. Confidence <0.6 → say "not sure", guide to human help. Unverified scheme field → "Not confirmed", no value given. No scheme match → say so clearly, offer human / CSC.

## UI
Language first (Hindi/Gujarati/English, large buttons). One big mic button. States: Idle "Tap to speak" → Listening "Listening… speak now" → Processing "Processing… please wait" + errors (Mic denied, No speech detected, Network error, Unsupported language, Transcript error). Large text min 20px, large touch targets. Show transcript, simple answer, conversation history. Clear / Start Over, Help screen. Voice confirmations: after key info ask "Is this correct? Please say Yes or No." Spoken commands: Yes / No, Repeat, Speak Slowly, Change Language, Help, Start Over. Recording stops after 2 seconds of silence.

## Files to create
- package.json, vite.config.ts (server + preview port 3000, host true), index.html
- src/main.tsx, src/App.tsx, src/index.css
- src/components/LanguagePicker.tsx, MicButton.tsx, ConversationHistory.tsx, SchemeCard.tsx
- src/lib/speech.ts (STT/TTS wrapper + error states), src/lib/schemeMatcher.ts (keyword + age/income/BPL matching, confidence), src/lib/types.ts
- src/data/schemes.json — already provided, do not change scheme facts, only use it
- Dockerfile, docker-compose.yml, .env.example, README.md

## Verify before reporting done
npm run build passes. docker compose up --build, open http://localhost:3000 — must show Sahayak Voice, not the Vite default. Test the 3 scenarios in README.md. Report lines of code (wc -l), docker result, and pass/fail per scenario.
