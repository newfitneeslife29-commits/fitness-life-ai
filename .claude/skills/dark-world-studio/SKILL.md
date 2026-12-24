---
name: dark-world-studio
description: Crea videos verticales 9:16 de 15 a 35 segundos, cinematográficos, oscuros y épicos (océanos violentos, vikingos y paisaje nórdico, vértigo, naturaleza aterradora, misterio y terror) para YouTube Shorts, Reels y TikTok. Hace el proceso entero, con idea, guion, imágenes y clips, música y efectos originales, color, montaje, control de calidad y textos de publicación. Úsala cuando el usuario pida un video, short, reel o TikTok oscuro, épico, de terror, de tormentas, mar, vikingos, abismos, volcanes o lugares abandonados, o pida ideas virales de ese estilo. Si el centro es un monstruo o criatura, usa dark-fantasy-monster.
---

# Dark World Cinematic Studio

El usuario escribe una frase ("crea un océano aterrador con música vikinga") y recibe un video terminado. Tú escribes
idea, guion y prompts; no se los pidas. Habla en español. Los prompts van en inglés.

`st` es `python3 .claude/skills/dark-world-studio/scripts/studio.py`. Los proyectos se guardan en
`dark-world/<categoría>/<fecha>_<título>/`.

## Reglas

- **No finjas.** Si una herramienta falla, no hay saldo o un plano es una imagen con movimiento de cámara y no un clip,
  dilo. Cada plano entra con `st traer`, que anota su procedencia.
- **Lo más barato que siga viéndose profesional.** El nivel por defecto es *eco*.
- **Gasto:** cotiza siempre antes de generar y di el total en una línea. Hasta 8 créditos por video, sigue sin preguntar
  si el usuario pidió ese video. Por encima, o si no alcanza el saldo, pregunta una vez. No repitas una generación
  pagada más de una vez sin avisar.
- **Nada ajeno:** ni canciones comerciales, ni metraje sin licencia clara, ni copias de videos de otros creadores.
- No publiques en ninguna red si no te lo piden en ese momento.

## Niveles

| Nivel | Material | Créditos aprox. |
| --- | --- | --- |
| gratis | Metraje real de Wikimedia Commons (`st buscar`) o del usuario | 0 |
| **eco** | 1 clip Kling 2.6 usado en 3 planos + 3 o 4 imágenes animadas | 7 a 8 |
| pro | 2 clips en 4 o 5 planos + 2 imágenes | 11,5 |
| máximo | Un clip por plano; Seedance 4K si lo piden | desde 30 |

La música, los efectos, el color y el montaje son locales y gratis en todos. Modelos, precios medidos y límites:
[references/herramientas.md](references/herramientas.md).

## Proceso

1. **Comprueba.** `st revisar`, y `balance` de Higgsfield si vas a generar.
2. **Idea.** Piensa 5 y puntúalas con [references/viral.md](references/viral.md). Quédate con la mejor y dila en una
   frase. Si solo pidió ideas, entrega las 5 con su puntuación y para aquí.
3. **Guion.** `st nuevo --titulo … --categoria …` y edita `proyecto.json`. Lee antes la categoría en
   [references/estilos.md](references/estilos.md) y la fórmula de prompts en [references/prompts.md](references/prompts.md).
   Decide qué planos son `video`, cuáles `imagen` y cuáles reutilizan un clip con `usa`. `st validar P`.
4. **Genera.** `st pedidos P` da las peticiones listas. Cotiza con `estimate_*_cost`, genera con
   `generate_image_batch` / `generate_video_batch` y espera con `jobs_wait`.
   Orden que ahorra: primero la imagen del plano clave; mírala; si es buena, anímala con Kling como `start_image`.
5. **Trae.** `st traer P 01 URL --herramienta higgsfield --modelo … --trabajo … --creditos …`. **Mira cada imagen y tres
   cuadros de cada clip.** Rechaza anatomía rota, objetos que cambian de forma, agua de plástico, texto inventado.
6. **Monta.** `st montar P --borrador` (rápido, 540x960) → `st control P` → mira `salida/hoja.jpg` → corrige →
   `st montar P` en segundo plano (tarda 1 o 2 minutos) → `st control P`.
7. **Entrega.** Rellena `publicacion`, `st publicar P`, y envía `salida/publicar/youtube-shorts.mp4` y `publicacion.md` con SendUserFile (el master pesa mucho más). Resume:
   nivel, créditos gastados, qué planos son clip y cuáles imagen animada.

Arregla lo que `control` marque como FALLA antes de entregar.

## proyecto.json

- `escenas[].fase`: hook > impacto > intensidad > epico > final, en ese orden y todas. El hook dura 3 s como mucho.
- `duracion`: aproximada. El montaje la ajusta para que los cortes caigan sobre el pulso de la música.
- `movimiento`: fijo, acercar, alejar, vertigo, caida, subir, bajar, izquierda, derecha.
- `sacudida`: 0 a 2 (1 = cámara en mano leve). Los golpes, truenos y olas sacuden la cámara solos.
- `usa: "01"`: mismo clip que la escena 01. Cambia `desde` (segundo), `zoom` (1 a 2), `centro` ([x, y] de 0 a 1, qué encuadra el zoom) y `velocidad` para que parezca
  otro plano. `velocidad` 0.6 a 0.75 da cámara lenta interpolada (suma cerca de medio minuto de render por segundo).
- `atmosfera`: lluvia, nieve, ceniza, niebla, plancton (`atmosfera_fuerza` 0 a 1). `relampagos`: [segundos].
- `exposicion`: 0.5 a 2; sube a 1.2 o 1.4 los planos con sombras cerradas, que en un móvil se pierden.
- `entrada`: flash, negro o inmersion. Sin nada, corte seco, que es lo normal. `foco`: 0 a 1, qué parte se conserva si el
  material es horizontal.
- `sfx`: `{"tipo":"trueno","en":0.4,"ganancia":-8,"pan":0}`. Tipos: trueno, golpe, ola, crujido, subida, barrido,
  latido, eco, rugido, lamento, burbujas. O `archivo` dentro del proyecto.
- `ambiente`: oceano, viento, lluvia, fuego, bosque, vacio, submarino.
- `musica.estilo`: viking, coros, guerra, oscura, terror, orquestal, suspenso, abismal (voces graves). O `archivo` + `licencia`: los cortes se
  ajustan a sus golpes.
- `musica.externa: "canción de artista"`: sin música, solo efectos. Es la vía cuando piden una canción conocida: no la
  descargues ni la incrustes; se añade en la app al publicar, con la licencia de la plataforma. Las cuentas de empresa
  solo pueden usar la biblioteca comercial.
- `audio_clip`: dB a los que suena el audio propio del clip.
- `color`: abismo, nordico, acero, brasa, ceniza, abisal, ninguno. `semilla`: cámbiala para otra música del mismo estilo.
- `bucle`: segundos en que el final se funde con el principio.
- `publicacion`: titulo, descripcion, texto (primer comentario), hashtags. Se puede afinar por plataforma con una clave
  `youtube-shorts`, `facebook-reels`, `instagram-reels` o `tiktok`. Consejos en [references/viral.md](references/viral.md).

Tras cambiar los scripts, ejecuta `scripts/prueba.sh` (sin red ni créditos, menos de un minuto).
