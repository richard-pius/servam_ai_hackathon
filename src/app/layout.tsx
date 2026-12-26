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

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={plusJakartaSans.variable}>
      <body className="min-h-screen antialiased selection:bg-amber-200 selection:text-zinc-900">
        {children}
      </body>
    </html>
  );
}
