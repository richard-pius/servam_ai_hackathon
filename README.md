# Impulse-Buy Bouncer

> **Pause before you pay.** Built for the **Sarvam AI Year-End Hackathon**.

- **8 Sarvam AI Products:** Document AI · Saaras v4 · Sarvam Prism · Sarvam 105B · Bulbul v4 Flash · Mayura Translate · Token Factory (`glm5.3-flash` / `gemma4`) · Sarvam Dictate
- **10 Indian Languages (+ English & Hinglish):** Hindi (हिन्दी) · Malayalam (മലയാളം) · Tamil (தமிழ்) · Telugu (తెలుగు) · Kannada (ಕನ್ನಡ) · Bengali (বাংলা) · Marathi (मराठी) · Gujarati (ગુજરાતી) · Punjabi (ਪੰਜਾਬੀ) · Odia (ଓଡ଼ିଆ) · English · Hinglish

Upload a Zomato, Swiggy, Amazon, or Myntra cart screenshot (or enter item + price), record a 15-second voice pitch or type it in any of **10 Indian languages** (plus **English & Hinglish**), and get calibrated impulse probabilities plus a witty 2-sentence spoken verdict before you hit *Pay*.

## Links

- **Live Demo (Vercel):** `https://servam-ai-hackathon-nu.vercel.app/`
- **Health Endpoint:** `GET /api/health` → `{ "status": "ok", "products": 8, "languages": 10 }`
- **Demo Video:** `https://servam-ai-hackathon-nu.vercel.app/`

---

## Problem

One-tap checkout, midnight cravings, and flash-sale scarcity turn split-second impulses into thousands of rupees of avoidable spending every month. Impulse-Buy Bouncer inserts a fun, culturally relatable 15-second friction step—powered by a **Strict Desi Parent** or **Practical Friend** speaking your own language—and tracks every rupee you resist in a local **Saved Vault**.

---

## Architecture Flow

```mermaid
flowchart LR
    UI["Next.js Client UI<br/>(compressImage + MediaRecorder + localStorage Vault)"] -->|"POST /api/evaluate"| API["Server Route (Node.js runtime, maxDuration=60)"]
    API -->|"MOCK_MODE=true or isSample=true"| MOCK["Cached Mock Evaluator (0 credits)"]
    API -->|"Live (after 10s per-IP cooldown)"| S1["1. Document AI Parse"]
    API -->|"Voice pitch"| S2["2. Saaras v4 STT Translate"]
    API -->|"Non-English / Indic text pitch"| S6["6. Mayura Translate (mayura:v1)"]
    S1 -->|"Cart text + item/₹"| S3["3. Sarvam Prism (/v2/systemone)"]
    S2 -->|"English pitch"| S3
    S6 -->|"English pitch"| S3
    S3 -->|"4 calibrated probs + 1–5 score"| S4["4. Sarvam 105B (reasoning_effort: none)"]
    S4 -->|"2-sentence verdict (<=250 chars)"| S5["5. Bulbul v4 Flash TTS (MP3)"]
    S5 -->|"JSON + audioBase64"| UI
    UI -->|"On-demand verdict translate"| T["POST /api/translate (Mayura v1)"]
    UI -->|"On-demand cheaper swaps"| A["POST /api/alternatives (Token Factory: glm5.3-flash)"]
    UI -->|"Step 1 voice cart entry"| D["POST /api/dictate (Dictate v1)"]
```

---

## Sarvam AI Products Used

All Sarvam API calls run **strictly server-side** inside Next.js API routes.

| Product | Model / Endpoint | Purpose | Exact File Path |
| --- | --- | --- | --- |
| **Document AI (Parse)** | `POST /doc-ai/v1/job/parse` → poll `/status` → `GET /results` | Async OCR/layout parsing of PNG/JPG/PDF cart screenshots (skips when manual input is used) | [src/lib/sarvam/documentAi.ts](src/lib/sarvam/documentAi.ts) |
| **Saaras (STT Translate)** | `POST /speech-to-text` (`saaras:v4`, `mode: "translate"`) | Transcribes & translates the 15s MediaRecorder voice pitch into clean English text | [src/lib/sarvam/saaras.ts](src/lib/sarvam/saaras.ts) |
| **Sarvam Prism** | `POST /v2/systemone` (`sarvam-prism`) | Single text-only request with one `choice` question (4 categories) + one 1–5 `score` question | [src/lib/sarvam/prism.ts](src/lib/sarvam/prism.ts) |
| **Sarvam 105B** | `POST /v2/chat/completions` (`sarvam-105b`, `reasoning_effort: "none"`, `max_tokens: 300`) | Generates a punchy 2-sentence verdict in the user's selected language & persona | [src/lib/sarvam/verdict.ts](src/lib/sarvam/verdict.ts) |
| **Bulbul v4 Flash** | `POST /text-to-speech` (`bulbul:v4-flash`, `output_audio_codec: "mp3"`, `enable_preprocessing: true`) | Converts the capped (`<= 250` chars) verdict into playable MP3 audio (`audioBase64`) across all 10 Indian languages + `en-IN` | [src/lib/sarvam/bulbul.ts](src/lib/sarvam/bulbul.ts) |
| **Mayura / Sarvam Translate** | `POST /translate` (`mayura:v1`, `mode: "modern-colloquial"`) | Auto-translates typed non-English/Indic pitches into English before Prism scoring, and powers on-demand verdict translation | [src/lib/sarvam/mayura.ts](src/lib/sarvam/mayura.ts), [src/app/api/translate/route.ts](src/app/api/translate/route.ts) |
| **Token Factory** | `POST /v2/chat/completions` (`glm5.3-flash`, `reasoning_effort: "low"`, fallback `gemma4`) | On-demand generator for 3 India-grounded cheaper alternatives & cooling-off swaps with exact ₹ savings | [src/lib/sarvam/tokenFactory.ts](src/lib/sarvam/tokenFactory.ts), [src/app/api/alternatives/route.ts](src/app/api/alternatives/route.ts) |
| **Sarvam Dictate** | `POST /v2/dictate` (`dictate-v1`, `language_code: "auto"`, `mode: "codemix"`) | Hands-free Step 1 cart item + price dictation with Indian e-commerce `vocabulary`, `style.rules`, and `output_rules` | [src/lib/sarvam/dictate.ts](src/lib/sarvam/dictate.ts), [src/app/api/dictate/route.ts](src/app/api/dictate/route.ts) |

Orchestration & shared auth/timeout client: [src/app/api/evaluate/route.ts](src/app/api/evaluate/route.ts) and [src/lib/sarvam/client.ts](src/lib/sarvam/client.ts).

### Supported Languages (10 Indian Languages + English & Hinglish)

| Language | Script | BCP-47 Code |
| --- | --- | --- |
| Hindi | हिन्दी | `hi-IN` |
| Malayalam | മലയാളം | `ml-IN` |
| Tamil | தமிழ் | `ta-IN` |
| Telugu | తెలుగు | `te-IN` |
| Kannada | ಕನ್ನಡ | `kn-IN` |
| Bengali | বাংলা | `bn-IN` |
| Marathi | मराठी | `mr-IN` |
| Gujarati | ગુજરાતી | `gu-IN` |
| Punjabi | ਪੰਜਾਬੀ | `pa-IN` |
| Odia | ଓଡ଼ିଆ | `od-IN` |
| English (India) | English | `en-IN` |
| Hinglish | Roman Hindi-English | `en-IN` (UI) / `hi-IN` (TTS & Translate) |

---

## Credit-Protection & Vercel Hobby Safeguards

- **Zero-credit Sample Demo:** **Try Sample Swiggy/Amazon Cart** always returns cached mock data (`isSample: true`), even when `MOCK_MODE=false`.
- **Mock Mode Toggle:** Set `MOCK_MODE=true` for zero-credit UI development and testing.
- **250-Char TTS Cap:** Verdicts are strictly truncated to `250` characters before calling Bulbul v4 Flash.
- **Client-Side Image Compression:** Screenshots are resized via HTML5 `<canvas>` (max `1400px` edge, JPEG quality `0.82`) in [src/lib/compressImage.ts](src/lib/compressImage.ts) to stay comfortably under Vercel Hobby's `4.5 MB` request limit.
- **Per-IP Live Rate Limit:** Enforces a `10s` cooldown and `15` live calls/hour per IP on live requests only ([src/lib/rateLimit.ts](src/lib/rateLimit.ts)). Sample demos remain unlimited.
- **Graceful Fallbacks:** Screenshot OCR errors fall back to manual input, STT errors fall back to text pitch, and TTS errors fall back to browser `window.speechSynthesis` while preserving the Prism scores and verdict.
- **No External Database:** Saved Vault persists entirely in browser `localStorage`.

---

## Local Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment variables:**
   ```bash
   cp .env.example .env.local
   ```
   Fill in `SARVAM_API_KEY` (keep `MOCK_MODE=true` while developing UI, or set `MOCK_MODE=false` for live Sarvam calls).
3. **Optional — verify your API key with one Sarvam 105B call:**
   ```bash
   node scripts/test-sarvam.mjs
   ```
4. **Start the dev server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

---

## Environment Variables (`.env.example`)

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `SARVAM_API_KEY` | For live mode | *(empty)* | Server-side Sarvam AI subscription key (never committed) |
| `MOCK_MODE` | No | `true` | `true` uses cached mock responses (0 credits); `false` enables live Sarvam pipeline |
| `SARVAM_TTS_SPEAKER` | No | *(auto)* | Optional override for a `bulbul:v4-flash` speaker persona ID |

---

## Deploying to Vercel (Hobby Free Tier)

1. Push the repository to GitHub (`.env.local` is gitignored).
2. Import the project in Vercel and add `SARVAM_API_KEY` and `MOCK_MODE` (`false` for live judging, `true` for zero-credit demo) in **Project Settings → Environment Variables**.
3. Deploy — `/api/evaluate` is preconfigured with `runtime = "nodejs"` and `maxDuration = 60`.
