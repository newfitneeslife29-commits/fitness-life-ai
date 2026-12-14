# Informe de pruebas

Fecha: 2026-12-14. Todo lo indicado aquí se ejecutó en esta sesión; nada está supuesto.

## Tests automáticos — backend (pytest, PostgreSQL 16 real `pdai_test`)

`python -m pytest -q` → **60 passed** (≈17 s). Sin llamadas a APIs externas (fuentes falsas solo de test en `tests/fakes.py`, HTTP simulado con respx).

| Archivo | Qué cubre |
| --- | --- |
| `test_finance.py` (7) | Economía unitaria calculada a mano, margen bruto ≠ beneficio, CPA derivado de CPM/CTR/CVR, costes fijos, 3 escenarios y veredicto, verificación pendiente |
| `test_rules.py` (9) | Neutralización de inyección en documentos externos, coste LLM, cumplimiento de anuncios, conceptos distintos, señales, reglas de riesgo, etiquetas de creatividades con muestra, evaluación de experimentos, cifrado/redacción de secretos, política de contraseñas |
| `test_api.py` (14) | Registro/login con cookie (sin token en JSON), token solo para `X-Client: api`, bloqueo por intentos, 401, **CSRF**, logout, **aislamiento multi-tenant** (404), validación de configuración, secretos nunca devueltos ni auditados, catálogo de fuentes no accesibles |
| `test_jobs.py` (8) | Trabajo completo con evidencia y sin estados VALIDATED; endpoints de informe/candidato/finanzas; **pausa y reanudación idempotente** (las tareas terminadas no se repiten); cancelación; **tope de peticiones → WAITING_FOR_APPROVAL → aprobación auditada → completa**; fuentes caídas → PAUSED (no "completado" vacío); presupuesto; límite de trabajos activos |
| `test_creative.py` (8) | Conceptos sin LLM etiquetados como plantilla; no se aprueba un concepto con avisos de cumplimiento; vídeo exige credenciales; **Higgsfield simulado: estimación sin envío → aprobación → envío con Idempotency-Key → sin doble envío → polling → descarga**; nsfw registra reembolso; validación del adaptador; reglas de experimento (inconcluso sin muestra, VALIDATED con éxito); métricas imposibles rechazadas |
| `test_members_reports.py` (6) | Invitación → registro con registro cerrado, token de un solo uso y ligado al email, nunca listado ni auditado; viewer sin escritura; cambio de rol y expulsión (revoca sesiones); invitaciones aisladas por organización; invitación revocada rechazada; PDF válido; CSV de Meta con fila "Total" y "$"; importación todo-o-nada con errores por fila |
| `test_byok.py` (3) | Claves de pago del servidor ignoradas por defecto (Integraciones en *pending_credentials*, vídeo no configurado, LLM no disponible); claves de la organización usadas y no visibles para otra organización; `ALLOW_SERVER_PAID_CREDENTIALS=true` las reactiva |
| `test_sources.py` (5) | Parseo de Stack Exchange, circuit breaker ante 429 (no más peticiones), host inalcanzable falla rápido con mensaje correcto, 403 = no disponible sin reintentos, tope de peticiones comprobado **antes** de enviar |

Errores reales encontrados por los tests y corregidos: `GROUP BY` inválido en `/api/usage` (500), precio mínimo > máximo aceptado, la aprobación exigía añadir dinero aunque solo faltaran peticiones, el tope de peticiones permitía una petición de más.

## Frontend

- `npm run typecheck` y `npm run build` (Next.js 16.5.1): OK, 17 rutas.
- Navegación real con Playwright contra el backend en marcha (login + 12 páginas + calculadora + modo oscuro): **0 errores de consola**. Capturas revisadas: informe de trabajo, calculadora de 3 escenarios, modo oscuro.

## Migraciones y contenedores

- `alembic upgrade head` sobre base vacía: OK (25 tablas + `alembic_version`); migración `0002` probada en subida, bajada y subida. `alembic check`: sin diferencias con los modelos.
- Imágenes Docker de `api` y `web` construidas y `docker compose up` con db, redis, api (aplica migraciones), worker y web: todos *running*; `/api/health` OK directo y a través del proxy de Next. (Para construir aquí hubo que inyectar el certificado del proxy del sandbox en una copia temporal del Dockerfile; el Dockerfile del repositorio no lo necesita.)
- Dentro de Docker el sandbox no da salida a Internet: el trabajo de prueba terminó **PAUSED** con "No documents could be collected", el comportamiento correcto.

## Comprobaciones con servicios reales

| Servicio | Resultado |
| --- | --- |
| Higgsfield `POST /estimate/minimax/hailuo-2.3/standard/image-to-video` con `HF_API_KEY` | **200** `{"credits":"4.480","usd":"0.280"}` — credenciales válidas |
| Higgsfield envío real (autorizado por el usuario), imagen real de la gorra Fitness Life Edition | **403 `not_enough_credits`**: la cuenta no tiene saldo. La app marcó el vídeo como failed con el motivo y no registró gasto |
| Stack Exchange API | Alcanzable; la IP compartida del sandbox recibe **429/400 throttle_violation** con frecuencia (sin `STACKEXCHANGE_KEY`) |
| HN Algolia, CPSC SaferProducts, openFDA | Alcanzables, 200 |
| Wikimedia Pageviews | **429 para cualquier User-Agent** desde esta IP (limitación del entorno) |
| en.wikipedia.org | Bloqueado por la política de red del sandbox (403 del proxy) |
| Anthropic API | **No probado: no hay `ANTHROPIC_API_KEY`** en el entorno. Los agentes usan reglas |
| Reddit, eBay, AliExpress, CJ, Meta Ad Library | **No probados: sin credenciales.** Implementados según su documentación oficial |

## Ejecuciones reales de investigación (fuentes vivas, sin LLM)

| # | Configuración | Resultado |
| --- | --- | --- |
| 1 | kitchen, pets, quick | SE limitado → 0 datos, el trabajo se marcó COMPLETED vacío (**defecto**, corregido: ahora PAUSED) |
| 2 | office & desk, travel, semilla "cable organizer" | 184 docs, 114 evidencias, 4 candidatos: 3 REJECTED, 1 INCONCLUSIVE (cobertura 39 %) |
| 3 | kitchen, pets, semillas "drawer organizer", "pet hair remover" | 50 s, 224 docs (HN 95, SE 129), 153 evidencias, 3 candidatos: 1 INCONCLUSIVE, 2 REJECTED. Detectados y corregidos: motivo de rechazo vacío; rechazo fatal por retiradas de un sustantivo genérico ("box"); semilla "pet hair remover" no reconocida como producto |
| 4 | pets, cleaning, home org., semillas "pet hair remover", "litter box" | SE limitado (22 tareas incompletas, informadas); "litter box" INCONCLUSIVE con riesgo medio (antes rechazado por error) |

Ningún candidato llegó a PROMISING: con las fuentes disponibles (sin competencia, sin proveedores, sin LLM) la cobertura de evidencia no supera el 60 % exigido. Es el resultado esperado y honesto.

## Iteración 2 (2026-12-14)

- Navegador: invitación creada en Ajustes → abierta en otro navegador → registro → entra como *member* en la misma organización. 0 errores de consola.
- PDF del informe generado desde datos reales (3 páginas) y revisado visualmente.
