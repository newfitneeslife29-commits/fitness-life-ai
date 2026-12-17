// The App Store promotional text once the free Premium promotion is over
// (store/textos-tiendas.md has the one that announces it until January 15).
// Used by ios-promo-text.mjs on January 16 and by ios-submit-review.mjs for
// any version sent after that.
export const PROMO_END = Date.parse('2027-01-16T04:59:59Z');

export const AFTER_PROMO = {
    es: 'Premium con el primer mes gratis. Además: Reto de 21 días gratis, calorías con una foto de tu plato y más de 800 ejercicios con animaciones.',
    en: 'Try Premium with your first month free. Plus: the free 21-Day Challenge, calories from a photo of your plate and 800+ exercises with animations.',
    pt: 'Premium com o primeiro mês grátis. E mais: Desafio de 21 dias grátis, calorias com uma foto do prato e mais de 800 exercícios com animações.',
};

// The text that announces the promotion (it names January 15).
export const announcesPromo = text => /15 de enero|January 15|15 de janeiro/.test(text);

// The promotional text to send now in a language (es, en or pt).
export const promotionalText = (lang, fromFile, now = Date.now()) =>
    now > PROMO_END && announcesPromo(fromFile) ? AFTER_PROMO[lang] ?? AFTER_PROMO.en : fromFile;
