# Fitness Life

App de entrenamiento de fuerza para iOS, Android y web: te da un plan, registras cada serie y te sugiere el peso de la próxima sesión.

| Carpeta | Contenido |
| --- | --- |
| [`app/`](app/) | La app (React + TypeScript + Capacitor). Empieza por su [README](app/README.md). |
| `.github/workflows/` | Tests en cada push, publicación web en GitHub Pages y compilación de las apps de Android e iOS. |
| [`ridge-rush/`](ridge-rush/) | Proyecto aparte: juego de motocross *Ridge Rush: Pro Moto* para iPhone y Android (diseño aprobado y prototipo jugable en Unity). |
| [`clip-studio/`](clip-studio/) | Proyecto aparte: **AI Clip Studio**, plataforma web gratuita para crear videos cortos con IA (todo en el navegador). Ver su [README](clip-studio/README.md). |
| [`product-discovery-ai/`](product-discovery-ai/) | Proyecto aparte: **Product Discovery AI**, SaaS que investiga problemas reales de consumidores para encontrar productos de Shopify con evidencia (FastAPI + Next.js). Ver su [README](product-discovery-ai/README.md) y [estado](product-discovery-ai/PROJECT_STATUS.md). |
| `supabase/` | Backend opcional: la función `nutrition-coach` (coach de nutrición con Claude, límites gratis/Premium) y la migración. Sin él, la app funciona entera salvo la IA. Ver el [README de la app](app/README.md#coach-de-nutrición-con-ia-opcional). |

```bash
cd app
npm install
npm run dev
```
