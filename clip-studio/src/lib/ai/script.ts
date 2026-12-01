import type { Lang } from '../i18n';
import { rng, pick } from '../util';
import { chat, parseJsonLoose, type LlmSettings } from './llm';
import type { AiProgress } from './worker';
import type { Category } from './ideas';

export interface Scene { text: string; visual: string }
export interface Script {
  title: string;
  hook: string;
  body: string[];
  ending: string;
  cta: string;
  duration: number;
  lang: Lang;
  category?: Category;
  topic: string;
  scenes?: Scene[];
}

/** Spoken words per second used to size scripts (natural narration ≈ 2.5 w/s). */
export const WORDS_PER_SEC = 2.5;

export const scriptText = (s: Script) => [s.hook, ...s.body, s.ending, s.cta].filter(Boolean).join(' ');
export const wordCount = (t: string) => t.split(/\s+/).filter(Boolean).length;
export const estimateSeconds = (t: string) => wordCount(t) / WORDS_PER_SEC;

const BODY = {
  es: [
    'Todo empieza con algo que casi nadie se detiene a observar: {t}.',
    'A primera vista parece simple, pero cuando miras de cerca la historia cambia por completo.',
    'Y aquí viene lo interesante.',
    'Lo que la mayoría ignora es cómo esto afecta tu día a día, aunque no lo notes.',
    'Los expertos llevan años estudiándolo, y sus conclusiones sorprenden.',
    'Piensa en esto: cada vez que lo vives, estás siendo parte de algo mucho más grande.',
    'Por eso, entender {t} te da una ventaja que pocos tienen.',
    'Pero eso no es todo.',
    'El detalle que lo cambia todo está en lo que pasa después.',
    'Y cuando por fin lo entiendes, ya no hay vuelta atrás.',
  ],
  en: [
    'It all starts with something almost nobody stops to notice: {t}.',
    'At first glance it looks simple, but up close the story changes completely.',
    'And here’s where it gets interesting.',
    'What most people miss is how this affects your daily life, even if you don’t notice it.',
    'Experts have studied it for years, and their conclusions are surprising.',
    'Think about it: every time you experience it, you’re part of something much bigger.',
    'That’s why understanding {t} gives you an edge few people have.',
    'But that’s not all.',
    'The detail that changes everything is what happens next.',
    'And once you finally get it, there’s no going back.',
  ],
};
const ENDINGS = {
  es: ['Ahora ya lo sabes, y nunca volverás a verlo igual.', 'Así que la próxima vez que pienses en {t}, recuerda esto.', 'Y eso, aunque parezca increíble, es completamente real.'],
  en: ['Now you know, and you’ll never see it the same way again.', 'So next time you think about {t}, remember this.', 'And as unbelievable as it sounds, it’s completely real.'],
};
const CTAS = {
  es: ['Sígueme para más videos como este.', 'Comenta qué te sorprendió más y comparte con alguien que deba verlo.', 'Guarda este video y sígueme para la parte dos.'],
  en: ['Follow for more videos like this.', 'Comment what surprised you most and share it with someone who needs to see it.', 'Save this video and follow for part two.'],
};

export function templateScript(topic: string, lang: Lang, duration: number, hook?: string, title?: string, seed = Date.now()): Script {
  const r = rng(seed);
  const t = topic.trim() || (lang === 'es' ? 'este tema' : 'this topic');
  const f = (s: string) => s.replace(/\{t\}/g, t);
  const budget = Math.round(duration * WORDS_PER_SEC);
  const h = hook || f(pick(r, lang === 'es' ? ['¿Sabías que {t} esconde un secreto que casi nadie conoce?', 'Esto sobre {t} te va a sorprender.', 'Quédate hasta el final, porque {t} no es lo que parece.'] : ['Did you know {t} hides a secret almost nobody knows?', 'This about {t} is going to surprise you.', 'Stay to the end, because {t} is not what it seems.']));
  const ending = f(pick(r, ENDINGS[lang]));
  const cta = pick(r, CTAS[lang]);
  const body: string[] = [];
  let used = wordCount(h) + wordCount(ending) + wordCount(cta);
  for (const line of BODY[lang]) {
    const l = f(line);
    if (used + wordCount(l) > budget && body.length >= 1) break;
    body.push(l); used += wordCount(l);
  }
  return { title: title || (lang === 'es' ? `La verdad sobre ${t}` : `The truth about ${t}`), hook: h, body, ending, cta, duration, lang, topic: t };
}

export async function aiScript(topic: string, lang: Lang, duration: number, extra: { hook?: string; title?: string; tone?: string; category?: Category }, cb: { onProgress?: (p: AiProgress) => void; onToken?: (t: string) => void; settings?: LlmSettings } = {}): Promise<Script> {
  const words = Math.round(duration * WORDS_PER_SEC);
  const scenes = Math.max(3, Math.round(duration / 5));
  const sys = lang === 'es'
    ? 'Eres guionista experto en videos cortos virales. Escribes narraciones naturales para voz en off, en español neutro. Respondes SOLO con JSON válido.'
    : 'You are an expert scriptwriter for viral short videos. You write natural voice-over narration in English. Reply ONLY with valid JSON.';
  const user = (lang === 'es'
    ? `Escribe un guion de ${duration} segundos (unas ${words} palabras en total) sobre: "${topic}".${extra.title ? ` Título: ${extra.title}.` : ''}${extra.hook ? ` Gancho sugerido: ${extra.hook}.` : ''}${extra.tone ? ` Tono: ${extra.tone}.` : ''}
Reglas: el gancho debe atrapar en los primeros 3 segundos; frases cortas; datos concretos y verdaderos; final interesante; llamada a la acción breve.
Divide la narración en ${scenes} escenas y describe en inglés la imagen ideal de cada una (para generar imágenes con IA).
JSON: {"title":"","hook":"","body":["frase", "frase"],"ending":"","cta":"","scenes":[{"text":"parte exacta de la narración","visual":"english image prompt, cinematic"}]}`
    : `Write a ${duration}-second script (about ${words} words total) about: "${topic}".${extra.title ? ` Title: ${extra.title}.` : ''}${extra.hook ? ` Suggested hook: ${extra.hook}.` : ''}${extra.tone ? ` Tone: ${extra.tone}.` : ''}
Rules: the hook must grab attention in the first 3 seconds; short sentences; concrete true facts; interesting ending; short call to action.
Split the narration into ${scenes} scenes and describe the ideal image for each (for AI image generation).
JSON: {"title":"","hook":"","body":["sentence","sentence"],"ending":"","cta":"","scenes":[{"text":"exact part of the narration","visual":"image prompt, cinematic"}]}`);
  const text = await chat([{ role: 'system', content: sys }, { role: 'user', content: user }], { maxTokens: Math.min(1800, words * 4 + 400), ...cb });
  const j = parseJsonLoose<Partial<Script> & { body?: unknown }>(text);
  if (!j || !j.hook) throw new Error(lang === 'es' ? 'La IA no devolvió un guion válido. Inténtalo otra vez.' : 'The AI did not return a valid script. Try again.');
  const body = Array.isArray(j.body) ? j.body.map(String) : typeof j.body === 'string' ? [j.body] : [];
  return {
    title: String(j.title || extra.title || topic), hook: String(j.hook), body, ending: String(j.ending ?? ''), cta: String(j.cta ?? ''),
    duration, lang, topic, category: extra.category,
    scenes: Array.isArray(j.scenes) ? j.scenes.filter((s) => s && s.text).map((s) => ({ text: String(s.text), visual: String(s.visual ?? '') })) : undefined,
  };
}

const STOP = new Set('el la los las un una unos unas de del al y o que en por para con sin se su sus es son lo le les ya muy mas más pero como cuando donde esto esta este eso esa tu te tus mi me no si sí the a an of to and or in on for with is are it its this that you your be was were as at by from not but so we they he she his her them our'.split(' '));

export function keywords(text: string, n = 4): string[] {
  const counts = new Map<string, number>();
  for (const w of text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').match(/[a-zñ0-9]{3,}/g) ?? []) {
    if (STOP.has(w)) continue;
    counts.set(w, (counts.get(w) ?? 0) + 1 + w.length / 10);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([w]) => w);
}

/** Splits narration into scenes of roughly `target` seconds, on sentence boundaries. */
export function splitScenes(s: Script, target = 4.5): Scene[] {
  if (s.scenes?.length) {
    // Use the AI's scenes only if they cover the narration we'll actually speak.
    const covered = s.scenes.map((x) => x.text).join(' ');
    if (wordCount(covered) >= wordCount(scriptText(s)) * 0.8) return s.scenes;
  }
  const sentences = scriptText(s).match(/[^.!?…]+[.!?…]*/g)?.map((x) => x.trim()).filter(Boolean) ?? [];
  const out: Scene[] = [];
  let cur = '';
  for (const sent of sentences) {
    const next = cur ? cur + ' ' + sent : sent;
    if (cur && estimateSeconds(next) > target * 1.3) { out.push({ text: cur, visual: '' }); cur = sent; } else cur = next;
  }
  if (cur) out.push({ text: cur, visual: '' });
  return out.map((sc) => ({ ...sc, visual: sc.visual || `${s.topic}, ${keywords(sc.text, 3).join(', ')}` }));
}
