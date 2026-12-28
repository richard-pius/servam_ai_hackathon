import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-plus-jakarta-sans",
  display: "swap",
});

const APP_TITLE = "Impulse-Buy Bouncer — Think Before You Pay";
const APP_DESCRIPTION =
  "Upload a Zomato, Swiggy, Amazon, or Myntra cart and pitch why you need it. Get calibrated impulse scores and a witty 2-sentence verdict in your language.";

export const metadata: Metadata = {
  title: APP_TITLE,
  description: APP_DESCRIPTION,
  openGraph: {
    title: APP_TITLE,
    description: APP_DESCRIPTION,
    type: "website",
    siteName: "Impulse-Buy Bouncer",
    locale: "en_IN",
  },
  twitter: {
    card: "summary_large_image",
    title: APP_TITLE,
    description: APP_DESCRIPTION,
  },
};

const THEME_INIT_SCRIPT = `(function(){try{var raw=localStorage.getItem("impulse_bouncer_theme_v1");var saved=raw?JSON.parse(raw):{};var m=saved.mode==="dark"?"dark":"light";var a=["mint","saffron","indigo","rose"].indexOf(saved.accent)>-1?saved.accent:"mint";document.documentElement.dataset.theme=m;document.documentElement.dataset.accent=a;}catch(e){document.documentElement.dataset.theme="light";document.documentElement.dataset.accent="mint";}})();`;

// Optional Sarvam Voice Agents web widget ID (set in .env.local / Vercel env vars)
const VOICE_AGENT_ID = process.env.NEXT_PUBLIC_SARVAM_VOICE_AGENT_ID?.trim();

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-theme="light"
      data-accent="mint"
      className={plusJakartaSans.variable}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen antialiased selection:bg-[var(--accent-soft)] selection:text-[var(--text)]">
        {children}

        {/*
          Optional Sarvam Voice Agents Web Widget Slot:
          1. Create an agent in the Sarvam Dashboard -> Voice Agents.
          2. Set NEXT_PUBLIC_SARVAM_VOICE_AGENT_ID=<your-agent-id> in .env.local / Vercel.
          3. Paste the dashboard embed script below (or uncomment when you have the widget URL):

          {VOICE_AGENT_ID && (
            <script
              src="https://agents.sarvam.ai/widget.js"
              data-agent-id={VOICE_AGENT_ID}
              async
            />
          )}
        */}
        {VOICE_AGENT_ID ? (
          <div
            data-sarvam-voice-agent-slot={VOICE_AGENT_ID}
            className="hidden"
            aria-hidden="true"
          />
        ) : null}
      </body>
    </html>
  );
}
