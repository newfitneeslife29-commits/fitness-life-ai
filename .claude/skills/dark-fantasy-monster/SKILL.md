---
name: dark-fantasy-monster
description: Crea videos verticales 9:16 de 20 a 35 segundos de terror marino y fantasía oscura con monstruos gigantes (kraken, serpientes marinas, leviatanes, criaturas mitológicas y nórdicas, gigantes) y barcos pequeños, con música épica grave original. Úsala cuando el usuario escriba "CREA UN VIDEO" o "CREA 5 VIDEOS", o pida un monstruo marino, criatura, bestia, talasofobia o algo que sale del agua. No es para paisajes ni tormentas sin criatura; eso es dark-world-studio.
---

# Dark Fantasy Monster

Usa el motor de `dark-world-studio`. `st` es `python3 .claude/skills/dark-world-studio/scripts/studio.py`. Lee primero
[su SKILL.md](../dark-world-studio/SKILL.md): valen sus reglas (no fingir, cotizar, nada ajeno, no publicar sin permiso),
sus pasos y sus campos. Aquí está solo lo que cambia. Habla en español; prompts en inglés.

## Comandos

- **CREA UN VIDEO:** un video completo, de la idea al archivo.
- **CREA 5 VIDEOS:** cinco conceptos con criatura, barco y escenario distintos. Enséñalos con su costo total antes de
  generar; luego prodúcelos de uno en uno.

Antes de inventar, `st usados`. `st validar` rechaza cualquier criatura, barco o escenario ya usado.

## El estilo de la referencia

Sale del análisis del video del usuario (27 s, 30,8 millones de vistas). Copia el lenguaje, nunca la criatura, la escena ni
el metraje:

1. **La luz es un cebo.** Abre con algo hermoso e inexplicable: una luz sola en agua negra. El monstruo no sale en el
   hook.
2. **Cámara de náufrago.** A ras de agua, con olas tapando el objetivo; baja, sube, vuelve a bajar. Parece una sola toma.
3. **Casi negro.** Una fuente de luz. Primero dientes y ojos, después silueta, casi nunca el cuerpo entero.
4. **Lento.** La criatura pasa cerca sin atacar. El peligro es que esté ahí.
5. **Doble revelación.** Hacia dos tercios, lo que creías el monstruo resulta pequeño, o lo que creías paisaje está vivo.
   Es la escena que se comparte.
6. **Vuelve la calma** con la misma imagen del principio, y el bucle no se nota.
7. **Paleta:** azul marino arriba, verde negruzco debajo, luz blanca fría.

## Estructura

| Fase | Segundos | Qué pasa |
| --- | --- | --- |
| hook | 0-3 | La luz, el sonido o la forma que no encaja |
| impacto | 3-9 | El barco o el escenario; primera señal bajo el agua (`entrada: inmersion`, sfx burbujas) |
| intensidad | 9-16 | Acercamiento: ojo, dientes, piel. Pasa junto a la cámara |
| epico | 16-23 | La escala real. Un rugido, solo aquí |
| final | 23-27 | Silencio y una última duda |

## Proyecto

`st nuevo --categoria monstruos` ya trae música `abismal`, color `abisal` y mínimo de 20 s. Añade:

- `criatura`, `barco`, `escenario`: una frase corta cada uno.
- `biblia`: el aspecto exacto de la criatura en inglés, 40 a 70 palabras: silueta, piel, ojos, dientes, un rasgo único y
  su tamaño comparado con el barco. `st pedidos` la añade a cada plano con `"con_criatura": true`.
- `referencia`: `job_id` del mejor retrato de la criatura. Desde entonces todos sus planos salen de esa imagen.
- `prompt_clip`: el movimiento de un plano `video`. `st pedidos` pide primero el fotograma y, ya aprobado, el clip que
  nace de él. Con solo los fotogramas ya se puede montar un `--borrador` para juzgar el ritmo antes de pagar clips.

Orden: retrato de la criatura (el plano de `intensidad`) → míralo → `referencia` → resto de fotogramas → borrador → clips.

Sonido: ambiente `oceano` y `submarino`; sfx `lamento` lejano en impacto, `latido` y `crujido` en intensidad, `rugido` en
epico. `atmosfera: plancton` bajo el agua y `niebla` arriba. Sube `exposicion` si no se ve en un móvil al sol.

Canción conocida: `musica.externa`, como explica la otra Skill. No extraigas el audio de la referencia.

## Prompts de criatura

- Describe un animal, no un "monstruo": anatomía, peso, parásitos, cicatrices, agua que cae de la piel.
- La cámara y la única luz siempre explícitas: "seen from water level, lit only by the boat's lantern".
- La escala con algo conocido en el mismo cuadro. "The eye is wider than the hull."
- Movimiento: una sola cosa, lenta y pesada. "The eyelid slides open; water pours off the ridges; the boat drifts."
- Nada de criaturas de películas o juegos, ni nombres de artistas. Miedo, no sangre.

## Niveles

**Empieza siempre por el nivel gratis**, salvo que el usuario pida otro. Los de pago generan con IA y se ven más reales.

| Nivel | Material | Créditos aprox. |
| --- | --- | --- |
| **gratis** | Animación 3D propia con Blender, todo en movimiento real | 0 |
| eco | 7 fotogramas + 2 clips | 15,25 |
| pro | 7 fotogramas + 4 clips | 25,25 |
| máximo | 7 fotogramas + 7 clips Kling 3.0 | desde 58 |

El límite de gasto sin preguntar es de 16 créditos por video. Si el saldo no llega, dilo y haz el gratis.

## Nivel gratis: animación 3D

Ejemplo completo: [`escena3d/`](../../../dark-world/monstruos/2026-12-24_el-faro-que-respira/escena3d/). `mundo.py` trae mar,
niebla, piel, dientes, ojo, barco, halos y cascadas; `escenas.py`, las tomas; `render.sh` lo rinde y se
puede retomar.

1. `uv venv -p 3.13 b3d && uv pip install -p b3d bpy scikit-image scipy`, en el directorio temporal (el paquete pesa 430 MB).
2. Copia `escena3d/` al proyecto nuevo. Escribe otra función de criatura en lugar de `leviatan()` (volúmenes sumados con
   `suma` y restados con `resta`), otro barco y otras tomas. No cambies solo el color: sería el mismo monstruo.
3. Mira la criatura con `ver.py`. Luego saca un cuadro o dos de cada toma con `--ancho 360 --de N --a N+1` y míralos.
   Corrige hasta que cada toma se entienda en miniatura.
4. Lanza `render.sh` en segundo plano: con 4 núcleos cada cuadro a 608x1080 tarda unos 7 s; con SALTO 2 e interpolación, la mitad de tiempo. Une los cuadros a 24 fps,
   amplía a 1080x1920 y sigue con `st traer`, `st montar` y `st control`.

Lecciones: las luces de una toma submarina van bajo la superficie, que tapa la luz; un halo se pone delante del ojo en la
línea hacia la cámara; si la criatura no se ve, recórtala con claridad detrás antes de iluminarla de frente.

Si el usuario pondrá una canción en la app, mide sus pausas en la grabación y haz caer ahí los cortes. Dile en qué punto
de la canción debe empezar.
