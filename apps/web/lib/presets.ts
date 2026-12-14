/**
 * Preset narrator voices (no cloning). Rendered with Gemini 3.8 Flash TTS via OpenRouter /audio/speech,
 * steered by natural-language `instructions`. Set PRESET_TTS_MODEL to use a different model.
 */
export const SCRIPT_LANGUAGES = ["hinglish", "hindi", "bengali", "gujarati", "marathi", "en-IN"] as const;
export type ScriptLanguage = (typeof SCRIPT_LANGUAGES)[number];

export const SAMPLE_LANGUAGE_TAGS: Record<ScriptLanguage, string> = {
  hinglish: "hi-Latn",
  hindi: "hi",
  bengali: "bn",
  gujarati: "gu-IN",
  marathi: "mr-IN",
  "en-IN": "en-IN",
};

export type VoicePreset = {
  id: string;
  label: string;
  language: ScriptLanguage;
  languageLabel: string;
  gender: "female" | "male";
  blurb: string;
  voice: string; // Gemini prebuilt voice
  instructions: string;
  sample: string; // preview line, in the preset's language
};

const PACE = "Pace it like a patient teacher: short pause at commas, a longer thoughtful pause at every ellipsis (...), lift your voice on questions, and lean into the key word of each sentence. Never rush.";

export const PRESETS: VoicePreset[] = [
  {
    id: "hinglish-f", label: "Ananya", language: "hinglish", languageLabel: "Hinglish", gender: "female",
    blurb: "Friendly didi explaining over chai. Mixes Hindi and English naturally.",
    voice: "Kore",
    instructions: `You are a warm, curious young Indian teacher speaking natural Hinglish, the way urban Indians actually talk, switching smoothly between Hindi and English. Hindi words get native Hindi pronunciation; English words get a soft Indian English accent. Sound genuinely excited when the idea clicks. ${PACE}`,
    sample: "Toh dekho, yahan pe jo graph hai na... woh actually batata hai ki gas kitna kaam karti hai. Simple hai, right?",
  },
  {
    id: "hinglish-m", label: "Rohan", language: "hinglish", languageLabel: "Hinglish", gender: "male",
    blurb: "Chill senior who makes hard topics feel easy.",
    voice: "Puck",
    instructions: `You are a relaxed, encouraging young Indian man explaining to a junior in natural Hinglish, switching smoothly between Hindi and English. Native Hindi pronunciation for Hindi words, Indian English accent for English words. Playful, confident, a little humorous. ${PACE}`,
    sample: "Arre, ek second ruko... agar hum isko thoda sa aur push karein, toh kya hoga? Chalo, dekhte hain.",
  },
  {
    id: "hindi-f", label: "Meera", language: "hindi", languageLabel: "Hindi", gender: "female",
    blurb: "Clear, gentle shuddh-ish Hindi for classroom-style explanations.",
    voice: "Aoede",
    instructions: `You are a gentle, clear Hindi teacher speaking standard Hindi with natural, native pronunciation. Warm and expressive, like a favourite school teacher telling a story. ${PACE}`,
    sample: "चलो, एक पल रुककर सोचते हैं... आखिर ये क्षेत्रफल इतनी तेज़ी से क्यों बढ़ रहा है?",
  },
  {
    id: "hindi-m", label: "Arjun", language: "hindi", languageLabel: "Hindi", gender: "male",
    blurb: "Deep, steady Hindi narration with a storyteller's rhythm.",
    voice: "Charon",
    instructions: `You are a calm, deep-voiced Hindi narrator with native pronunciation, like a documentary storyteller. Steady and reassuring, with dramatic pauses before the big reveal. ${PACE}`,
    sample: "और यहीं पर... सारी बात साफ़ हो जाती है। यही है असली चाबी।",
  },
  {
    id: "bengali-f", label: "Riya", language: "bengali", languageLabel: "Bengali", gender: "female",
    blurb: "Soft, warm Bengali, like a favourite didimoni.",
    voice: "Kore",
    instructions: `You are a warm, gentle Bengali teacher speaking natural spoken Bangla (Kolkata standard) with native Bengali pronunciation. Technical English terms keep a soft Indian English accent. Encouraging and expressive. ${PACE}`,
    sample: "চলো, একটু থেমে ভাবি... এই ক্ষেত্রফলটা এত তাড়াতাড়ি বাড়ছে কেন, বলো তো?",
  },
  {
    id: "bengali-m", label: "Sourav", language: "bengali", languageLabel: "Bengali", gender: "male",
    blurb: "Calm, steady Bengali with a storyteller's rhythm.",
    voice: "Charon",
    instructions: `You are a calm, friendly Bengali dada explaining in natural spoken Bangla (Kolkata standard) with native pronunciation. Steady and reassuring, with a pause before the key insight. ${PACE}`,
    sample: "আর ঠিক এখানেই... পুরো ব্যাপারটা পরিষ্কার হয়ে যায়। এটাই আসল চাবিকাঠি।",
  },
  {
    id: "gujarati-f", label: "Kavya", language: "gujarati", languageLabel: "Gujarati", gender: "female",
    blurb: "Warm, clear Gujarati for step-by-step explanations.",
    voice: "Kore",
    instructions: `Speak in natural Gujarati with native pronunciation. Sound like a warm, encouraging teacher who gives students time to think. ${PACE}`,
    sample: "ચાલો, એક ક્ષણ રોકાઈને વિચારીએ... આ લંબચોરસનું ક્ષેત્રફળ આટલું ઝડપથી કેમ વધી રહ્યું છે?",
  },
  {
    id: "gujarati-m", label: "Dhruv", language: "gujarati", languageLabel: "Gujarati", gender: "male",
    blurb: "Calm, steady Gujarati with time to think.",
    voice: "Charon",
    instructions: `Speak in natural Gujarati with native pronunciation. Explain with a calm, steady delivery and pause before the key idea. ${PACE}`,
    sample: "હવે આ રેખા પર ધ્યાન આપો... આપણે જમણી તરફ જઈએ ત્યારે તેની ઊંચાઈ કેવી રીતે બદલાય છે?",
  },
  {
    id: "marathi-f", label: "Gauri", language: "marathi", languageLabel: "Marathi", gender: "female",
    blurb: "Friendly, expressive Marathi for classroom explanations.",
    voice: "Aoede",
    instructions: `Speak in natural Marathi with native pronunciation. Explain like a friendly, expressive teacher who invites students to think through each step. ${PACE}`,
    sample: "चला, क्षणभर थांबून विचार करूया... या आयताचं क्षेत्रफळ इतक्या वेगाने का वाढतंय?",
  },
  {
    id: "marathi-m", label: "Omkar", language: "marathi", languageLabel: "Marathi", gender: "male",
    blurb: "Measured, reassuring Marathi for working through each step.",
    voice: "Charon",
    instructions: `Speak in natural Marathi with native pronunciation. Keep a measured, reassuring tone and give the learner time to follow each step. ${PACE}`,
    sample: "आता या रेषेकडे लक्ष द्या... उजवीकडे जाताना तिची उंची कशी बदलते?",
  },
  {
    id: "enin-f", label: "Priya", language: "en-IN", languageLabel: "English (Indian)", gender: "female",
    blurb: "Crisp Indian English, bright and engaging.",
    voice: "Leda",
    instructions: `You are a bright, engaging teacher speaking English with a natural, educated Indian accent (Indian English intonation and rhythm, not American or British). Curious and encouraging. ${PACE}`,
    sample: "Now, here's the beautiful part... notice how the area grows as we stretch the rectangle. Isn't that neat?",
  },
  {
    id: "enin-m", label: "Vikram", language: "en-IN", languageLabel: "English (Indian)", gender: "male",
    blurb: "Calm Indian English, like a favourite professor.",
    voice: "Orus",
    instructions: `You are a calm, thoughtful professor speaking English with a natural Indian accent and Indian English rhythm. Measured and warm, building suspense before key insights. ${PACE}`,
    sample: "Let's slow down here, because this is the key idea... and once you see it, you can't unsee it.",
  },
];

/** The narrator used whenever a cloned voice isn't available. */
export const DEFAULT_PRESET = "hinglish-f";

export const presetById = (id: string | undefined) => PRESETS.find((p) => p.id === id);
