# Fitness Life

App de entrenamiento de fuerza para iOS, Android y web: te da un plan, registras cada serie y te sugiere el peso de la próxima sesión.

| Carpeta | Contenido |
| --- | --- |
| [`app/`](app/) | La app (React + TypeScript + Capacitor). Empieza por su [README](app/README.md). |
| `.github/workflows/` | Tests en cada push, publicación web en GitHub Pages y compilación de las apps de Android e iOS. |
| [`ridge-rush/`](ridge-rush/) | Proyecto aparte: juego de motocross *Ridge Rush: Pro Moto* para iPhone y Android (diseño aprobado y prototipo jugable en Unity). |
| [`clip-studio/`](clip-studio/) | Proyecto aparte: **AI Clip Studio**, plataforma web gratuita para crear videos cortos con IA (todo en el navegador). Ver su [README](clip-studio/README.md). |
| [`.claude/skills/dark-world-studio/`](.claude/skills/dark-world-studio/SKILL.md) | Proyecto aparte: Skill de Claude Code que produce videos verticales cinematográficos oscuros, del guion al archivo final. |
| [`.claude/skills/dark-fantasy-monster/`](.claude/skills/dark-fantasy-monster/SKILL.md) | Skill hermana: videos de monstruos marinos y fantasía oscura, sobre el mismo motor. |
| `supabase/` | Backend opcional: la función `nutrition-coach` (coach de nutrición con Claude, límites gratis/Premium) y la migración. Sin él, la app funciona entera salvo la IA. Ver el [README de la app](app/README.md#coach-de-nutrición-con-ia-opcional). |

```bash
cd app
npm install
npm run dev
```
