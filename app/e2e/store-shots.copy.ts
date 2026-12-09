// Store screenshots: what each one shows, its headline in each language and
// the image sizes (see store-shots.ts). <b> marks the words in orange.

export type Lang = 'es' | 'en' | 'pt';

// In the order of the stores. The first one sells the app: the meal photo with AI.
export const SHOTS = ['foto-ia', 'inicio', 'guiado', 'entreno-guardado', 'progreso', 'nutricion', 'retos', 'entrenador', 'insignias', 'como-se-hace'] as const;
export type ShotId = (typeof SHOTS)[number];

export const HEADLINES: Record<Lang, Record<ShotId, [string, string]>> = {
    es: {
        'foto-ia': ['Una foto y <b>la IA</b> cuenta tus calorías', 'Proteína, carbohidratos y grasa de tu plato en segundos'],
        inicio: ['Tu plan de fuerza, <b>listo en 1 minuto</b>', 'Gimnasio, mancuernas o en casa, según tu objetivo'],
        guiado: ['Entreno guiado, <b>serie a serie</b>', 'Peso, repeticiones y descanso, sin pensar'],
        'entreno-guardado': ['Cada entreno <b>suma a tu racha</b>', 'Récords y racha en grande, listos para compartir'],
        progreso: ['Mira cómo <b>te haces más fuerte</b>', 'Récords, volumen y peso semana a semana'],
        nutricion: ['Tus macros, <b>claros cada día</b>', 'Calorías, proteína, agua y plan de comidas'],
        retos: ['El reto de <b>21 días</b>', 'Únete con un toque y compite con la comunidad'],
        entrenador: ['Tu <b>entrenador IA</b> 24/7', 'Pregúntale qué entrenar y con cuánto peso'],
        insignias: ['Gana <b>insignias</b> mientras entrenas', 'Cada meta cumplida queda en tu perfil'],
        'como-se-hace': ['Aprende la <b>técnica correcta</b>', 'Fotos y pasos claros para cada ejercicio'],
    },
    en: {
        'foto-ia': ['Snap a photo, <b>AI counts</b> your calories', 'Protein, carbs and fat of your plate in seconds'],
        inicio: ['Your strength plan, <b>ready in 1 minute</b>', 'Gym, dumbbells or at home, built for your goal'],
        guiado: ['Guided workouts, <b>set by set</b>', 'Weight, reps and rest, no guesswork'],
        'entreno-guardado': ['Every workout <b>builds your streak</b>', 'Records and streaks, big and ready to share'],
        progreso: ['Watch yourself <b>get stronger</b>', 'Records, volume and weight, week by week'],
        nutricion: ['Your macros, <b>clear every day</b>', 'Calories, protein, water and meal plans'],
        retos: ['The <b>21-day</b> challenge', 'Join in one tap and compete with the community'],
        entrenador: ['Your <b>AI coach</b>, 24/7', 'Ask what to train and how much to lift'],
        insignias: ['Earn <b>badges</b> as you train', 'Every goal you hit stays on your profile'],
        'como-se-hace': ['Learn the <b>right form</b>', 'Photos and clear steps for every exercise'],
    },
    pt: {
        'foto-ia': ['Uma foto e <b>a IA</b> conta suas calorias', 'Proteína, carboidratos e gordura do seu prato em segundos'],
        inicio: ['Seu plano de força, <b>pronto em 1 minuto</b>', 'Academia, halteres ou em casa, para o seu objetivo'],
        guiado: ['Treino guiado, <b>série a série</b>', 'Peso, repetições e descanso, sem pensar'],
        'entreno-guardado': ['Cada treino <b>soma na sua sequência</b>', 'Recordes e sequência em destaque, prontos para compartilhar'],
        progreso: ['Veja você <b>ficar mais forte</b>', 'Recordes, volume e peso semana a semana'],
        nutricion: ['Seus macros, <b>claros todo dia</b>', 'Calorias, proteína, água e plano alimentar'],
        retos: ['O desafio de <b>21 dias</b>', 'Entre com um toque e dispute com a comunidade'],
        entrenador: ['Seu <b>treinador IA</b> 24/7', 'Pergunte o que treinar e com quanto peso'],
        insignias: ['Ganhe <b>medalhas</b> treinando', 'Cada meta cumprida fica no seu perfil'],
        'como-se-hace': ['Aprenda a <b>técnica certa</b>', 'Fotos e passos claros para cada exercício'],
    },
};

// A chat with the AI coach for its screenshot.
export const COACH_CHAT: Record<Lang, [string, string]> = {
    es: ['¿Qué peso uso hoy en sentadilla?', 'La semana pasada hiciste 3×8 con 72,5 kg y te sobraron 2 repeticiones. Hoy sube a 75 kg y apunta a 3×6–8. Si la última serie sale limpia, la próxima vez prueba 77,5 kg. 💪'],
    en: ['What weight should I squat today?', 'Last week you did 3×8 at 72.5 kg with 2 reps to spare. Today go up to 75 kg and aim for 3×6–8. If the last set feels clean, try 77.5 kg next time. 💪'],
    pt: ['Que peso uso hoje no agachamento?', 'Na semana passada você fez 3×8 com 72,5 kg e sobraram 2 repetições. Hoje suba para 75 kg e mire 3×6–8. Se a última série sair limpa, na próxima tente 77,5 kg. 💪'],
};

export interface Frame {
    name: string;
    css: { width: number; height: number };
    scale: number; // css × scale = the image size
    format: 'png' | 'jpg';
    shots: readonly ShotId[];
    langs?: Lang[];
    landscape?: boolean;
    noSub?: boolean;
    device?: 'phone' | 'tablet'; // the screen inside: an iPhone (the default) or an iPad
    // Sizes in css pixels.
    copyTop: number; brand: number; title: number; sub: number; phone: number; phoneTop: number; bottom: number;
    file: (lang: Lang, index: number, shot: ShotId) => string; // from the repository root
}

const numbered = (dir: (lang: Lang) => string, ext: string) => (lang: Lang, i: number, shot: ShotId) => `${dir(lang)}/${String(i + 1).padStart(2, '0')}-${shot}.${ext}`;

export const FRAMES: Frame[] = [
    {
        // iPhone 6.9": 1290×2796.
        name: 'app-store', css: { width: 430, height: 932 }, scale: 3, format: 'png', shots: SHOTS,
        copyTop: 54, brand: 17, title: 50, sub: 18, phone: 330, phoneTop: 30, bottom: 34,
        file: numbered(l => `store/app-store/${l}`, 'png'),
    },
    {
        // iPad 13": 2064×2752. The iPad runs off the bottom edge, to show the app bigger.
        name: 'app-store-ipad', css: { width: 1032, height: 1376 }, scale: 2, format: 'png', shots: SHOTS, device: 'tablet',
        copyTop: 60, brand: 22, title: 70, sub: 24, phone: 880, phoneTop: 36, bottom: -190,
        file: numbered(l => `store/app-store/ipad/${l}`, 'png'),
    },
    {
        // Google Play phone: 1080×1920, the first 8.
        name: 'google-play', css: { width: 360, height: 640 }, scale: 3, format: 'png', shots: SHOTS.slice(0, 8),
        copyTop: 30, brand: 13, title: 36, sub: 13, phone: 240, phoneTop: 18, bottom: 22,
        file: numbered(l => `store/google-play/${l}`, 'png'),
    },
    {
        // Chromebook and computers: 1920×1080, landscape, in Spanish.
        name: 'chromebook', css: { width: 1280, height: 720 }, scale: 1.5, format: 'png', shots: SHOTS.slice(0, 8), langs: ['es'], landscape: true,
        copyTop: 0, brand: 22, title: 76, sub: 26, phone: 300, phoneTop: 0, bottom: 0,
        file: numbered(() => 'store/google-play/chromebook', 'png'),
    },
    {
        // The download page (/descargar.html): small and light.
        name: 'download-page', css: { width: 420, height: 910 }, scale: 1, format: 'jpg', shots: ['foto-ia', 'inicio', 'entreno-guardado', 'nutricion', 'retos'],
        copyTop: 52, brand: 16, title: 48, sub: 17, phone: 320, phoneTop: 28, bottom: 30,
        file: (lang, _i, shot) => `app/public/descargar/${lang}-${shot}.jpg`,
    },
];
