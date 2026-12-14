# Product Discovery AI

Plataforma SaaS que investiga mercados (EE. UU. primero; CA, GB, DE, AU preparados) para encontrar **oportunidades de producto para tiendas Shopify basadas en problemas reales de consumidores**, no en tendencias. Cada conclusión enlaza a su evidencia; lo que no se puede medir se marca como *no evaluable*, nunca como "bajo".

> Estado actual y siguiente paso: ver [PROJECT_STATUS.md](PROJECT_STATUS.md). Resultados de pruebas: [TEST_REPORT.md](TEST_REPORT.md).

## Qué hace

1. **Investigación** en APIs oficiales y públicas (Stack Exchange, Hacker News, Wikimedia Pageviews, CPSC Recalls, openFDA; con credenciales: Reddit, eBay Browse, AliExpress Affiliate, CJ Dropshipping, Meta Ad Library). Sin scraping, sin evadir CAPTCHAs ni logins. Las fuentes que no tienen acceso legítimo (reseñas de Amazon, Google Trends, TikTok, Alibaba, tiendas Shopify) se listan como no accesibles.
2. **Problemas** agrupados y clasificados: mencionado → recurrente → importante → con disposición a pagar → comercialmente viable.
3. **Candidatos** evaluados por 12 agentes (demanda, competencia, proveedores, riesgo, finanzas, abogado del diablo, scoring, validación) con 15 dimensiones ponderadas. Las dimensiones sin evidencia cuentan 0 y bajan la cobertura.
4. **Estados**: DISCOVERED, RESEARCHING, PROMISING, INCONCLUSIVE, REJECTED. **VALIDATED/SCALABLE solo se alcanzan con experimentos reales** que cumplen criterios fijados de antemano y una muestra mínima.
5. **Finanzas** completas: COGS, aranceles, comisiones, devoluciones, contracargos, CPA, costes fijos; margen de contribución, CPA máximo, ROAS de equilibrio, 3 escenarios. El margen bruto nunca se presenta como beneficio.
6. **Creative Studio**: conceptos, hooks y guiones distintos (12 ángulos), comprobación de cumplimiento (sin claims médicos, testimonios inventados, antes/después, urgencia falsa…). **Vídeo con Higgsfield** (API oficial): estimación gratuita → aprobación explícita → generación → descarga.
7. **Experimentos y analítica** de anuncios (entrada manual o importación CSV de Meta/TikTok/Google; las APIs de Meta/TikTok/Google Ads están planificadas) con etiquetas que exigen muestra: *inconclusive*, *hypothesis*, *promising*, *provisional winner*, *data-backed winner*.

8. **Equipo**: invitaciones por enlace y roles. **Informe PDF** por producto.

## Seguridad y control de gasto

- Sesiones con cookie HttpOnly + cabecera anti-CSRF; contraseñas argon2; bloqueo tras intentos fallidos; roles owner/admin/member/viewer; aislamiento multi-tenant (404 para recursos de otra organización).
- Credenciales de integraciones cifradas (Fernet) en el servidor; nunca se devuelven al navegador ni se escriben en logs (filtro de redacción).
- Límites por trabajo, usuario y organización comprobados **antes** de cada llamada de pago; al llegar al límite el trabajo pasa a `WAITING_FOR_APPROVAL`. Tope de peticiones por trabajo comprobado antes de enviar.
- Contenido externo tratado como no confiable: solo entra al LLM dentro de `<external_document>` con etiquetas neutralizadas; el modelo no tiene herramientas.
- La plataforma **nunca** lanza anuncios ni cambia presupuestos publicitarios.

## Arquitectura

```
frontend/  Next.js 16 + TypeScript + Tailwind 4 (proxy /api → backend; modo claro/oscuro, responsive)
backend/   FastAPI + SQLAlchemy 2 + Alembic + PostgreSQL 16
           app/worker.py     cola persistente en Postgres (SKIP LOCKED, leases, heartbeat, reanudación)
           app/agents/       orquestador + agentes (tareas idempotentes con checkpoint)
           app/sources/      adaptadores de APIs oficiales (rate limit, reintentos, circuit breaker)
           app/llm/          Claude (salida estructurada, guardas anti-inyección, coste registrado)
           app/video/        adaptador Higgsfield (estimate/submit/status/cancel)
docker-compose.yml  db, redis, api (aplica migraciones), worker, web
```

## Puesta en marcha

### Docker

```bash
cp .env.example .env      # rellena SECRETS_ENCRYPTION_KEY y las claves que tengas
docker compose up --build
# web: http://localhost:3000   API: http://localhost:8000/api/docs (solo fuera de producción)
```

### Local (sin Docker)

```bash
# PostgreSQL 16 en marcha y una base 'pdai'
cd backend
python -m venv .venv && . .venv/bin/activate
pip install -r requirements-dev.txt
export DATABASE_URL=postgresql+psycopg://postgres@localhost/pdai
alembic upgrade head
uvicorn app.main:app --port 8000      # API
python -m app.worker                  # en otra terminal: ejecuta los trabajos

cd ../frontend && npm install && npm run dev   # http://localhost:3000
```

El primer usuario que se registra crea su organización como *owner*.

### Tests

```bash
cd backend && TEST_DATABASE_URL=postgresql+psycopg://postgres@localhost/pdai_test python -m pytest -q
cd frontend && npm run typecheck && npm run build
```

Los tests no llaman a ninguna API externa: usan fuentes de prueba claramente marcadas (`tests/fakes.py`) y HTTP simulado (respx).

## Claves (todas opcionales)

**Cada organización conecta sus propias claves (BYOK).** Los servicios de pago —Claude (Anthropic) y Higgsfield— solo funcionan con las claves que cada organización añade en **Integraciones** (se guardan cifradas y nunca vuelven al navegador). Así cada cliente paga directamente a su proveedor. Las variables `ANTHROPIC_API_KEY` y `HF_API_KEY` del servidor se **ignoran** salvo que pongas `ALLOW_SERVER_PAID_CREDENTIALS=true` (instalación de un solo cliente en la que el dueño del servidor paga por todos). Los límites de gasto y la aprobación previa siguen aplicándose también con claves propias.

| Variable | Para qué | Sin ella |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` (solo con `ALLOW_SERVER_PAID_CREDENTIALS=true`; si no, en Integraciones) | Análisis con Claude (agrupar problemas, ideas, crítica, guiones) | Reglas deterministas, etiquetadas como tales |
| `STACKEXCHANGE_KEY` | Cuota de 300 → 10 000 peticiones/día | Cuota por IP (se agota en IPs compartidas) |
| `REDDIT_CLIENT_ID/SECRET` | Conversaciones de consumidores | Se omite la fuente |
| `EBAY_CLIENT_ID/SECRET`, `META_AD_LIBRARY_TOKEN` | Competencia | Competencia = *no evaluable* |
| `ALIEXPRESS_*`, `CJ_API_KEY` | Ofertas de proveedores | Ofertas manuales; coste = tu máximo como cota superior |
| `HF_API_KEY` (`KEY_ID:KEY_SECRET`; igual que la anterior) | Vídeos con Higgsfield (de pago) | Vídeo en estado *pendiente de credenciales* |

También pueden añadirse por organización en **Integraciones** (se guardan cifradas).

## Despliegue personal en un solo servicio (Railway u otro PaaS con Docker)

`Dockerfile.railway` empaqueta web + API + worker en un contenedor (`deploy/start.sh`: migraciones, API y worker en `127.0.0.1`, web en `$PORT`). Necesita una base de datos PostgreSQL y estas variables:

`DATABASE_URL` (se acepta `postgres://…`), `ENVIRONMENT=production`, `SECRETS_ENCRYPTION_KEY`, `COOKIE_SECURE=true`, `APP_BASE_URL` y `ALLOWED_ORIGINS` (la URL pública), `ALLOW_REGISTRATION=false` una vez creada tu cuenta. Monta un volumen en `/srv/storage` para conservar los vídeos.
