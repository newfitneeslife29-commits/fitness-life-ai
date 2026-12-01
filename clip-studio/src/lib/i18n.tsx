import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type Lang = 'es' | 'en';

interface I18n {
  lang: Lang;
  setLang: (l: Lang) => void;
  /** Picks the Spanish or English text. Both live side by side in the code. */
  t: (es: string, en: string) => string;
}

const Ctx = createContext<I18n>({ lang: 'es', setLang: () => {}, t: (es) => es });

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem('cs-lang');
    if (saved === 'es' || saved === 'en') return saved;
  } catch { /* storage blocked */ }
  return navigator.language?.toLowerCase().startsWith('en') ? 'en' : 'es';
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(initialLang);
  useEffect(() => {
    document.documentElement.lang = lang;
    try { localStorage.setItem('cs-lang', lang); } catch { /* ignore */ }
  }, [lang]);
  return <Ctx.Provider value={{ lang, setLang, t: (es, en) => (lang === 'es' ? es : en) }}>{children}</Ctx.Provider>;
}

export const useI18n = () => useContext(Ctx);
