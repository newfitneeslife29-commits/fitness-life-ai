# Estado del proyecto

**Último checkpoint verificado: 2026-12-14** — rama `claude/friendly-brown-rdgo9b`.
Si retomas el trabajo, empieza por este archivo y por [TEST_REPORT.md](TEST_REPORT.md).

## Resumen

Funcionalidad principal implementada y probada (51 tests backend, build y navegación del frontend, stack Docker completo). **No está lista para producción** hasta cerrar los puntos de la sección "Antes de producción".

## Qué funciona (verificado)

| Área | Estado |
| --- | --- |
| Auth, roles, multi-tenant, CSRF, auditoría | ✅ tests |
| Trabajos persistentes: cola, pausa, reanudar, cancelar, aprobación de presupuesto, idempotencia | ✅ tests + ejecuciones reales |
| Investigación con fuentes públicas reales (SE, HN, CPSC, openFDA) | ✅ 4 ejecuciones reales |
| Problemas, candidatos, 15 dimensiones, abogado del diablo, estados | ✅ (modo reglas) |
| Finanzas (3 escenarios, CPA máx., ROAS equilibrio) | ✅ tests + UI |
| Experimentos → VALIDATED/SCALABLE solo con datos | ✅ tests |
| Analítica de anuncios (entrada manual) con etiquetas por muestra | ✅ tests |
| Creative Studio (plantillas) + cumplimiento | ✅ tests |
| Higgsfield: credenciales reales verificadas con `/estimate` (gratis); ciclo completo probado con HTTP simulado | ✅ / ⚠️ no se ha generado un vídeo real (cuesta dinero, requiere tu aprobación en la UI) |
| Frontend: 17 rutas, claro/oscuro, responsive | ✅ build + Playwright |
| Docker Compose (db, redis, api, worker, web) | ✅ arrancado y health OK |
| CI GitHub Actions | ✅ creado, ⚠️ aún no visto en ejecución en GitHub |

## Pendiente / limitaciones conocidas

1. **Claude sin probar en vivo**: no hay `ANTHROPIC_API_KEY`. Con clave, la extracción de problemas e ideas mejora mucho (ahora: reglas, pocos candidatos). Primer paso al retomarlo: añadir la clave en Integraciones → "Test connection" → lanzar un trabajo `standard`.
2. **Fuentes con credenciales sin probar**: Reddit, eBay, AliExpress, CJ, Meta Ad Library (implementadas según documentación oficial; sin credenciales no se pueden verificar). Sin eBay/Meta la competencia queda *no evaluable*; sin AliExpress/CJ no hay ofertas automáticas (se pueden añadir manualmente).
3. **Cuotas por IP**: Stack Exchange (sin clave) y Wikimedia limitan la IP compartida de este entorno. Con `STACKEXCHANGE_KEY` y una IP propia se resuelve.
4. **APIs de anuncios (Meta/TikTok/Google Ads)**: planificadas; requieren apps aprobadas. Ahora los resultados se introducen a mano. Nunca se lanzarán campañas automáticamente.
5. **Informe PDF**: el informe de 20 secciones existe como JSON (`/api/candidates/{id}/report`) y en la UI; falta exportación PDF.
6. **Gestión de miembros** de la organización (invitar usuarios) no tiene UI/endpoint todavía; roles ya soportados en el modelo.
7. Mercados CA/GB/DE/AU: configuración aceptada; las fuentes y supuestos financieros están calibrados para EE. UU.

## Antes de producción

- `ENVIRONMENT=production`, `SECRETS_ENCRYPTION_KEY` (obligatoria, el arranque falla sin ella), `COOKIE_SECURE=true`, HTTPS delante, `HTTP_USER_AGENT` con tu URL/email de contacto, `ALLOW_REGISTRATION` según convenga.
- Backups de PostgreSQL y almacenamiento S3 para vídeos (`STORAGE_BACKEND=s3`).
- Revisar términos de cada API con tu cuenta y uso comercial.
- Ver la CI pasar en GitHub.

## Cómo continuar

```bash
cd product-discovery-ai/backend && . .venv/bin/activate   # o recrear: pip install -r requirements-dev.txt
python -m pytest -q                                        # debe dar 51 passed
uvicorn app.main:app --port 8000 & python -m app.worker &
cd ../frontend && npm run dev
```
