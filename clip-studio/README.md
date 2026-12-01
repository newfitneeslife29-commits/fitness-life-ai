# AI Clip Studio

Plataforma web para crear videos cortos con inteligencia artificial, **gratis y sin créditos**. Todo el procesamiento pesado ocurre en el navegador del usuario con motores de código abierto, así que no hay servidores de IA que pagar ni límites por usuario.

```bash
cd clip-studio
npm install
npm run dev      # http://localhost:5173
npm test         # pruebas unitarias
npm run build    # sitio estático en dist/
```

`dist/` funciona en cualquier hosting estático gratuito (GitHub Pages, Netlify, Cloudflare Pages, Vercel).

## Herramientas

| # | Herramienta | Cómo funciona |
| --- | --- | --- |
| 1 | **Crear video con IA** | Un clic: guion → voz Piper por escena → imagen por escena → música original → montaje con movimientos de cámara y transiciones → subtítulos sincronizados con la voz → **MP4 exportado y guardado** listo para publicar. |
| 2 | Generar ideas | 15 categorías. Modo rápido (plantillas, sin descargas), IA en el navegador (Qwen2.5) u Ollama. Tendencias reales de Wikipedia (más leídos ayer) y Hacker News. |
| 3 | Crear guiones | Gancho de 3 s, desarrollo, final y llamada a la acción; 15 s a 3 min; editable; exporta TXT/SRT. |
| 4 | Generar voces | Piper TTS: español latino (México, Argentina), España e inglés (EE. UU., Reino Unido), masculinas y femeninas; velocidad, tono y emociones. |
| 5 | Convertir en clips | Subir archivo o enlace directo autorizado → Whisper con tiempos por palabra → puntuación de momentos (ganchos, preguntas, emoción, risas, picos de volumen, ritmo) → clips sin solapes → seguimiento de rostro (MediaPipe) → eliminación de silencios → subtítulos animados → exportación individual o en lote. |
| 6 | Editor | Multipista (video, texto, audio), mover/recortar/dividir, velocidad, volumen, fundidos, filtros, imagen en imagen, Ken Burns, transiciones, texto animado, stickers, fondos, subtítulos, deshacer/rehacer, atajos (Espacio, S, Supr, Ctrl+Z/Y). |
| 7 | Música y efectos | Compositor algorítmico propio (10 estilos; duración, intensidad, tempo, estilo) y 18 efectos sintetizados. Sin muestras: uso comercial libre. |
| 8 | Imágenes | Pollinations (FLUX, gratis, sin cuenta), Stable Diffusion local, fotos Creative Commons de Openverse, arte local; quitar fondos (MODNet). |
| 9 | Escáner 3D | 1 foto → relieve 2.5D con Depth Anything V2; varias fotos → reconstrucción por siluetas; visor Three.js; exporta GLB/GLTF/OBJ; graba animaciones MP4 para usarlas en videos. |
| 10 | Subtítulos | Whisper, corrección de texto y tiempos, traducción ES↔EN (OPUS-MT), SRT/VTT/TXT, quemado en el video. |
| 11 | Miniaturas | 4 diseños a la vez para YouTube, Facebook, Reels/Shorts/TikTok e Instagram; fondo con IA, recorte de persona, títulos sugeridos. |
| 12 | Mis proyectos | Guardado automático (IndexedDB), duplicar, importar/exportar JSON, biblioteca de archivos, espacio usado. |

## Arquitectura

```
src/
  lib/project.ts        Modelo de proyecto (pistas, clips, subtítulos)
  lib/render/           Motor único de render: draw.ts (fotograma), audio.ts (mezcla), export.ts (MP4 con WebCodecs + Mediabunny)
  lib/player.ts         Vista previa en tiempo real con el mismo motor
  lib/ai/               Ideas, guiones, LLM, Whisper, Piper, imágenes, momentos destacados, visión
  lib/audio/            Compositor de música, efectos, time-stretch (WSOLA), WAV
  workers/              Transformers.js y Piper en Web Workers (la interfaz no se congela)
  pages/                Una página por herramienta, cargada bajo demanda
```

Cada herramienta es un módulo independiente que se carga por separado; se puede actualizar o cambiar su motor sin tocar el resto. El modelo de proyecto es común: lo que crea el generador de videos o el extractor de clips se abre en el editor.

## Motores (todos gratuitos)

| Función | Motor | Licencia |
| --- | --- | --- |
| Transcripción | Whisper vía Transformers.js | MIT / Apache-2.0 |
| Texto | Qwen2.5 Instruct 0.5B/1.5B (navegador) u Ollama (PC) | Apache-2.0 |
| Voz | Piper + espeak-ng, voces de rhasspy/piper-voices | MIT; voces con su licencia (CC/dominio público) |
| Video | WebCodecs + Mediabunny; AAC en WASM si falta | MPL-2.0 |
| Imágenes | Pollinations.ai / Stable Diffusion local / Openverse | Gratis / abiertos / CC |
| Rostros | MediaPipe Face Detector | Apache-2.0 |
| Fondo / profundidad | MODNet / Depth Anything V2 Small | Apache-2.0 |
| Traducción | OPUS-MT | CC-BY-4.0 |
| 3D | Three.js | MIT |

Los modelos se descargan una vez desde Hugging Face / jsDelivr y quedan en la caché del navegador.

## Límites honestos

- **Plataformas externas**: no se descargan videos de YouTube, TikTok, Instagram, etc. ni se saltan sus protecciones. Se aceptan archivos propios o enlaces directos a archivos con permiso (y CORS).
- **Rendimiento**: la IA corre en el dispositivo. Es rápida en computadoras con WebGPU (Chrome/Edge); en teléfonos, transcribir videos largos o usar el modelo de texto puede tardar. El modo "Rápido" y los clips cortos funcionan en cualquier equipo.
- **Imágenes con IA**: Pollinations es un servicio público con límite de velocidad; si no responde, se usan fotos libres o arte generado automáticamente. Stable Diffusion local no tiene límites, pero requiere una GPU.
- **Emociones de voz**: Piper no tiene control emocional nativo; las emociones ajustan ritmo, tono, energía y variación.
- **3D desde varias fotos**: reconstrucción por siluetas (volumen con color), no fotogrametría de alto detalle (para eso: Meshroom, gratis, en escritorio).
- **4K**: depende de que el material sea 4K y de la potencia del equipo.
- **Publicación directa**: en móviles, "Compartir" abre TikTok, Instagram, YouTube o Facebook con el video (Web Share API). La publicación automática por API requiere registrar apps OAuth en cada plataforma y un servidor; queda preparada como siguiente fase.

## Cuentas en la nube (opcional)

Sin configuración, la cuenta y los proyectos viven en el dispositivo. Para cuentas con correo y copia de los proyectos (solo los datos de edición, no los archivos):

1. Crea un proyecto gratuito en Supabase y ejecuta `supabase/clip_studio_projects.sql` en su editor SQL.
2. Copia `.env.example` a `.env` con `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.
