# Project: Impulse-Buy Bouncer (Sarvam AI Year-End Hackathon)

## Goal
A web app that stops impulse purchases on Zomato, Swiggy, Amazon, or Myntra BEFORE the user pays.
User uploads a cart screenshot (or enters item + price) and records a 15-second voice pitch in an Indian language (Hindi, Malayalam, Tamil, or Hinglish). The app extracts the cart details, transcribes/translates the pitch, scores the impulse with calibrated probabilities, and speaks back a witty 2-sentence verdict in the user's language.

## Tech Stack (100% Free Tier)
- Framework: Next.js (App Router, TypeScript) + Tailwind CSS
- Deployment: Vercel (Hobby free tier)
- Storage: Browser localStorage only (no external database)
- Audio Recording: Native browser MediaRecorder API
- AI APIs: Sarvam AI only (`SARVAM_API_KEY` in `.env.local`, server-side API routes only)

## Sarvam AI API Rules (Strictly Follow)
1. Never call Sarvam APIs from client components; keep all keys in Next.js `/api/*` routes.
2. Never open, print, or commit `.env.local`.
3. Support a `MOCK_MODE=true` env flag so UI development costs 0 credits.
4. Pipeline order:
   - **Document AI (Parse):** Async job API for PNG/JPG/PDF cart screenshots (fallback: manual item + price input).
   - **Saaras (STT):** Speech-to-text translation into clean English text for scoring.
   - **Sarvam Prism:** Text-only, no images, synchronous JSON API. Pass the parsed cart text + English voice pitch in ONE request with a `choice` question (Genuine Need, Late-Night Craving, Pure FOMO, Budget Safe) and a 1–5 `score` question.
   - **Sarvam 105B:** Generate a punchy 2-sentence "Strict Desi Parent" or "Practical Friend" verdict in the user's selected Indian language, comparing the price to something relatable (e.g., SIPs or filter coffees).
   - **Bulbul v4 Flash:** Text-to-speech for the verdict. Strictly cap input text to 250 characters to save credits.

## Coding Rules for Gemini Helium
- Before editing or creating files, list the exact files you will touch and wait for approval.
- Keep components small, modular, and mobile-friendly.
- Do not add paid dependencies or unnecessary npm packages.
- Always include loading, error, and empty states.
- Include a "Try Sample Cart" button with cached sample data so judges can test in 1 click.
