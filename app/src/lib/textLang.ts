// A rough guess of the language a short text is written in, from its most
// common little words. Enough to keep posts in another language out of the
// main community feed; texts it can't tell (short, emoji, names) return null.

const WORDS: Record<string, string[]> = {
    es: ['el', 'la', 'los', 'las', 'de', 'que', 'y', 'en', 'un', 'una', 'es', 'por', 'con', 'para', 'mi', 'hoy', 'muy', 'pero', 'más', 'como', 'del', 'al', 'lo', 'se', 'ya', 'yo', 'entreno', 'día', 'semana', 'gracias'],
    en: ['the', 'and', 'is', 'to', 'of', 'in', 'my', 'it', 'for', 'with', 'this', 'that', 'on', 'today', 'was', 'i', 'you', 'are', 'just', 'but', 'so', 'workout', 'day', 'week', 'at', 'have', 'got', 'thanks'],
    pt: ['o', 'os', 'as', 'de', 'que', 'e', 'em', 'um', 'uma', 'é', 'por', 'com', 'para', 'meu', 'minha', 'hoje', 'muito', 'mas', 'mais', 'como', 'do', 'da', 'no', 'na', 'não', 'treino', 'dia', 'semana', 'obrigado'],
    fr: ['le', 'la', 'les', 'de', 'des', 'et', 'est', 'en', 'un', 'une', 'pour', 'avec', 'mon', 'ma', 'aujourd', 'très', 'mais', 'plus', 'je', 'du', 'au', 'pas', 'séance', 'jour', 'semaine', 'merci'],
    de: ['der', 'die', 'das', 'und', 'ist', 'zu', 'ich', 'mit', 'für', 'auf', 'heute', 'nicht', 'ein', 'eine', 'mein', 'sehr', 'aber', 'auch', 'tag', 'woche', 'danke'],
    it: ['il', 'lo', 'la', 'gli', 'le', 'di', 'che', 'e', 'è', 'per', 'con', 'mio', 'mia', 'oggi', 'molto', 'ma', 'più', 'del', 'della', 'non', 'giorno', 'settimana', 'grazie'],
};
const SETS = Object.fromEntries(Object.entries(WORDS).map(([k, v]) => [k, new Set(v)]));

export const guessLang = (text: string): string | null => {
    const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
    if (words.length < 4) return null;
    const scores = Object.entries(SETS).map(([lang, set]) => [lang, words.filter(w => set.has(w)).length] as const).sort((a, b) => b[1] - a[1]);
    const [[best, top], [, second]] = scores;
    // Clear winner only: enough hits and well ahead of the next language.
    return top >= 2 && top >= second * 2 ? best : null;
};

// Whether a text is clearly in a language other than `lang`.
export const otherLanguage = (text: string, lang: string) => {
    const guess = guessLang(text);
    return guess !== null && guess !== lang;
};
