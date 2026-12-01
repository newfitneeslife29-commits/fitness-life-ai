import type { Lang } from '../i18n';
import { rng, pick, shuffle } from '../util';
import { chat, parseJsonLoose, type LlmSettings } from './llm';
import type { AiProgress } from './worker';
import type { Mood } from '../audio/music';

export type Category = 'motivation' | 'stories' | 'mystery' | 'horror' | 'curiosities' | 'education' | 'finance' | 'business' | 'fitness' | 'tech' | 'news' | 'entertainment' | 'true' | 'documentary' | 'kids';

export const CATEGORIES: { id: Category; es: string; en: string; emoji: string; mood: Mood }[] = [
  { id: 'motivation', es: 'Motivación', en: 'Motivation', emoji: '🔥', mood: 'motivation' },
  { id: 'stories', es: 'Historias interesantes', en: 'Interesting stories', emoji: '📖', mood: 'cinematic' },
  { id: 'mystery', es: 'Misterios', en: 'Mysteries', emoji: '🕵️', mood: 'suspense' },
  { id: 'horror', es: 'Terror', en: 'Horror', emoji: '👻', mood: 'horror' },
  { id: 'curiosities', es: 'Curiosidades', en: 'Fun facts', emoji: '🤯', mood: 'happy' },
  { id: 'education', es: 'Educación', en: 'Education', emoji: '🎓', mood: 'documentary' },
  { id: 'finance', es: 'Finanzas', en: 'Finance', emoji: '💰', mood: 'electronic' },
  { id: 'business', es: 'Negocios', en: 'Business', emoji: '💼', mood: 'motivation' },
  { id: 'fitness', es: 'Fitness', en: 'Fitness', emoji: '💪', mood: 'motivation' },
  { id: 'tech', es: 'Tecnología', en: 'Technology', emoji: '🤖', mood: 'electronic' },
  { id: 'news', es: 'Noticias', en: 'News', emoji: '📰', mood: 'documentary' },
  { id: 'entertainment', es: 'Entretenimiento', en: 'Entertainment', emoji: '🎬', mood: 'happy' },
  { id: 'true', es: 'Historias reales', en: 'True stories', emoji: '🧾', mood: 'cinematic' },
  { id: 'documentary', es: 'Documentales', en: 'Documentaries', emoji: '🌍', mood: 'documentary' },
  { id: 'kids', es: 'Contenido para niños', en: 'Kids content', emoji: '🧸', mood: 'happy' },
];

export interface Idea { title: string; hook: string; description: string; concept: string; hashtags: string[]; category: Category; topic: string }

const TOPICS: Record<Category, { es: string[]; en: string[] }> = {
  motivation: {
    es: ['levantarse a las 5 de la mañana', 'la regla de los 2 minutos', 'fracasar antes de triunfar', 'la disciplina vs la motivación', 'compararse con los demás', 'el poder de los hábitos pequeños', 'salir de la zona de confort', 'empezar de cero a los 30'],
    en: ['waking up at 5 am', 'the 2-minute rule', 'failing before succeeding', 'discipline vs motivation', 'comparing yourself to others', 'the power of tiny habits', 'leaving your comfort zone', 'starting over at 30'],
  },
  stories: {
    es: ['el hombre que vendió la Torre Eiffel', 'la carta que llegó 70 años tarde', 'el perro que esperó 9 años en una estación', 'la isla donde nadie puede entrar', 'el pueblo que vive bajo tierra', 'el niño que construyó un molino con chatarra'],
    en: ['the man who sold the Eiffel Tower', 'the letter that arrived 70 years late', 'the dog who waited 9 years at a station', 'the island no one is allowed to visit', 'the town that lives underground', 'the boy who built a windmill from scrap'],
  },
  mystery: {
    es: ['el triángulo de las Bermudas', 'la desaparición del vuelo MH370', 'el manuscrito Voynich', 'las líneas de Nazca', 'la señal Wow!', 'el incidente del paso Diátlov', 'la ciudad perdida de Atlantis'],
    en: ['the Bermuda Triangle', 'the disappearance of flight MH370', 'the Voynich manuscript', 'the Nazca lines', 'the Wow! signal', 'the Dyatlov Pass incident', 'the lost city of Atlantis'],
  },
  horror: {
    es: ['la casa que nadie quiere comprar', 'el hotel donde se oyen pasos', 'la muñeca que cambia de lugar', 'la llamada a las 3:33 a. m.', 'el bosque de los suicidios', 'el reflejo que no se mueve'],
    en: ['the house nobody wants to buy', 'the hotel where footsteps are heard', 'the doll that keeps moving', 'the 3:33 am phone call', 'the forest no one returns from', 'the reflection that does not move'],
  },
  curiosities: {
    es: ['por qué el cielo es azul', 'los pulpos tienen tres corazones', 'la miel nunca se echa a perder', 'por qué bostezamos', 'el animal que es inmortal', 'cuánto pesa una nube', 'por qué los gatos ronronean'],
    en: ['why the sky is blue', 'octopuses have three hearts', 'honey never spoils', 'why we yawn', 'the animal that is immortal', 'how much a cloud weighs', 'why cats purr'],
  },
  education: {
    es: ['cómo memorizar cualquier cosa', 'la técnica Feynman', 'cómo funciona internet', 'la fotosíntesis en 60 segundos', 'por qué existen las estaciones', 'cómo aprender un idioma rápido'],
    en: ['how to memorize anything', 'the Feynman technique', 'how the internet works', 'photosynthesis in 60 seconds', 'why seasons exist', 'how to learn a language fast'],
  },
  finance: {
    es: ['la regla 50/30/20', 'el interés compuesto', 'cómo salir de deudas', 'el fondo de emergencia', 'invertir con poco dinero', 'los gastos hormiga', 'la inflación explicada fácil'],
    en: ['the 50/30/20 rule', 'compound interest', 'how to get out of debt', 'the emergency fund', 'investing with little money', 'the small expenses that drain you', 'inflation explained simply'],
  },
  business: {
    es: ['cómo validar una idea de negocio', 'el negocio de 0 a 1000 clientes', 'por qué fracasan las startups', 'el poder de una marca personal', 'vender sin parecer vendedor', 'la estrategia de precios psicológicos'],
    en: ['how to validate a business idea', 'growing from 0 to 1,000 customers', 'why startups fail', 'the power of a personal brand', 'selling without being salesy', 'psychological pricing'],
  },
  fitness: {
    es: ['la sobrecarga progresiva', 'cuánta proteína necesitas', 'el error más común en sentadilla', 'entrenar en casa sin equipo', 'el descanso que hace crecer el músculo', 'cardio o pesas para bajar grasa'],
    en: ['progressive overload', 'how much protein you need', 'the most common squat mistake', 'training at home with no equipment', 'the rest that builds muscle', 'cardio or weights for fat loss'],
  },
  tech: {
    es: ['la inteligencia artificial en tu teléfono', 'cómo funcionan los chips', 'el futuro de los robots', 'la computación cuántica', 'cómo proteger tus contraseñas', 'los inventos que cambiarán todo'],
    en: ['the AI inside your phone', 'how chips work', 'the future of robots', 'quantum computing', 'how to protect your passwords', 'inventions that will change everything'],
  },
  news: {
    es: ['la noticia de la semana explicada', 'lo que nadie te contó de esta noticia', 'qué significa esto para tu bolsillo', 'la historia detrás del titular'],
    en: ['the news of the week explained', 'what nobody told you about this story', 'what this means for your wallet', 'the story behind the headline'],
  },
  entertainment: {
    es: ['detalles ocultos en películas famosas', 'actores que casi interpretan otro papel', 'los finales alternativos más locos', 'cómo se hacen los efectos especiales', 'los récords más absurdos del mundo'],
    en: ['hidden details in famous movies', 'actors who almost played other roles', 'the craziest alternate endings', 'how special effects are made', 'the most absurd world records'],
  },
  true: {
    es: ['el rescate en la cueva de Tailandia', 'la mujer que sobrevivió a una caída de 3 km', 'el náufrago que vivió 438 días en el mar', 'el empleado que se hizo millonario por error', 'los mineros de Chile'],
    en: ['the Thai cave rescue', 'the woman who survived a 3 km fall', 'the castaway who lived 438 days at sea', 'the employee who became a millionaire by mistake', 'the trapped Chilean miners'],
  },
  documentary: {
    es: ['la vida en el fondo del océano', 'la migración más larga del planeta', 'cómo se construyeron las pirámides', 'el desierto más seco del mundo', 'los volcanes más peligrosos'],
    en: ['life at the bottom of the ocean', 'the longest migration on the planet', 'how the pyramids were built', 'the driest desert in the world', 'the most dangerous volcanoes'],
  },
  kids: {
    es: ['por qué brillan las estrellas', 'los dinosaurios más grandes', 'cómo duermen los animales', 'el viaje de una gota de agua', 'los colores del arcoíris', 'aprende los planetas cantando'],
    en: ['why stars twinkle', 'the biggest dinosaurs', 'how animals sleep', 'the journey of a water drop', 'the colors of the rainbow', 'learn the planets with a song'],
  },
};

const TITLES = {
  es: ['Nadie te cuenta esto sobre {t}', 'La verdad detrás de {t}', '{T} en 60 segundos', 'Por esto {t} cambiará tu forma de pensar', 'El secreto de {t} que pocos conocen', '3 cosas sobre {t} que te van a sorprender', '¿Sabías esto sobre {t}?', 'Lo que pasó con {t} te dejará sin palabras', 'Deja de ignorar {t}', 'Así funciona realmente {t}'],
  en: ['Nobody tells you this about {t}', 'The truth behind {t}', '{T} in 60 seconds', 'Why {t} will change how you think', 'The secret of {t} few people know', '3 things about {t} that will surprise you', 'Did you know this about {t}?', 'What happened with {t} will leave you speechless', 'Stop ignoring {t}', 'How {t} really works'],
};
const HOOKS = {
  es: ['Detente. Esto sobre {t} te va a volar la cabeza.', 'El 90 % de la gente no sabe esto sobre {t}.', 'Si llegas al final, nunca verás {t} igual.', 'Esto empezó como algo normal… hasta que pasó {t}.', '¿Y si te dijera que todo lo que sabes de {t} está mal?'],
  en: ['Stop. This about {t} will blow your mind.', '90% of people don’t know this about {t}.', 'Stay to the end and you’ll never see {t} the same way.', 'It started as something normal… until {t}.', 'What if everything you know about {t} is wrong?'],
};
const CONCEPTS = {
  es: ['Narración en primera persona con imágenes cinematográficas y subtítulos grandes.', 'Lista rápida de 3 datos con un giro final.', 'Antes y después con contraste visual fuerte.', 'Historia con suspenso: pregunta al inicio, respuesta al final.', 'Explicación visual paso a paso con iconos y texto en pantalla.'],
  en: ['First-person narration with cinematic images and big captions.', 'Fast list of 3 facts with a final twist.', 'Before/after with strong visual contrast.', 'Suspense story: question first, answer at the end.', 'Step-by-step visual explanation with icons and on-screen text.'],
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const fill = (tpl: string, t: string) => tpl.replace('{T}', cap(t)).replace('{t}', t);
const tag = (s: string) => '#' + s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]/g, '');

export function templateIdeas(category: Category, lang: Lang, count = 6, seed = Date.now(), topics?: string[]): Idea[] {
  const r = rng(seed);
  const pool = shuffle(r, topics?.length ? topics : TOPICS[category][lang]);
  const catName = CATEGORIES.find((c) => c.id === category)![lang];
  return Array.from({ length: Math.min(count, Math.max(count, pool.length)) }, (_, i) => {
    const t = pool[i % pool.length];
    const title = fill(pick(r, TITLES[lang]), t);
    return {
      title,
      hook: fill(pick(r, HOOKS[lang]), t),
      description: lang === 'es'
        ? `Video corto sobre ${t}: abre con una pregunta que genere curiosidad, presenta 2–3 datos clave y cierra con una revelación y una llamada a comentar.`
        : `Short video about ${t}: open with a curiosity question, present 2–3 key facts and close with a reveal and a call to comment.`,
      concept: pick(r, CONCEPTS[lang]),
      hashtags: [tag(catName), tag(t.split(' ').slice(0, 3).join('')), lang === 'es' ? '#parati' : '#fyp', '#shorts'],
      category, topic: t,
    };
  });
}

export async function aiIdeas(category: Category, lang: Lang, count: number, extra: { topic?: string; trends?: string[] }, cb: { onProgress?: (p: AiProgress) => void; onToken?: (t: string) => void; settings?: LlmSettings } = {}): Promise<Idea[]> {
  const cat = CATEGORIES.find((c) => c.id === category)!;
  const sys = lang === 'es'
    ? 'Eres un estratega de contenido viral para TikTok, Reels y Shorts. Respondes SOLO con JSON válido, en español.'
    : 'You are a viral content strategist for TikTok, Reels and Shorts. Reply ONLY with valid JSON, in English.';
  const ctx = [
    extra.topic ? (lang === 'es' ? `Tema base: ${extra.topic}.` : `Base topic: ${extra.topic}.`) : '',
    extra.trends?.length ? (lang === 'es' ? `Tendencias actuales que puedes usar: ${extra.trends.slice(0, 8).join('; ')}.` : `Current trends you may use: ${extra.trends.slice(0, 8).join('; ')}.`) : '',
  ].join(' ');
  const user = lang === 'es'
    ? `Genera ${count} ideas originales de videos cortos de la categoría "${cat.es}". ${ctx}\nFormato: [{"title":"título llamativo","hook":"frase de los primeros 3 segundos","description":"de qué trata en 1-2 frases","concept":"estilo visual","hashtags":["#a","#b"],"topic":"tema en pocas palabras"}]`
    : `Generate ${count} original short-video ideas in the "${cat.en}" category. ${ctx}\nFormat: [{"title":"catchy title","hook":"line for the first 3 seconds","description":"what it is about in 1-2 sentences","concept":"visual style","hashtags":["#a","#b"],"topic":"topic in a few words"}]`;
  const text = await chat([{ role: 'system', content: sys }, { role: 'user', content: user }], { maxTokens: 220 * count, ...cb });
  const arr = parseJsonLoose<Partial<Idea>[]>(text);
  if (!Array.isArray(arr) || !arr.length) throw new Error(lang === 'es' ? 'La IA no devolvió ideas válidas. Inténtalo otra vez.' : 'The AI did not return valid ideas. Try again.');
  return arr.filter((x) => x && x.title).map((x) => ({
    title: String(x.title), hook: String(x.hook ?? ''), description: String(x.description ?? ''), concept: String(x.concept ?? ''),
    hashtags: Array.isArray(x.hashtags) ? x.hashtags.map(String) : [], category, topic: String(x.topic ?? x.title),
  }));
}
