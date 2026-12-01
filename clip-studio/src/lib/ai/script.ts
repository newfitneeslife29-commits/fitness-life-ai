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
  publish?: PublishKit;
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

export interface PublishKit { title: string; description: string; hashtags: string[] }

const VISUAL_RULES = 'Each "visual" is a detailed English prompt for an AI image generator that shows EXACTLY what that part of the narration talks about: the concrete subject, place, era, action, lighting and camera framing (e.g. "close-up of an old sailor reading a map by lantern light inside a wooden ship cabin, 1700s, cinematic, dramatic side lighting"). Never abstract, never text or logos, keep the same visual style in every scene.';

export async function aiScript(topic: string, lang: Lang, duration: number, extra: { hook?: string; title?: string; tone?: string; category?: Category }, cb: { onProgress?: (p: AiProgress) => void; onToken?: (t: string) => void; settings?: LlmSettings } = {}): Promise<Script> {
  const words = Math.round(duration * WORDS_PER_SEC);
  const scenes = Math.max(3, Math.round(duration / 4.5));
  const sys = lang === 'es'
    ? 'Eres un guionista profesional de videos cortos virales (TikTok, Reels, Shorts) con experiencia en documentales. Escribes narraciones para voz en off en español neutro, con datos concretos, verificables y específicos del tema pedido (nombres, fechas, cifras, lugares). Nunca rellenas con frases genéricas. Respondes SOLO con JSON válido.'
    : 'You are a professional scriptwriter for viral short videos (TikTok, Reels, Shorts) with documentary experience. You write voice-over narration in English with concrete, verifiable facts specific to the requested topic (names, dates, numbers, places). Never generic filler. Reply ONLY with valid JSON.';
  const user = lang === 'es'
    ? `Pedido del usuario (síguelo al pie de la letra): "${topic}".${extra.title ? ` Título: ${extra.title}.` : ''}${extra.hook ? ` Gancho sugerido: ${extra.hook}.` : ''}${extra.tone ? ` Tono: ${extra.tone}.` : ''}
Escribe un guion de ${duration} segundos: entre ${Math.round(words * 0.85)} y ${words} palabras habladas en total (hook + body + ending + cta).
Estructura: "hook" atrapa en los primeros 3 segundos con una pregunta o dato impactante sobre ESTE tema; "body" son frases cortas que desarrollan la historia o explicación con datos reales; "ending" es un cierre con giro o revelación; "cta" es una llamada a la acción breve.
Divide TODA la narración en ${scenes} escenas consecutivas: el texto de las escenas, unido, debe ser exactamente la narración completa.
${VISUAL_RULES}
También genera para publicar: "description" (2 frases atractivas) y "hashtags" (8, relevantes al tema).
JSON: {"title":"","hook":"","body":["",""],"ending":"","cta":"","scenes":[{"text":"","visual":""}],"description":"","hashtags":["#"]}`
    : `User request (follow it exactly): "${topic}".${extra.title ? ` Title: ${extra.title}.` : ''}${extra.hook ? ` Suggested hook: ${extra.hook}.` : ''}${extra.tone ? ` Tone: ${extra.tone}.` : ''}
Write a ${duration}-second script: between ${Math.round(words * 0.85)} and ${words} spoken words in total (hook + body + ending + cta).
Structure: "hook" grabs attention in 3 seconds with a question or striking fact about THIS topic; "body" is short sentences developing the story or explanation with real facts; "ending" closes with a twist or reveal; "cta" is a short call to action.
Split ALL the narration into ${scenes} consecutive scenes: joined, the scene texts must be exactly the full narration.
${VISUAL_RULES}
Also generate for posting: "description" (2 catchy sentences) and "hashtags" (8, relevant).
JSON: {"title":"","hook":"","body":["",""],"ending":"","cta":"","scenes":[{"text":"","visual":""}],"description":"","hashtags":["#"]}`;
  const text = await chat([{ role: 'system', content: sys }, { role: 'user', content: user }], { maxTokens: Math.min(3000, words * 6 + 900), json: true, ...cb });
  const j = parseJsonLoose<Partial<Script> & { body?: unknown; description?: string; hashtags?: unknown }>(text);
  if (!j || !j.hook) throw new Error(lang === 'es' ? 'La IA no devolvió un guion válido. Inténtalo otra vez.' : 'The AI did not return a valid script. Try again.');
  const body = Array.isArray(j.body) ? j.body.map(String) : typeof j.body === 'string' ? [j.body] : [];
  return {
    title: String(j.title || extra.title || topic), hook: String(j.hook), body, ending: String(j.ending ?? ''), cta: String(j.cta ?? ''),
    duration, lang, topic, category: extra.category,
    scenes: Array.isArray(j.scenes) ? j.scenes.filter((x) => x && x.text).map((x) => ({ text: String(x.text), visual: String(x.visual ?? '') })) : undefined,
    publish: { title: String(j.title || topic), description: String(j.description ?? ''), hashtags: Array.isArray(j.hashtags) ? j.hashtags.map(String).slice(0, 12) : [] },
  };
}

/** Uses the user's own text as the exact narration; AI only plans scenes and visuals. */
export async function scriptFromText(text: string, lang: Lang, cb: { onProgress?: (p: AiProgress) => void; settings?: LlmSettings } = {}): Promise<Script> {
  const clean = text.replace(/\s+/g, ' ').trim();
  const sentences = clean.match(/[^.!?…]+[.!?…]*/g)?.map((x) => x.trim()).filter(Boolean) ?? [clean];
  const base: Script = { title: sentences[0].slice(0, 70), hook: sentences[0], body: sentences.slice(1), ending: '', cta: '', duration: Math.max(15, Math.round(estimateSeconds(clean))), lang, topic: sentences[0].slice(0, 80) };
  try {
    const sceneDraft = splitScenes(base);
    const numbered = sceneDraft.map((sc, i) => `${i + 1}. ${sc.text}`).join('\n');
    const prompt = (lang === 'es'
      ? `Este es el guion exacto de un video, dividido en escenas numeradas. NO cambies el texto.\n${numbered}\n\nPara cada escena escribe el campo "visual". ${VISUAL_RULES}\nDevuelve también "title" (título viral, máx. 60 caracteres, en español), "description" (2 frases) y "hashtags" (8).\nJSON: {"title":"","visuals":["escena 1 en inglés","..."],"description":"","hashtags":["#"]}`
      : `This is the exact script of a video, split into numbered scenes. Do NOT change the text.\n${numbered}\n\nFor each scene write the "visual" field. ${VISUAL_RULES}\nAlso return "title" (viral title, max 60 chars), "description" (2 sentences) and "hashtags" (8).\nJSON: {"title":"","visuals":["scene 1","..."],"description":"","hashtags":["#"]}`);
    const out = await chat([{ role: 'user', content: prompt }], { maxTokens: 1500, json: true, ...cb });
    const j = parseJsonLoose<{ title?: string; visuals?: string[]; description?: string; hashtags?: string[] }>(out);
    if (j?.visuals?.length) {
      base.scenes = sceneDraft.map((sc, i) => ({ text: sc.text, visual: String(j.visuals![i] ?? j.visuals![j.visuals!.length - 1] ?? sc.visual) }));
      if (j.title) base.title = String(j.title);
      base.publish = { title: base.title, description: String(j.description ?? ''), hashtags: (j.hashtags ?? []).map(String).slice(0, 12) };
    }
  } catch { /* keep keyword-based visuals */ }
  return base;
}

export function templatePublish(s: Script): PublishKit {
  const tags = keywords(scriptText(s), 6).map((k) => '#' + k);
  return { title: s.title, description: s.hook, hashtags: [...tags, s.lang === 'es' ? '#parati' : '#fyp', '#shorts', '#viral'] };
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
