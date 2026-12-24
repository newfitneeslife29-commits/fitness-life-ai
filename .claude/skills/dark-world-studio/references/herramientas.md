# Herramientas: qué hay de verdad

Comprobado el 2026-12-24. Los precios cambian: cotiza siempre con `estimate_*_cost` (es gratis).

| Herramienta | Estado | Clave |
| --- | --- | --- |
| FFmpeg + numpy (montaje, color, música, efectos) | Funciona | No |
| Higgsfield (conector) | Funciona, gasta créditos de la cuenta | No, es el conector |
| Kling 2.6, 3.0 | Funciona a través de Higgsfield | No |
| Kling directo, Runway, ElevenLabs directo | Sin conectar. Cada uno pide su clave de pago | Sí |
| Wikimedia Commons (metraje libre) | Funciona (`st buscar`). Mucho clima, volcanes y naturaleza de agencias públicas; poco material épico. Limita las peticiones: busca de una en una | No |

Runway no está en Higgsfield. No hace falta para nada de lo que hace esta Skill.

## Precios en Higgsfield (créditos, 9:16)

| Qué | Créditos |
| --- | --- |
| Imagen 2K, `use_case` nature_animals o places | 0,75 |
| Imagen 2K, `use_case` film_story (medido por saldo) | 1,5 |
| Imagen 4K | 2 |
| Kling 2.6, 5 s sin audio | **5** (mejor relación calidad y precio) |
| Kling 3.0 std sin audio, 3 s / 5 s | 4,5 / 7,5 |
| Grok 1.5 Lite 720p, 3 s / 5 s | 3 / 5 |
| Wan 2.6 720p, 5 s | 7,5 |
| MAGI-2 1080p con audio, 4 s | 10 |
| Seedance 2.6 720p sin audio, 4 s | 28 |
| Música ElevenLabs v2.5, 22 s | 3,2 |
| Efecto Mirelo, 8 s | 3,8 |

No pagues música ni efectos por defecto: la síntesis local es gratis y encaja con los cortes. Si el usuario quiere voces
o coros realistas, ofrece `elevenlabs_music_v2_5` y guárdala en `audio/` con su `licencia`.
`search_sound_effects` da grabaciones reales (Epidemic Sound); la búsqueda no gasta, la descarga consume cupo y vale para
un solo video.

## Resolución

El master sale a 1080x1920, que es lo que muestran las cuatro redes en un móvil. Para 4K real hacen falta imágenes 4K o clips
4K y `"resolucion": [2160, 3840]`; tarda unas cuatro veces más. Ampliar un clip de 1080 no añade detalle: no lo llames 4K.

## Kling con imagen inicial

Sube nada: el `job_id` de la imagen sirve como referencia.
`{"model":"kling2_6","duration":5,"sound":false,"aspect_ratio":"9:16","prompt":"…","medias":[{"role":"start_image","value":"<job_id>"}]}`
En el proyecto se ponen en `escenas[].parametros`, que `st pedidos` mezcla con lo demás.

## Metraje libre

`st buscar` solo devuelve dominio público, CC0 y CC BY, que permiten editar y monetizar. Al traerlo pasa
`--herramienta commons --real --licencia … --autor … --pagina …`: `st publicar` añade el crédito que exige CC BY.
Comprueba la página de origen si aparecen personas o marcas.
