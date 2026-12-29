# Impulse-Buy Bouncer

> **Pause before you pay.** Built for the **Sarvam AI Year-End Hackathon** · **Track: Save More Money**

- **Live App:** [https://servam-ai-hackathon-nu.vercel.app/](https://servam-ai-hackathon-nu.vercel.app/)
- **Demo Video:** [https://youtu.be/nOLvLeiZk1A](https://youtu.be/nOLvLeiZk1A)

---

## The Problem & Solution

Late-night impulse shopping on Swiggy, Zomato, Amazon, Flipkart, and Myntra happens in seconds, while normal expense trackers only warn you *after* the money is spent.

**Impulse-Buy Bouncer** steps in *before* checkout: upload a cart screenshot or speak your item, pitch why you "need" it, and get talked out of buying it by a **Strict Desi Parent** or **Practical Friend** in **10 Indian languages** (plus English & Hinglish)—complete with voice playback, cheaper Indian swaps, a 48-hour Cooldown Jar, and a Saved Vault.

---

## Sarvam AI Products Integrated

All Sarvam AI calls run **strictly server-side** inside Next.js App Router API routes (`src/app/api/*`).

| Sarvam Product | Model / Endpoint | Role in Impulse-Buy Bouncer |
| --- | --- | --- |
| **Document AI (Parse)** | `POST /doc-ai/v1/job/parse` → `/status` → `/results` | Async OCR/layout parsing of PNG, JPG, and PDF cart screenshots to extract item name and ₹ total ([documentAi.ts](src/lib/sarvam/documentAi.ts)) |
| **Sarvam Dictate** | `POST /v2/dictate` (`dictate-v1`, `mode: "codemix"`) | Hands-free Step 1 item + price dictation with Indian e-commerce vocabulary and JSON extraction ([dictate.ts](src/lib/sarvam/dictate.ts), `/api/dictate`) |
| **Saaras (STT Translate)** | `POST /speech-to-text` (`saaras:v4`, `mode: "translate"`) | Transcribes and translates voice pitches and **Talk to Bouncer Live** turns into clean English ([saaras.ts](src/lib/sarvam/saaras.ts)) |
| **Sarvam Prism** | `POST /v2/systemone` (`sarvam-prism`) | Single text-only scoring call returning calibrated probabilities across 4 categories + a 1–5 impulse score ([prism.ts](src/lib/sarvam/prism.ts)) |
| **Sarvam 105B** | `POST /v2/chat/completions` (`sarvam-105b`, `reasoning_effort: "none"`) | Generates punchy 2-sentence verdicts ([verdict.ts](src/lib/sarvam/verdict.ts)) and conversational **Talk to Bouncer Live** replies (`/api/live-call`) |
| **Bulbul v4 Flash** | `POST /text-to-speech` (`bulbul:v4-flash`, MP3) | Speaks capped (`<= 250` chars) verdicts and live-call replies across all 10 Indian languages and Indian English ([bulbul.ts](src/lib/sarvam/bulbul.ts)) |
| **Mayura / Sarvam Translate** | `POST /translate` (`mayura:v1`, `modern-colloquial`) | Auto-translates typed non-English pitches before Prism scoring and powers on-demand verdict translation ([mayura.ts](src/lib/sarvam/mayura.ts), `/api/translate`) |
| **Token Factory** | `POST /v2/chat/completions` (`glm5.3-flash`, fallback `gemma4`) | Generates 3 India-grounded cheaper alternatives with ₹ savings and Swiggy/Amazon/Flipkart search links ([tokenFactory.ts](src/lib/sarvam/tokenFactory.ts), `/api/alternatives`) |
| **Content Studio (Instant Voice Cloning)** | `POST /voices/create` & `POST /voices/clone` | Optional 10–15s custom voice clone with noise removal and playback of verdicts in the user's saved voice, falling back cleanly to Bulbul v4 Flash ([voiceClone.ts](src/lib/sarvam/voiceClone.ts), `/api/voice-clone/*`) |
| **Text Transliteration** | `POST /transliterate` (`target_language_code: "en-IN"`) | Powers the **Read in English letters** toggle to display Indian-script verdicts phonetically in Roman script (`/api/transliterate`) |
| **Voice Agents *(Optional Embed Slot)*** | `NEXT_PUBLIC_SARVAM_VOICE_AGENT_ID` placeholder | Commented drop-in web widget slot in [layout.tsx](src/app/layout.tsx) for adding a Sarvam Dashboard Voice Agent script in 1 minute |

---

## 10 Indian Languages Supported

All 10 Indian languages are selectable directly in the UI for verdicts, translation, transliteration, and audio playback—plus **English** and **Hinglish**:

- **Hindi** (`hi-IN` · हिन्दी)
- **Malayalam** (`ml-IN` · മലയാളം)
- **Tamil** (`ta-IN` · தமிழ்)
- **Telugu** (`te-IN` · తెలుగు)
- **Kannada** (`kn-IN` · ಕನ್ನಡ)
- **Bengali** (`bn-IN` · বাংলা)
- **Marathi** (`mr-IN` · मराठी)
- **Gujarati** (`gu-IN` · ગુજરાતી)
- **Punjabi** (`pa-IN` · ਪੰਜਾਬੀ)
- **Odia** (`od-IN` · ଓଡ଼ିଆ)
- **English** (`en-IN`)
- **Hinglish** (Roman Hindi-English mix · `en-IN` UI / `hi-IN` TTS & Translate)

---

## Key Features

- **Multi-Modal Cart Intake:** Drop a PNG/JPG/PDF cart screenshot, tap **Speak Item & Price** (Sarvam Dictate), enter details manually, or test in one click with preset **Swiggy (₹649)** and **Amazon (₹2,499)** carts.
- **Impulse Score & Personas:** Calibrated 1–5 impulse score and 4-category breakdown (*Genuine Need*, *Late-Night Craving*, *Pure FOMO*, *Budget Safe*) paired with **Strict Desi Parent** or **Practical Friend** personas.
- **Voice Verdict, Translation & Transliteration:** Play verdicts with Bulbul v4 Flash (with browser speech fallback), translate on demand into any supported language, toggle **Read in English letters** for Indian-script verdicts, or record a 10–15s **Custom Bouncer Voice** (with explicit consent) to hear verdicts in a cloned voice.
- **Cheaper Indian Swaps:** On-demand alternatives generated via Token Factory with estimated ₹ savings and direct **Swiggy**, **Amazon**, and **Flipkart** search links.
- **Saved Vault & 48-Hour Cooldown Jar:** Track avoided purchases in browser `localStorage` with a **Personal Savings Goal** progress bar (presets + custom ₹ target), Nifty 50 SIP (12% p.a., 10 yrs) projection, **Copy My Save** summary, and a collapsible **48-Hour Cooldown Jar** with live countdowns and one-click move to Vault.
- **Money Playbook & Custom Themes:** Built-in modal with 5 Smart Saving Rules and an **Hours-of-Work Calculator**, plus **Light/Dark mode** and **4 accent themes** (*Mint Vault*, *Saffron Chai*, *Royal Indigo*, *Rose Berry*).
- **Savings Receipt PNG:** Downloadable **"I Walked Away!"** thermal receipt rendered on HTML5 Canvas featuring the verdict quote and 10-year Nifty 50 SIP projection.
- **Live "Real-Life Cost" Preview:** Instant strip shown while typing a price with hours of work (synced with Money Playbook salary), 10-year SIP value, and Indian everyday equivalents.
- **Talk to Bouncer Live:** Real-time, hands-free two-way AI voice call with **Friend** / **Desi Parent** persona toggle, live `MM:SS` call timer, `16`-message conversation memory, `45s` turns with echo cancellation and smart silence detection (+ `350ms` post-playback buffer), tap-to-interrupt, text fallback, and a `20`-turn cap with a soft pause after turn `12`.

---

## Architecture & Production Safeguards

```text
Client UI (React / Next.js)
  ├─ Canvas image compression (<=1400px, JPEG 0.82)
  ├─ MediaRecorder audio capture (10–15s)
  └─ localStorage (Saved Vault, Savings Goal, Cooldown Jar, Cloned Voice, Theme)
        │
        ▼
Next.js API Routes (Node.js runtime, maxDuration = 60)
  ├─ POST /api/evaluate            ─▶ Document AI ─▶ Saaras / Mayura ─▶ Prism ─▶ Sarvam 105B ─▶ Bulbul v4 Flash
  ├─ POST /api/live-call           ─▶ Saaras ─▶ Sarvam 105B (16-msg history, Friend/Parent) ─▶ Bulbul v4 Flash
  ├─ POST /api/dictate             ─▶ Sarvam Dictate (dictate-v1)
  ├─ POST /api/translate           ─▶ Mayura (mayura:v1) + Bulbul v4 Flash
  ├─ POST /api/transliterate       ─▶ Sarvam Transliterate (to en-IN Roman script)
  ├─ POST /api/alternatives        ─▶ Token Factory (glm5.3-flash / gemma4 fallback)
  ├─ POST /api/voice-clone/create  ─▶ Content Studio (/voices/create)
  ├─ POST /api/voice-clone/speak   ─▶ Content Studio (/voices/clone)
  └─ GET  /api/health              ─▶ Health check endpoint
        │
        ▼
Sarvam AI APIs (api-subscription-key stays strictly server-side)
```

- **Server-Side Key Protection:** `SARVAM_API_KEY` is read exclusively in server-side API routes via `src/lib/sarvam/client.ts` and never exposed to client bundles.
- **`MOCK_MODE` Toggle:** Setting `MOCK_MODE=true` runs the full UI and API flow with cached mock responses at zero credit cost.
- **Per-IP Rate Limiting:** In-memory sliding-window cooldown and hourly caps protect live routes (`evaluate`: 10s / 15 hr; `live-call`: 2s / 40 hr; `dictate`, `alternatives`, `translate`, `voice-clone-speak`: 3s / 30 hr; `transliterate`: 2s / 40 hr; `voice-clone-create`: 10s / 10 hr).
- **Client-Side Image Compression:** Screenshots are resized via HTML5 `<canvas>` (max `1400px` edge, JPEG quality `0.82`) in [compressImage.ts](src/lib/compressImage.ts) to stay comfortably under Vercel Hobby's `4.5 MB` payload limit.
- **Vercel Node.js Runtime & Credit Caps:** Heavy routes export `runtime = "nodejs"` and `maxDuration = 60` (`translate` and `transliterate` use `maxDuration = 30`). Both Bulbul v4 Flash and cloned-voice TTS inputs are strictly capped at `250` characters.
- **Graceful Fallbacks:** Failed OCR falls back to manual input, failed STT falls back to typed pitch, failed cloned-voice synthesis falls back to Bulbul v4 Flash, and failed TTS falls back to browser `speechSynthesis`.

---

## Quick Local Setup

```bash
git clone <your-repo-url>
cd servam_ai_hackathon
npm install
cp .env.example .env.local
```

Add your `SARVAM_API_KEY` to `.env.local` (leave `MOCK_MODE=true` for zero-credit UI testing, or set `MOCK_MODE=false` for live Sarvam API calls), then start the dev server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Optional checks:

```bash
npm run typecheck    # TypeScript check (tsc --noEmit)
npm run build        # Production Next.js build
npm run test:sarvam  # Smoke-test SARVAM_API_KEY with one Sarvam 105B call
```

### Environment Variables (`.env.example`)

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `SARVAM_API_KEY` | For live mode | *(empty)* | Server-side Sarvam AI API subscription key (never commit `.env.local`) |
| `MOCK_MODE` | No | `true` | `true` returns mock data (0 credits); `false` enables live Sarvam API calls |
| `SARVAM_TTS_SPEAKER` | No | *(auto)* | Optional override for the default `bulbul:v4-flash` speaker persona ID |

*(Optional extra: set `NEXT_PUBLIC_SARVAM_VOICE_AGENT_ID` and uncomment the embed snippet in [layout.tsx](src/app/layout.tsx) to mount a Sarvam Voice Agents web widget.)*
