import { NextRequest, NextResponse } from "next/server";
import { checkLiveRateLimit, getClientIp } from "@/lib/rateLimit";
import { synthesizeSpeech } from "@/lib/sarvam/bulbul";
import { getSarvamApiKey, SarvamApiError, sarvamFetch } from "@/lib/sarvam/client";
import { translatePitchAudio } from "@/lib/sarvam/saaras";
import { isLanguage, isPersona, Language, Persona } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_HISTORY_MESSAGES = 16;
const MAX_HISTORY_CONTENT_CHARS = 450;
const MAX_FALLBACK_TEXT_CHARS = 600;
const MIN_AUDIO_BYTES = 800;
const LIVE_REPLY_TARGET_CHARS = 225;
const LIVE_REPLY_MAX_CHARS = 300;

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

interface ItemContext {
  itemName: string;
  price: number;
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
}

const LANGUAGE_INSTRUCTIONS: Record<Language, string> = {
  en: "Reply in natural spoken Indian English.",
  hi: "Reply in natural spoken Hindi using Devanagari script (हिन्दी).",
  hinglish:
    "Reply in natural conversational Hinglish using Roman script only (English + Hindi mix).",
  ml: "Reply in natural spoken Malayalam using Malayalam script (മലയാളം).",
  ta: "Reply in natural spoken Tamil using Tamil script (தமிழ்).",
  te: "Reply in natural spoken Telugu using Telugu script (తెలుగు).",
  kn: "Reply in natural spoken Kannada using Kannada script (ಕನ್ನಡ).",
  bn: "Reply in natural spoken Bengali using Bengali script (বাংলা).",
  mr: "Reply in natural spoken Marathi using Devanagari script (मराठी).",
  gu: "Reply in natural spoken Gujarati using Gujarati script (ગુજરાતી).",
  pa: "Reply in natural spoken Punjabi using Gurmukhi script (ਪੰਜਾਬੀ).",
  od: "Reply in natural spoken Odia using Odia script (ଓଡ଼ିଆ).",
};

function parseHistory(raw: FormDataEntryValue | null): ChatMessage[] {
  if (typeof raw !== "string" || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const cleaned: ChatMessage[] = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== "object") continue;
      const role = (entry as { role?: unknown }).role;
      const content = (entry as { content?: unknown }).content;
      if (role !== "user" && role !== "assistant") continue;
      if (typeof content !== "string") continue;
      const trimmed = content.trim().slice(0, MAX_HISTORY_CONTENT_CHARS);
      if (!trimmed) continue;
      cleaned.push({ role, content: trimmed });
    }
    return cleaned.slice(-MAX_HISTORY_MESSAGES);
  } catch {
    return [];
  }
}

function parseItemContext(raw: FormDataEntryValue | null): ItemContext | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as { itemName?: unknown; price?: unknown } | null;
    if (!parsed || typeof parsed !== "object") return null;
    const itemName =
      typeof parsed.itemName === "string" ? parsed.itemName.trim().slice(0, 120) : "";
    const numericPrice = Number(parsed.price);
    const price =
      Number.isFinite(numericPrice) && numericPrice > 0 ? Math.round(numericPrice) : 0;
    if (!itemName && price <= 0) return null;
    return { itemName, price };
  } catch {
    return null;
  }
}

function capLiveReply(text: string): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned.length <= LIVE_REPLY_MAX_CHARS) return cleaned;
  return `${cleaned.slice(0, LIVE_REPLY_MAX_CHARS - 1).trimEnd()}…`;
}

function cleanSpokenReply(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^["'“”]+|["'“”]+$/g, "")
    .replace(/^\s*[-*•]\s+/gm, "")
    .replace(/\*\*|\*|__|_|`/g, "")
    .replace(/\b\d+(?:\.\d+)?\s*(?:\/\s*5|out of 5)\b/gi, "")
    .replace(/₹\s*([\d,]+)/g, "$1 rupees")
    .replace(/\s+/g, " ")
    .trim();
  return capLiveReply(cleaned);
}

function buildMockReply(params: {
  userTranscript: string;
  history: ChatMessage[];
  language: Language;
  persona: Persona;
  itemContext: ItemContext | null;
}): string {
  const { userTranscript, history, language, persona, itemContext } = params;
  const userTurnsSoFar = history.filter((m) => m.role === "user").length;
  const text = userTranscript.toLowerCase();
  const price =
    itemContext && itemContext.price > 0
      ? itemContext.price
      : (() => {
          const match = text.match(/(\d[\d,]{1,6})/);
          const n = match ? Number(match[1].replace(/,/g, "")) : 0;
          return Number.isFinite(n) && n > 0 ? n : 649;
        })();

  const isNeed = /medicine|grocery|groceries|rent|book|repair|broken|exam|charger|work|urgent/.test(
    text
  );
  const isFood = /pizza|burger|biryani|swiggy|zomato|hungry|crav|snack|ice cream|cake/.test(
    text
  );
  const sipValue = Math.round(price * 3.1);

  if (language === "hi") {
    if (persona === "parent") {
      return isNeed
        ? `अच्छा ठीक है, सच में ज़रूरी है तो ${price} रुपये ले लो। पर एक बार सस्ता ऑप्शन देख लेना!`
        : `बेटा, ${price} रुपये ऐसे ही उड़ा रहे हो, यही पैसा दस साल SIP में करीब ${sipValue} रुपये बन जाएगा। अभी ऐप बंद करो और घर का खाना खाओ!`;
    }
    return isNeed
      ? `अगर यह सच में ज़रूरी है तो ${price} रुपये ठीक हैं यार। बस एक बार कोई सस्ता ऑप्शन है क्या, देख ले?`
      : `यार ${price} रुपये वाला प्लान अच्छा लग रहा है, पर सच में अभी चाहिए क्या? दस साल में SIP में ये करीब ${sipValue} रुपये बन जाते हैं।`;
  }
  if (language === "hinglish") {
    if (persona === "parent") {
      return isNeed
        ? `Chalo theek hai, genuinely zaroori hai toh ${price} rupees kharch kar lo. Bas koi cheaper option pehle check kar lena!`
        : `Beta, ${price} rupees FOMO mein mat udao—ten-year SIP mein ye ${sipValue} rupees ban sakta hai. Ghar ka khana khao aur phone rakh do!`;
    }
    return isNeed
      ? `Honestly yaar, agar genuinely zaroori hai toh ${price} rupees totally fair hai. Bas already backup toh nahi pada hai na?`
      : `Sun, ${price} rupees sunne mein chill lag raha hai, par kya tu kal subah bhi yehi chahega? Agar 48 hours wait karein toh kaisa rahega?`;
  }
  if (language === "ml") {
    return persona === "parent"
      ? `${price} രൂപ വെറുതെ കളയല്ലേ, പത്ത് വർഷം SIP-ൽ ഇട്ടാൽ ഏകദേശം ${sipValue} രൂപയാകും. ഇന്ന് ഒന്നു കാത്തിരിക്കൂ!`
      : `ശരിക്കും ഇപ്പോൾ അത് വേണോ എന്ന് ഒന്നു ആലോചിക്കൂ. ${price} രൂപയ്ക്ക് പകരം കുറഞ്ഞൊരു ഓപ്ഷൻ ഉണ്ടോ എന്ന് നോക്കിയാലോ?`;
  }
  if (language === "ta") {
    return persona === "parent"
      ? `${price} ரூபாயை சும்மா வீணாக்காத, 10 வருடம் SIP-ல் போட்டால் சுமார் ${sipValue} ரூபாய் ஆகும். ஆப்பை மூடிட்டு நாளை பாரு!`
      : `உண்மையா சொல்லு, இது இப்போ அவசியமா இல்ல சும்மா ஆசையா? ${price} ரூபாயை நாளை வரைக்கும் யோசிச்சு பார்க்கலாமா?`;
  }
  if (language === "te") {
    return persona === "parent"
      ? `${price} రూపాయలు వృథా చేయకు, 10 ఏళ్లు SIPలో పెడితే సుమారు ${sipValue} రూపాయలు అవుతాయి. ఇవాళ ఆపు!`
      : `నిజంగా ఇప్పుడు అవసరమా లేక మూడ్ వల్ల అనిపిస్తోందా? ${price} రూపాయలు రెండు రోజులు ఆగి చూద్దామా?`;
  }
  if (language === "kn") {
    return persona === "parent"
      ? `${price} ರೂಪಾಯಿ ವ್ಯರ್ಥ ಮಾಡಬೇಡ, 10 ವರ್ಷ SIP ನಲ್ಲಿ ಇಟ್ಟರೆ ಸುಮಾರು ${sipValue} ರೂಪಾಯಿ ಆಗುತ್ತದೆ. ಇವತ್ತು ಬಿಡು!`
      : `ನಿಜವಾಗಿಯೂ ಈಗ ಬೇಕಾ ಅಥವಾ ಸುಮ್ಮನೆ ಆಸೆಯಾ? ${price} ರೂಪಾಯಿಗಿಂತ ಅಗ್ಗದ ಆಯ್ಕೆ ಇದೆಯಾ ಅಂತ ನೋಡೋಣವಾ?`;
  }
  if (language === "bn") {
    return persona === "parent"
      ? `${price} টাকা অযথা খরচ কোরো না, দশ বছর SIP-এ রাখলে প্রায় ${sipValue} টাকা হবে। আজ ফোনটা রাখো!`
      : `সত্যি করে বলো, এটা কি এখন সত্যিই দরকার? ${price} টাকা খরচ করার আগে কাল অবধি ভাবলে কেমন হয়?`;
  }
  if (language === "mr") {
    return persona === "parent"
      ? `${price} रुपये उगाच वाया घालवू नकोस, दहा वर्षे SIP मध्ये सुमारे ${sipValue} रुपये होतील. आज अ‍ॅप बंद कर!`
      : `खरं सांग, आत्ता खरंच गरज आहे का फक्त मूड झालाय? ${price} रुपये दोन दिवस थांबून ठरवलं तर कसं वाटेल?`;
  }
  if (language === "gu") {
    return persona === "parent"
      ? `${price} રૂપિયા અમથા ન ઉડાવો, દસ વર્ષ SIP માં લગભગ ${sipValue} રૂપિયા થશે. આજે રહેવા દો!`
      : `સાચું કહે, અત્યારે ખરેખર જરૂર છે કે ખાલી મન થયું? ${price} રૂપિયા માટે કાલ સુધી રાહ જોઈએ?`;
  }
  if (language === "pa") {
    return persona === "parent"
      ? `${price} ਰੁਪਏ ਐਵੇਂ ਨਾ ਉਡਾਓ, ਦਸ ਸਾਲ SIP ਵਿੱਚ ਕਰੀਬ ${sipValue} ਰੁਪਏ ਬਣ ਜਾਣਗੇ। ਅੱਜ ਰੁਕ ਜਾਓ!`
      : `ਸੱਚ ਦੱਸ, ਹੁਣ ਸੱਚੀਂ ਲੋੜ ਹੈ ਜਾਂ ਬਸ ਮਨ ਕਰ ਰਿਹਾ ਹੈ? ${price} ਰੁਪਏ ਲਈ ਦੋ ਦਿਨ ਰੁਕ ਕੇ ਦੇਖੀਏ?`;
  }
  if (language === "od") {
    return persona === "parent"
      ? `${price} ଟଙ୍କା ଅଯଥା ଖର୍ଚ୍ଚ କରନା, ଦଶ ବର୍ଷ SIPରେ ପ୍ରାୟ ${sipValue} ଟଙ୍କା ହେବ। ଆଜି ରହିଯାଅ!`
      : `ସତ କହ, ଏବେ ସତରେ ଦରକାର ନା ଖାଲି ମନ ହେଉଛି? ${price} ଟଙ୍କା ପାଇଁ କାଲି ଯାଏଁ ଭାବିବା କି?`;
  }

  if (persona === "parent") {
    if (isNeed) {
      return `Alright, fine—if you genuinely need it, ${price} rupees is fair. Just promise you checked if there's a cheaper option first!`;
    }
    return `Put that app down beta—${price} rupees in a ten-year Nifty SIP grows to about ${sipValue} rupees. Eat ghar ka khana tonight and sleep on it!`;
  }

  if (isNeed) {
    return `Honestly, if it's something you'll actually use right away, ${price} rupees sounds pretty reasonable. Do you already have a backup or a cheaper swap in mind?`;
  }
  if (isFood) {
    return `I get it, long days make ordering in super tempting—still, ${price} rupees is a decent chunk when you think about it. Is there anything quick at home, or are you genuinely wiped out?`;
  }
  if (userTurnsSoFar >= 2) {
    return `Sounds like you're actually thinking it through, which I like. If you wait till tomorrow morning, do you feel like you'll still want it just as much?`;
  }
  return `Honestly, ${price} rupees isn't huge on its own, though it's close to ${sipValue} rupees in a ten-year SIP. What made you pick this up today?`;
}

export async function POST(req: NextRequest) {
  let audioFile: File | null = null;
  let fallbackText = "";
  let history: ChatMessage[] = [];
  let language: Language = "en";
  let persona: Persona = "friend";
  let itemContext: ItemContext | null = null;

  try {
    const formData = await req.formData();
    const audio = formData.get("audio");
    if (audio instanceof File && audio.size > 0) {
      audioFile = audio;
    }

    const rawText = formData.get("text");
    if (typeof rawText === "string") {
      fallbackText = rawText.trim().slice(0, MAX_FALLBACK_TEXT_CHARS);
    }

    history = parseHistory(formData.get("history"));

    const rawLanguage = formData.get("language");
    if (isLanguage(rawLanguage)) {
      language = rawLanguage;
    }

    const rawPersona = formData.get("persona");
    if (isPersona(rawPersona)) {
      persona = rawPersona;
    }

    itemContext = parseItemContext(formData.get("itemContext"));
  } catch {
    return NextResponse.json(
      { error: "Couldn't read your voice turn. Please try again." },
      { status: 400 }
    );
  }

  if (!audioFile && !fallbackText) {
    return NextResponse.json(
      { error: "No audio or message received. Try speaking or typing again." },
      { status: 400 }
    );
  }

  // Reject tiny silence/click clips before hitting Saaras STT (prevents hallucinated tokens/numbers).
  if (audioFile && !fallbackText && audioFile.size < MIN_AUDIO_BYTES) {
    return NextResponse.json(
      { error: "Audio clip was too short to hear speech. Try speaking a bit longer." },
      { status: 422 }
    );
  }

  const mockMode = (process.env.MOCK_MODE ?? "true").toLowerCase() === "true";
  if (mockMode) {
    await new Promise((resolve) => setTimeout(resolve, 350));
    const userTranscript =
      fallbackText ||
      (itemContext?.itemName
        ? `I'm thinking about buying ${itemContext.itemName}${itemContext.price > 0 ? ` for ${itemContext.price} rupees` : ""}.`
        : "I really want to order something right now because I had a long day.");
    const assistantText = cleanSpokenReply(
      buildMockReply({ userTranscript, history, language, persona, itemContext })
    );
    return NextResponse.json(
      {
        userTranscript,
        assistantText,
        audioBase64: null,
        audioMimeType: null,
      },
      { status: 200 }
    );
  }

  try {
    getSarvamApiKey();
  } catch (err) {
    console.error("[/api/live-call]", {
      stage: "config",
      message: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: "Live voice call is temporarily unavailable on the server." },
      { status: 500 }
    );
  }

  const limit = checkLiveRateLimit(getClientIp(req.headers), Date.now(), {
    bucket: "live-call",
    cooldownMs: 2_000,
    hourlyLimit: 40,
  });

  if (!limit.allowed) {
    return NextResponse.json(
      { error: limit.reason ?? "Please wait a moment before your next turn." },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      }
    );
  }

  try {
    // 1. Transcribe / translate user's voice turn with Saaras (saaras:v4).
    let userTranscript = fallbackText;
    if (audioFile) {
      const saarasResult = await translatePitchAudio(audioFile);
      userTranscript = saarasResult.transcriptEn;
    }

    if (!userTranscript) {
      return NextResponse.json(
        { error: "Didn't catch clear speech. Try speaking a bit closer or type it in." },
        { status: 422 }
      );
    }

    // 2. Ask Sarvam 105B (sarvam-105b) for a natural, spoken conversational reply.
    const cartContextLine = itemContext
      ? `Current cart context: ${itemContext.itemName || "Unnamed item"}${itemContext.price > 0 ? `, priced at ${itemContext.price} rupees (roughly ${Math.round(itemContext.price * 3.1)} rupees in a 10-year Nifty 50 SIP at 12% p.a.)` : ""}.`
      : "No cart item has been entered yet—ask casually what they're thinking of buying and how much it costs if they haven't said.";

    const personaBlock =
      persona === "parent"
        ? [
            "Persona: You are a witty, loving, playful Strict Desi Parent on a voice call before your kid hits Pay.",
            "Tease gently with relatable ghar ka khana, filter coffees, or 10-year Nifty 50 SIP comparisons when it's clearly impulse, and reluctantly approve if it's genuinely essential.",
          ].join("\n")
        : [
            "Persona: You are a warm, witty, sharp Indian best friend on a relaxed real-time phone call.",
            "- Sound genuinely casual and conversational—no robotic lecturing, no guilt-tripping.",
            "- React directly to what the user just said and ask a quick, natural follow-up question when it helps the conversation flow.",
            "- Weigh honestly whether the purchase actually makes sense instead of automatically saying no.",
            "- Only weave in Indian reality checks (hours of work, ghar ka khana, or 10-year Nifty 50 SIP growth ~3.1x) when they fit naturally into the moment.",
          ].join("\n");

    const systemPrompt = [
      personaBlock,
      LANGUAGE_INSTRUCTIONS[language],
      cartContextLine,
      "Strict output & safety rules:",
      "- Reply in 1 to 2 short, natural spoken sentences max.",
      `- Aim to stay under ${LIVE_REPLY_TARGET_CHARS} characters so Bulbul audio speaks the full reply quickly without cutting off.`,
      "- No bullet points, no numbering, no markdown, no emojis, no wrapping quotes.",
      "- Speak rupees naturally for audio (e.g. '650 rupees' or the language's natural word instead of the ₹ symbol).",
      "- NEVER read out or invent numeric impulse scores (never say '3.5 out of 5', 'score', or 'rating').",
      "- NEVER ask for UPI PINs, OTPs, card numbers, CVVs, bank details, or passwords.",
    ].join("\n");

    const llmMessages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
      { role: "system", content: systemPrompt },
      ...history,
      { role: "user", content: userTranscript },
    ];

    const llmResponse = await sarvamFetch(
      "/v2/chat/completions",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "sarvam-105b",
          reasoning_effort: "none",
          max_tokens: 240,
          temperature: 0.72,
          messages: llmMessages,
        }),
      },
      { step: "Sarvam 105B Live", timeoutMs: 20_000 }
    );

    const llmData = (await llmResponse.json()) as ChatCompletionResponse;
    const rawReply = llmData.choices?.[0]?.message?.content ?? "";
    const assistantText = cleanSpokenReply(rawReply);

    if (!assistantText) {
      throw new SarvamApiError(
        "Sarvam 105B Live",
        "Sarvam 105B returned an empty reply.",
        502
      );
    }

    // 3. Synthesize reply with Bulbul v4 Flash (synthesizeSpeech safely enforces 250-char budget).
    let audioBase64: string | null = null;
    let audioMimeType: string | null = null;
    try {
      const tts = await synthesizeSpeech(assistantText, language);
      audioBase64 = tts.audioBase64;
      audioMimeType = tts.mimeType;
    } catch (ttsErr) {
      console.error("[/api/live-call]", {
        stage: "Bulbul TTS fallback",
        message: ttsErr instanceof Error ? ttsErr.message : String(ttsErr),
      });
    }

    return NextResponse.json(
      {
        userTranscript,
        assistantText,
        audioBase64,
        audioMimeType,
      },
      { status: 200 }
    );
  } catch (err) {
    if (err instanceof SarvamApiError) {
      console.error("[/api/live-call]", {
        stage: err.step,
        status: err.status,
        message: err.userMessage,
      });
    } else {
      console.error("[/api/live-call]", {
        stage: "live-call",
        message: err instanceof Error ? err.message : String(err),
      });
    }

    const status = err instanceof SarvamApiError ? err.status : 502;
    const message =
      status === 422
        ? "Didn't catch clear speech. Try speaking a bit closer or type your message."
        : status === 429
          ? "Too many live turns right now — pause for a second and try again."
          : status === 504
            ? "That turn timed out. Tap Speak Now to try again."
            : "Couldn't complete this live turn right now. Try again or type below.";

    return NextResponse.json({ error: message }, { status });
  }
}
