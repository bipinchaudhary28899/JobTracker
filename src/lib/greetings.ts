// The top of the dashboard: hello in one language after another, and a quote. The app's copy in mobile/src is the same file.

/** The word and its language code. The first one is what shows without animation. */
export const HELLOS = [
  ["Hello", "en"], ["नमस्ते", "hi"], ["Hola", "es"], ["வணக்கம்", "ta"], ["Bonjour", "fr"],
  ["নমস্কার", "bn"], ["こんにちは", "ja"], ["నమస్కారం", "te"], ["Hallo", "de"], ["नमस्कार", "mr"],
  ["안녕하세요", "ko"], ["નમસ્તે", "gu"], ["Ciao", "it"], ["ನಮಸ್ಕಾರ", "kn"], ["مرحبا", "ar"],
  ["നമസ്കാരം", "ml"], ["Olá", "pt"], ["ਸਤ ਸ੍ਰੀ ਅਕਾਲ", "pa"], ["你好", "zh"], ["ନମସ୍କାର", "or"],
  ["Merhaba", "tr"], ["آداب", "ur"], ["Jambo", "sw"],
] as const;
/** How long each hello stays. */
export const SWAP_MS = 2600;

/** Only sayings and quotes with a known source, so nobody is credited with something they never said. */
export type Quote = { text: string; by: string };

export const QUOTES: readonly Quote[] = [
  { text: "A journey of a thousand miles begins with a single step.", by: "Lao Tzu, Tao Te Ching" },
  { text: "Fall seven times, stand up eight.", by: "Japanese proverb" },
  { text: "Arise, awake, and stop not till the goal is reached.", by: "Swami Vivekananda" },
  { text: "You have a right to your work, but never to its fruits.", by: "Bhagavad Gita 2.47" },
  { text: "Our doubts are traitors, and make us lose the good we oft might win, by fearing to attempt.", by: "Shakespeare, Measure for Measure" },
  { text: "Great works are performed not by strength, but by perseverance.", by: "Samuel Johnson, Rasselas" },
  { text: "If there is no struggle, there is no progress.", by: "Frederick Douglass" },
  { text: "Chance favours only the prepared mind.", by: "Louis Pasteur" },
  { text: "The best way out is always through.", by: "Robert Frost, A Servant to Servants" },
  { text: "Drop by drop is the water pot filled.", by: "Dhammapada 122" },
  { text: "We suffer more often in imagination than in reality.", by: "Seneca, Letters 13" },
  { text: "Nothing great was ever achieved without enthusiasm.", by: "Ralph Waldo Emerson, Circles" },
  { text: "Little by little, the bird builds its nest.", by: "French proverb" },
  { text: "Even when fate is against you, effort pays its own wages.", by: "Thiruvalluvar, Tirukkural 619" },
  { text: "Meet with Triumph and Disaster, and treat those two impostors just the same.", by: "Rudyard Kipling, from If" },
  { text: "Well begun is half done.", by: "Greek proverb" },
  { text: "Constant dripping wears away the stone.", by: "Latin proverb" },
  { text: "Slow and steady wins the race.", by: "Aesop, The Tortoise and the Hare" },
];

/** Any quote but the one on screen. */
export function anotherQuote(now = -1, random = Math.random) {
  const i = Math.floor(random() * (now < 0 ? QUOTES.length : QUOTES.length - 1));
  return now >= 0 && i >= now ? i + 1 : i;
}
