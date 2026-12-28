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
      te: {
        parent: `సరే, ఈసారి ${p} ఖర్చు నిజంగా అవసరమే అనిపిస్తుంది. కానీ కొన్నాక సరిగ్గా వాడాలి, పక్కన పడేయకు!`,
        friend: `నిజంగా చెప్పాలంటే ఈ ${p} చాలా ఉపయోగకరంగానే ఉంది. ఇంట్లో ముందే ఇంకొకటి లేకపోతే హాయిగా తీసేసుకో.`,
      },
      kn: {
        parent: `ಸರಿ, ಈ ಬಾರಿ ${p} ಖರ್ಚು ನಿಜಕ್ಕೂ ಅಗತ್ಯ ಅನ್ನಿಸುತ್ತದೆ. ಆದರೆ ತಗೊಂಡ ಮೇಲೆ ಸರಿಯಾಗಿ ಬಳಸಬೇಕು, ಸುಮ್ಮನೆ ಮೂಲೆಗೆ ಹಾಕಬೇಡ!`,
        friend: `ನಿಜ ಹೇಳಬೇಕೆಂದರೆ ಈ ${p} ಒಳ್ಳೆಯ ನಿರ್ಧಾರವೇ. ಮನೆಯಲ್ಲಿ ಈಗಾಗಲೇ ಇನ್ನೊಂದು ಇಲ್ಲದಿದ್ದರೆ ಖಂಡಿತ ತಗೋ.`,
      },
      bn: {
        parent: `ঠিক আছে, এইবার এই ${p} খরচটা সত্যিই দরকারি মনে হচ্ছে। কিন্তু কিনে ঠিকমতো ব্যবহার করবে, ফেলে রাখবে না!`,
        friend: `সত্যি বলতে ${p} খরচটা বেশ যুক্তিসঙ্গত লাগছে। বাড়িতে আগে থেকেই আরেকটা না থাকলে নিয়ে নিতে পারো।`,
      },
      mr: {
        parent: `ठीक आहे, यावेळेस हा ${p} चा खर्च खरंच गरजेचा वाटतोय. पण घेतल्यावर नीट वापर, नाहीतर पुढच्या महिन्यात काही मागू नकोस!`,
        friend: `खरं सांगायचं तर ${p} ही गुंतवणूक चांगली वाटतेय. घरात आधीच दुसरं नसेल तर बिनधास्त घे.`,
      },
      gu: {
        parent: `સારું, આ વખતે આ ${p} નો ખર્ચ ખરેખર કામનો લાગે છે. પણ લીધા પછી સરખો ઉપયોગ કરજે, ખૂણામાં મૂકી ન દેતો!`,
        friend: `સાચું કહું તો ${p} અહીં વ્યાજબી લાગે છે. ઘરમાં પહેલેથી બીજું ન હોય તો આરામથી લઈ લે.`,
      },
      pa: {
        parent: `ਚੱਲ ਠੀਕ ਹੈ, ਇਸ ਵਾਰ ਇਹ ${p} ਦਾ ਖਰਚਾ ਸੱਚੀਂ ਜ਼ਰੂਰੀ ਲੱਗ ਰਿਹਾ ਹੈ। ਪਰ ਲੈ ਕੇ ਸਹੀ ਤਰ੍ਹਾਂ ਵਰਤਣਾ, ਐਵੇਂ ਰੱਖ ਨਾ ਛੱਡੀਂ!`,
        friend: `ਸੱਚ ਦੱਸਾਂ ਤਾਂ ${p} ਇੱਥੇ ਵਧੀਆ ਫੈਸਲਾ ਲੱਗ ਰਿਹਾ ਹੈ। ਜੇ ਘਰ ਪਹਿਲਾਂ ਤੋਂ ਨਹੀਂ ਪਿਆ ਤਾਂ ਬੇਝਿਜਕ ਲੈ ਲੈ।`,
      },
      od: {
        parent: `ଠିକ୍ ଅଛି, ଏଥର ଏହି ${p} ଖର୍ଚ୍ଚଟା ସତରେ ଦରକାରୀ ଲାଗୁଛି। କିନ୍ତୁ କିଣିଲା ପରେ ଠିକ୍ ଭାବରେ ବ୍ୟବହାର କରିବ, ଏମିତି ଫୋପାଡ଼ି ଦେବ ନାହିଁ!`,
        friend: `ସତ କହିଲେ ${p} ଏଠାରେ ଭଲ ନିଷ୍ପତ୍ତି ଲାଗୁଛି। ଘରେ ଆଗରୁ ଆଉ ଗୋଟିଏ ନଥିଲେ ଆରାମରେ ନେଇଯାଅ।`,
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
    te: {
      parent: `ఫోన్ పక్కన పెట్టు—${p} అంటే ${coffees} ఫిల్టర్ కాఫీలు లేదా ${sipUnits} SIP డబ్బు క్షణికావేశంలో పోతోంది. యాప్ మూసి నిద్రపో!`,
      friend: `ఈ ${p} ఇప్పుడే బాగా అనిపించవచ్చు, కానీ అది ${coffees} కాఫీల ఖర్చు. విష్‌లిస్ట్‌లో పెట్టి రేపు ఉదయం మళ్ళీ ఆలోచించు.`,
    },
    kn: {
      parent: `ಫೋನ್ ಕೆಳಗಿಡು—${p} ಅಂದರೆ ${coffees} ಫಿಲ್ಟರ್ ಕಾಫಿ ಅಥವಾ ${sipUnits} SIP ಹಣ ಕ್ಷಣಿಕ ಆಸೆಗೆ ವ್ಯರ್ಥವಾಗುತ್ತಿದೆ. ಆ್ಯಪ್ ಮುಚ್ಚಿ ಮಲಗು!`,
      friend: `ಈ ${p} ಈಗ ತುಂಬಾ ಆಕರ್ಷಕ ಅನ್ನಿಸಬಹುದು, ಆದರೆ ಅದು ${coffees} ಕಾಫಿ ಖರ್ಚು. ನಾಳೆ ಬೆಳಗ್ಗೆ ತನಕ ಕಾದು ನೋಡು, ಮನಸ್ಸು ಬದಲಾಗಬಹುದು.`,
    },
    bn: {
      parent: `ফোনটা রাখো—${p} মানে ${coffees} কাপ চা বা ${sipUnits} SIP-এর টাকা দশ মিনিটের শখে উড়ে যাচ্ছে। অ্যাপ বন্ধ করে ঘুমিয়ে পড়ো!`,
      friend: `এই ${p} এখন খুব লোভনীয় লাগছে, কিন্তু এটা ${coffees} কফির সমান খরচ। আজ থাক, কাল সকালেও ইচ্ছা থাকলে দেখা যাবে।`,
    },
    mr: {
      parent: `फोन बाजूला ठेव—${p} म्हणजे ${coffees} कटिंग चहा किंवा ${sipUnits} SIP चे पैसे क्षणाच्या मोहात वाया जाणार. अ‍ॅप बंद कर आणि झोप!`,
      friend: `हे ${p} आत्ता भारी वाटतंय, पण ते ${coffees} कॉफी इतके पैसे आहेत. उद्या सकाळपर्यंत थांब, खरंच गरज वाटली तर बघू.`,
    },
    gu: {
      parent: `ફોન નીચે મૂકો—${p} એટલે ${coffees} કપ ચા કે ${sipUnits} SIP ના પૈસા થોડી મિનિટના શોખમાં જશે. એપ બંધ કરીને સૂઈ જાઓ!`,
      friend: `આ ${p} અત્યારે બહુ મસ્ત લાગે છે, પણ એ ${coffees} કોફી જેટલો ખર્ચ છે. કાલે સવાર સુધી રાહ જુઓ, પછી નક્કી કરજો.`,
    },
    pa: {
      parent: `ਫ਼ੋਨ ਥੱਲੇ ਰੱਖ—${p} ਮਤਲਬ ${coffees} ਕੱਪ ਚਾਹ ਜਾਂ ${sipUnits} SIP ਦੇ ਪੈਸੇ ਦਸ ਮਿੰਟ ਦੇ ਸ਼ੌਕ ਵਿੱਚ ਜਾ ਰਹੇ ਹਨ। ਐਪ ਬੰਦ ਕਰਕੇ ਸੌਂ ਜਾ!`,
      friend: `ਯਾਰ, ਇਹ ${p} ਹੁਣ ਬੜਾ ਵਧੀਆ ਲੱਗ ਰਿਹਾ ਹੈ, ਪਰ ਇਹ ${coffees} ਕਾਫੀਆਂ ਦਾ ਖਰਚਾ ਹੈ। ਕੱਲ੍ਹ ਸਵੇਰ ਤੱਕ ਰੁਕ ਜਾ, ਫਿਰ ਦੇਖਦੇ ਹਾਂ।`,
    },
    od: {
      parent: `ଫୋନ୍ ରଖ—${p} ମାନେ ${coffees} କପ୍ ଚା କିମ୍ବା ${sipUnits} SIP ଟଙ୍କା କ୍ଷଣିକ ମୋହରେ ଯିବ। ଆପ୍ ବନ୍ଦ କରି ଶୋଇପଡ଼!`,
      friend: `ଏହି ${p} ଏବେ ବହୁତ ଭଲ ଲାଗୁଛି, କିନ୍ତୁ ସେଇଟା ${coffees} କଫି ଖର୍ଚ୍ଚ। ଆସନ୍ତାକାଲି ସକାଳ ଯାଏଁ ଅପେକ୍ଷା କର, ତା'ପରେ ଭାବିବ।`,
    },
  };

  return capVerdict(impulseVerdicts[language][persona]);
}

export function buildMockTranslation(
  text: string,
  targetLanguage: Language
): string {
  const samplePriceMatch = text.match(/₹[\d,]+/);
  const price = samplePriceMatch
    ? Number(samplePriceMatch[0].replace(/[₹,]/g, ""))
    : 649;
  const fallback = buildVerdict(
    targetLanguage,
    "parent",
    Number.isFinite(price) && price > 0 ? price : 649,
    "Late-Night Craving"
  );
  return capVerdict(fallback);
}

export function buildMockTransliteration(
  text: string,
  sourceLanguage: Language
): string {
  const priceMatch = text.match(/₹[\d,]+/);
  const price = priceMatch ? priceMatch[0] : "₹649";

  const mockRoman: Partial<Record<Language, string>> = {
    hi: `Phone rakh do beta — ${price} yaani kai cutting chai ya ek SIP ki kist sirf 10-minute ke shauk mein uda rahe ho. Chupchaap app band karo aur so jao!`,
    ml: `Phone thazhe vaykkoo — ${price} ennal ethrayo filter coffee allengil SIP thuka oru nimishathe mohathil kalayukayanu. App adachu kidannurangoo!`,
    ta: `Phone-a keezhe vai — ${price} enbadhu neraya filter coffee illaina SIP panam veena pora maari. App-a moodittu nimmathiya thoongu!`,
    te: `Phone pakkana pettu — ${price} ante chala filter coffeelu ledha SIP dabbu kshanikaavesamlo pothondi. App moosi nidrapo!`,
    kn: `Phone kelagidu — ${price} andare eshto filter coffee athava SIP hana kshanika aasege vyarthavaaguthide. App muchi malagu!`,
    bn: `Phone-ta rakho — ${price} maane onek cup cha ba SIP-er taka dosh minute-er shokhe ure jacche. App bondho kore ghumiye poro!`,
    mr: `Phone baajula thev — ${price} mhanje kiti cutting chaha kinva SIP che paise kshanachya mohat vaaya jaanar. App band kar aani jhop!`,
    gu: `Phone neeche muko — ${price} etle ketla cup cha ke SIP na paisa thodi minute-na shokh ma jashe. App bandh karine sui jaao!`,
    pa: `Phone thalle rakh — ${price} matlab kai cup cha ya SIP de paise das minute de shauk vich ja rahe han. App band karke saun ja!`,
    od: `Phone rakha — ${price} maane kete cup cha kimba SIP tanka kshanika mohare jiba. App banda kari soipada!`,
  };

  return (
    mockRoman[sourceLanguage] ??
    `[Roman preview] ${text.replace(/[^\x20-\x7E₹]/g, "").replace(/\s+/g, " ").trim() || "App band karo aur so jao!"}`
  );
}

export type AlternativeCategory = "food" | "shopping" | "habit";

export interface AlternativeLink {
  label: "Swiggy" | "Amazon" | "Flipkart";
  url: string;
}

export interface MockAlternative {
  title: string;
  reason: string;
  savingsInr: number;
  category: AlternativeCategory;
  searchQuery: string;
  links: AlternativeLink[];
}

export function sanitizeSearchQuery(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const cleaned = raw
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/["'“”`<>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  return cleaned.split(" ").slice(0, 5).join(" ").slice(0, 60).trim();
}

export function buildShoppingLinks(
  category: AlternativeCategory,
  searchQuery: string
): AlternativeLink[] {
  const cleanQuery = sanitizeSearchQuery(searchQuery);
  if (!cleanQuery || category === "habit") return [];

  const encoded = encodeURIComponent(cleanQuery);
  if (category === "food") {
    return [
      {
        label: "Swiggy",
        url: `https://www.swiggy.com/search?query=${encoded}`,
      },
    ];
  }

  return [
    {
      label: "Amazon",
      url: `https://www.amazon.in/s?k=${encoded}`,
    },
    {
      label: "Flipkart",
      url: `https://www.flipkart.com/search?q=${encoded}`,
    },
  ];
}

export function buildMockAlternatives(
  item: string,
  price: number
): MockAlternative[] {
  const basePrice = Number.isFinite(price) && price > 0 ? Math.round(price) : 649;
  const isFood =
    /pizza|burger|biryani|swiggy|zomato|cake|dessert|garlic|momos|fries|food/i.test(
      item
    );

  if (isFood) {
    return [
      {
        title: "Order a lighter single-serve combo",
        reason:
          "Swap oversized loaded crusts for a simpler single pizza or roll under budget.",
        savingsInr: Math.max(50, Math.round(basePrice * 0.45)),
        category: "food",
        searchQuery: "veg margherita pizza single",
        links: buildShoppingLinks("food", "veg margherita pizza single"),
      },
      {
        title: "Grab a quick local bakery snack",
        reason:
          "A plain garlic bun or masala sandwich scratches the same craving for much less.",
        savingsInr: Math.max(50, Math.round(basePrice * 0.65)),
        category: "food",
        searchQuery: "cheese garlic bread sandwich",
        links: buildShoppingLinks("food", "cheese garlic bread sandwich"),
      },
      {
        title: "Drink water & wait 20 minutes",
        reason:
          "Late-night cravings fade fast—if you still want it tomorrow lunch, order without guilt.",
        savingsInr: basePrice,
        category: "habit",
        searchQuery: "",
        links: [],
      },
    ];
  }

  const baseQuery = sanitizeSearchQuery(
    item
      .replace(/limited[- ]edition|premium|luxury|pro|ultra/gi, "")
      .replace(/\s+/g, " ")
  );

  return [
    {
      title: "Check a solid budget alternative",
      reason:
        "Value Indian brands often deliver 85% of the utility at half the MRP.",
      savingsInr: Math.max(100, Math.round(basePrice * 0.5)),
      category: "shopping",
      searchQuery: baseQuery ? `budget ${baseQuery}` : "budget desk accessories",
      links: buildShoppingLinks(
        "shopping",
        baseQuery ? `budget ${baseQuery}` : "budget desk accessories"
      ),
    },
    {
      title: "Compare refurbished or open-box deals",
      reason:
        "Amazon Renewed or Flipkart Value listings routinely trim 25–40% off retail.",
      savingsInr: Math.max(100, Math.round(basePrice * 0.35)),
      category: "shopping",
      searchQuery: baseQuery || "refurbished electronics",
      links: buildShoppingLinks("shopping", baseQuery || "refurbished electronics"),
    },
    {
      title: "Wishlist and wait 48 hours",
      reason:
        "Most upgrade urges fade once the reel hype wears off—buy only if it still matters.",
      savingsInr: basePrice,
      category: "habit",
      searchQuery: "",
      links: [],
    },
  ];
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
