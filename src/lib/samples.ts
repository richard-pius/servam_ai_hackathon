import {
  EvaluateResponse,
  formatINR,
  Language,
  Persona,
  PRISM_CATEGORIES,
  PrismCategory,
  TTS_MAX_CHARS,
} from "./types";

export interface SampleCart {
  id: "swiggy" | "amazon";
  shortLabel: string;
  badge: string;
  itemName: string;
  price: number;
  pitchText: string;
}

export const SAMPLE_CARTS: readonly SampleCart[] = [
  {
    id: "swiggy",
    shortLabel: "Swiggy",
    badge: "Swiggy Late-Night Cart",
    itemName: "Loaded Cheese Burst Pizza + Garlic Bread",
    price: 649,
    pitchText:
      "It's 11:30 PM and I'm tired after work, feels like I really deserve a treat tonight.",
  },
  {
    id: "amazon",
    shortLabel: "Amazon",
    badge: "Amazon Impulse Cart",
    itemName: "Limited-Edition RGB Mechanical Keycaps",
    price: 2499,
    pitchText:
      "Saw these on a reel, only 3 left in stock and my desk setup looks way too plain.",
  },
] as const;

export function capVerdict(text: string): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned.length <= TTS_MAX_CHARS) return cleaned;
  return `${cleaned.slice(0, TTS_MAX_CHARS - 1).trimEnd()}…`;
}

function normalizeProbabilities(
  weights: Record<PrismCategory, number>
): Record<PrismCategory, number> {
  const total = PRISM_CATEGORIES.reduce((sum, key) => sum + weights[key], 0) || 1;
  const raw = PRISM_CATEGORIES.map((key) => ({
    key,
    exact: (weights[key] / total) * 100,
    rounded: Math.floor((weights[key] / total) * 100),
  }));
  let remainder = 100 - raw.reduce((sum, item) => sum + item.rounded, 0);
  raw
    .slice()
    .sort((a, b) => (b.exact - b.rounded) - (a.exact - a.rounded))
    .forEach((item) => {
      if (remainder > 0) {
        item.rounded += 1;
        remainder -= 1;
      }
    });

  return raw.reduce(
    (acc, item) => {
      acc[item.key] = item.rounded;
      return acc;
    },
    {} as Record<PrismCategory, number>
  );
}

function scoreCart(item: string, price: number, pitch: string): {
  probabilities: Record<PrismCategory, number>;
  topCategory: PrismCategory;
  impulseScore: 1 | 2 | 3 | 4 | 5;
} {
  const haystack = `${item} ${pitch}`.toLowerCase();

  const isFood =
    /pizza|burger|biryani|swiggy|zomato|cake|dessert|ice cream|midnight|crav|hungry|late|11:\d\d|12:\d\d|garlic bread|momos|fries|treat tonight/.test(
      haystack
    );
  const isFomo =
    /reel|limited|sale|stock|left|viral|trending|keycap|rgb|sneaker|shoe|watch|myntra|amazon|setup|glow|drop|offer|discount/.test(
      haystack
    );
  const isNeed =
    /medicine|grocery|groceries|rent|textbook|book|charger|cable|milk|vegetables|replacement|broken|repair|urgent|exam|work laptop|office chair/.test(
      haystack
    );

  const weights: Record<PrismCategory, number> = isFood
    ? {
        "Genuine Need": 9,
        "Late-Night Craving": 66,
        "Pure FOMO": 17,
        "Budget Safe": 8,
      }
    : isFomo
      ? {
          "Genuine Need": 9,
          "Late-Night Craving": 8,
          "Pure FOMO": 71,
          "Budget Safe": 12,
        }
      : isNeed
        ? {
            "Genuine Need": 56,
            "Late-Night Craving": 6,
            "Pure FOMO": 10,
            "Budget Safe": 28,
          }
        : price > 1500
          ? {
              "Genuine Need": 18,
              "Late-Night Craving": 14,
              "Pure FOMO": 52,
              "Budget Safe": 16,
            }
          : {
              "Genuine Need": 28,
              "Late-Night Craving": 18,
              "Pure FOMO": 24,
              "Budget Safe": 30,
            };

  const probabilities = normalizeProbabilities(weights);
  const topCategory = PRISM_CATEGORIES.reduce((best, key) =>
    probabilities[key] > probabilities[best] ? key : best
  );

  let impulseScore: 1 | 2 | 3 | 4 | 5 = 3;
  if (topCategory === "Genuine Need") {
    impulseScore = price > 2500 ? 2 : 1;
  } else if (topCategory === "Budget Safe") {
    impulseScore = 2;
  } else if (topCategory === "Late-Night Craving") {
    impulseScore = price >= 500 ? 4 : 3;
  } else {
    impulseScore = price >= 1800 ? 5 : 4;
  }

  return { probabilities, topCategory, impulseScore };
}

function buildVerdict(
  language: Language,
  persona: Persona,
  price: number,
  topCategory: PrismCategory
): string {
  const coffees = Math.max(2, Math.round(price / 35));
  const sipUnits = Math.max(1, Math.round(price / 500));
  const p = formatINR(price);

  if (topCategory === "Genuine Need" || topCategory === "Budget Safe") {
    const safeVerdicts: Record<Language, Record<Persona, string>> = {
      en: {
        parent: `Fine, for once this ${p} actually makes sense instead of random app nonsense. Just make sure you use it properly before buying another one!`,
        friend: `Honestly, ${p} here looks pretty sensible and worth about ${coffees} filter coffees of real value. Go ahead—just double-check you don't already own a backup.`,
      },
      hi: {
        parent: `चलो ठीक है, पहली बार यह ${p} का खर्च सच में काम का लग रहा है। अब इसे सही से इस्तेमाल करना, वरना अगले महीने कोई नई चीज़ मत मांगना!`,
        friend: `यार, ${p} का यह सामान सही में ज़रूरी लग रहा है, वेस्ट खर्च नहीं है। बस एक बार चेक कर लो कि घर में पहले से दूसरा तो नहीं पड़ा।`,
      },
      hinglish: {
        parent: `Chalo theek hai, pehli baar yeh ${p} ka kharcha genuinely kaam ka lag raha hai. Isko properly use karna, aur agle mahine naya excuse mat laana!`,
        friend: `Honestly yaar, ${p} is fairly reasonable here—doesn't scream impulse buy at all. Just check you don't already have one lying around, then grab it.`,
      },
      ml: {
        parent: `ശരി, ഇത്തവണ ഈ ${p} ചിലവാക്കുന്നത് അത്യാവശ്യത്തിനാണെന്ന് തോന്നുന്നു. വാങ്ങിക്കോ, പക്ഷേ കൃത്യമായി ഉപയോഗിക്കണം, വെറുതെ അലമാരയിൽ വയ്ക്കരുത്!`,
        friend: `ഈ ${p} ചിലവ് കണ്ടിട്ട് നല്ല തീരുമാനമാണെന്ന് തോന്നുന്നു. വീട്ടിൽ പഴയതൊന്നും വെറുതെ കിടപ്പില്ലെങ്കിൽ ധൈര്യമായി വാങ്ങിക്കോ.`,
      },
      ta: {
        parent: `சரி, இந்த ஒரு முறை ${p} செலவு நியாயமா தான் தெரியுது. ஆனா வாங்கிட்டு ஒழுங்கா பயன்படுத்தணும், சும்மா ஓரமா வச்சிடாத!`,
        friend: `உண்மையா சொல்லணும்னா ${p}க்கு இது நல்லா பயனுள்ளதா தான் இருக்கு. ஏற்கனவே வீட்டுல ஒன்னு இல்லையான்னு பார்த்துட்டு தாராளமா வாங்கு.`,
      },
    };
    return capVerdict(safeVerdicts[language][persona]);
  }

  const impulseVerdicts: Record<Language, Record<Persona, string>> = {
    en: {
      parent: `Put the phone down—${p} is ${coffees} filter coffees or ${sipUnits} SIP nudge gone for a 10-minute dopamine hit. Close the app and sleep on it tonight!`,
      friend: `${p} feels tempting right now, which is about ${coffees} filter coffees you could save for something way better. Park it in your wishlist and check tomorrow morning.`,
    },
    hi: {
      parent: `फ़ोन रख दो बेटा—${p} यानी ${coffees} कटिंग चाय या ${sipUnits} SIP की किस्त बस दस मिनट के शौक में उड़ा रहे हो। चुपचाप ऐप बंद करो और सो जाओ!`,
      friend: `भाई, ${p} अभी बस मूड की वजह से अच्छा लग रहा है, यह ${coffees} कॉफ़ी के बराबर है। आज छोड़ दो, कल सुबह सच में मन हुआ तो देखना।`,
    },
    hinglish: {
      parent: `Arre phone rakho—${p} matlab ${coffees} filter coffees ya ${sipUnits} SIP ka paisa sirf 10-minute FOMO mein ja raha hai. Close the app and go to sleep!`,
      friend: `Yaar, ${p} is totally a late-night/reel vibe—that's easily ${coffees} filter coffees gone. Wait 24 hours; if you still want it tomorrow, we'll talk.`,
    },
    ml: {
      parent: `ഫോൺ താഴെ വയ്ക്ക്—${p} എന്നാൽ ${coffees} ഫിൽറ്റർ കോഫിയോ ${sipUnits} SIP തുകയോ ഒരു നിമിഷത്തെ മോഹത്തിൽ കളയുകയാണ്. ആപ്പ് അടച്ച് കിടന്നുറങ്ങൂ!`,
      friend: `ഈ ${p} ഇപ്പോൾ വല്ലാത്ത കൊതി തോന്നും, പക്ഷേ അത് ${coffees} ചായയുടെ കാശാണ്. ഇന്ന് മാറ്റിവയ്ക്ക്, നാളെയും വേണമെന്ന് തോന്നിയാൽ മാത്രം വാങ്ങാം.`,
    },
    ta: {
      parent: `போனை கீழே வை—${p} என்பது ${coffees} பில்டர் காபி அல்லது ${sipUnits} SIP பணம் வீணா போறது மாதிரி. ஆப்பை மூடிட்டு நிம்மதியா தூங்கு!`,
      friend: `இந்த ${p} இப்போதைக்கு ரொம்ப டெம்ப்ட் பண்ணுது, ஆனா அது ${coffees} காபி செலவுடா. நாளை காலை வரைக்கும் வெயிட் பண்ணிப் பாரு, தானா தெளிவாகிடும்.`,
    },
  };

  return capVerdict(impulseVerdicts[language][persona]);
}

export interface MockEvaluationInput {
  itemName: string;
  price: number;
  pitchText: string;
  source: "screenshot" | "manual" | "sample";
  language: Language;
  persona: Persona;
}

export function buildMockEvaluation(
  input: MockEvaluationInput
): EvaluateResponse {
  const safeItem = input.itemName.trim() || "Mystery Cart Item";
  const safePrice =
    Number.isFinite(input.price) && input.price > 0 ? Math.round(input.price) : 649;
  const safePitch =
    input.pitchText.trim() || "It looked really good right now so I added it to my cart.";

  const { probabilities, topCategory, impulseScore } = scoreCart(
    safeItem,
    safePrice,
    safePitch
  );

  return {
    mode: "mock",
    extractedItem: safeItem,
    extractedPrice: safePrice,
    source: input.source,
    transcriptEn: safePitch,
    probabilities,
    topCategory,
    impulseScore,
    verdict: buildVerdict(input.language, input.persona, safePrice, topCategory),
    language: input.language,
    persona: input.persona,
    audioBase64: null,
  };
}
