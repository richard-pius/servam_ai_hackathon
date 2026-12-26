// Minimal standalone test script to verify SARVAM_API_KEY against Sarvam 105B.
// Usage: node scripts/test-sarvam.mjs

try {
  process.loadEnvFile(".env.local");
} catch {
  // Ignore if .env.local does not exist or env var is already exported.
}

const apiKey = process.env.SARVAM_API_KEY?.trim();

if (!apiKey) {
  console.error(
    "Missing SARVAM_API_KEY. Copy .env.example to .env.local and paste your key, or export SARVAM_API_KEY in your shell."
  );
  process.exit(1);
}

const ENDPOINT = "https://api.sarvam.ai/v2/chat/completions";

const payload = {
  model: "sarvam-105b",
  messages: [
    {
      role: "system",
      content:
        "You are a witty Strict Desi Parent stopping an impulse buy. Reply in exactly 2 punchy sentences under 220 characters, comparing the price to SIPs or filter coffees.",
    },
    {
      role: "user",
      content:
        "Item: Loaded Cheese Burst Pizza + Garlic Bread (₹649). Excuse: It's 11:30 PM and I feel like I deserve a treat.",
    },
  ],
  reasoning_effort: "none",
  temperature: 0.7,
  max_tokens: 300,
};

const startedAt = Date.now();

try {
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-subscription-key": apiKey,
    },
    body: JSON.stringify(payload),
  });

  const elapsedMs = Date.now() - startedAt;

  if (!response.ok) {
    const errorText = await response.text();
    console.error(`Request failed: HTTP ${response.status} (${elapsedMs}ms)`);
    console.error(errorText.slice(0, 500));
    process.exit(1);
  }

  const data = await response.json();
  const verdict = data?.choices?.[0]?.message?.content?.trim();

  console.log(`Sarvam 105B OK — HTTP ${response.status} (${elapsedMs}ms)`);
  console.log(`Model: ${data?.model ?? payload.model}`);
  console.log(`Verdict (${verdict?.length ?? 0} chars): ${verdict ?? "(empty)"}`);
} catch (err) {
  console.error("Network error calling Sarvam 105B:", err?.message ?? err);
  process.exit(1);
}
