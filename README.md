# Sahayak Voice — Speak. Understand. Apply.

Voice-first AI assistant helping senior citizens (60+), people with disabilities,
low-literacy and rural users in Gujarat discover, understand and apply for
government schemes in Hindi, Gujarati and English.

Scaler x WisprFlow “Build for Bharat” — Round 2
Theme 1: Public infrastructure and civic services

## The problem
Millions of Indians are eligible for government schemes but never access them —
not because schemes do not exist, but because discovering eligibility,
understanding requirements and completing applications means reading forms,
typing, and travelling repeatedly to a CSC / Mamlatdar office. For a 70-year-old
with low literacy, a printed form or an app is unusable. Speaking a question is natural.

## How it works
1. Pick a language first: Hindi / Gujarati / English (large buttons).
2. Tap the big mic button and speak, e.g. “Mara mate koi pension scheme chhe?”
3. Answer 2–3 simple follow-ups (age, income, location).
4. Get a simple explanation: what the scheme offers, who can apply, documents needed.
5. Get step-by-step guidance and where to apply: CSC / Mamlatdar / Jan Seva Kendra / online.
6. The app repeats back key details and asks “Is this correct? Please say Yes or No.”
7. If it does not know, or the question is out of scope, it says so and guides you to a human.

## No keys needed — important for judges
This app starts and shows its main screen with NO secret keys.
Voice uses the browser Web Speech API (SpeechRecognition + SpeechSynthesis),
which is free and built into Chrome. Scheme answers come from a local matcher
over `src/data/schemes.json` — 5 verified Gujarat schemes only.
If `VITE_OPENAI_API_KEY` is set, it may optionally polish wording. If not,
the app shows “AI key not set — running in offline demo mode” and keeps working fully.
It never collects Aadhaar, bank details, OTP or passwords. Audio/transcripts are session-only.

## Run it
```bash
npm install
npm run dev
# open http://localhost:3000
```

## Run it in Docker (what the judges use)
```bash
docker compose up --build
# open http://localhost:3000
```
No `.env` file is required. See `.env.example` for optional placeholders.

## Test scenarios
1. 68-year-old pension (Gujarati): “Mara mate koi pension scheme chhe?” → asks age/income → Niradhar Vruddh Pension, Rs. 1,000/1,250 per month, documents, Mamlatdar.
2. Disability certificate → IGNDPS, eligibility 80%+, age 18–79, BPL, amount “Not confirmed”.
3. Out of scope: “book a train ticket” → says out of scope, guides to a human / CSC.

## Files
- `src/data/schemes.json` — the ONLY scheme data. Do not invent schemes. Unverified = “Not confirmed”.
- `AGENTS.md` — build instructions for Codex / any coding agent.
- `docker-compose.yml` — port 3000:3000, one command to start.
- `.env.example` — optional placeholders only.

## Pilot plan (for the pitch deck)
2-week pilot in Gujarat, 100 users (seniors + low-literacy) at 2 Anganwadi / CSC /
help centres, Hindi/Gujarati/English. Targets: ≥50% complete 2 scheme tasks
independently; median task time <5 min; SUS >80; ≥80% can repeat independently
after the first session.
