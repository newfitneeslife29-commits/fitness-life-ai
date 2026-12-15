# Estado del proyecto

**Último checkpoint verificado: 2026-12-14** — rama `claude/friendly-brown-rdgo9b`.
Si retomas el trabajo, empieza por este archivo y por [TEST_REPORT.md](TEST_REPORT.md).

## Resumen

Funcionalidad principal implementada y probada (60 tests backend, build y navegación del frontend, stack Docker completo). **No está lista para producción** hasta cerrar los puntos de la sección "Antes de producción".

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
| Higgsfield: credenciales verificadas; estimación real ($0.28) y envío real con tu autorización | ⚠️ **la cuenta de Higgsfield no tiene créditos** (`403 not_enough_credits`): no se generó ni cobró nada; el vídeo de prueba queda "failed" y se reintenta con "New variant" al recargar |
| Miembros: invitaciones (enlace de un solo uso, 7 días), roles, expulsar | ✅ tests + navegador |
| Informe PDF por producto | ✅ tests + revisado |
| Importación CSV de resultados (Meta/TikTok/Google, todo o nada) | ✅ tests |
| Claves propias por organización (BYOK) para Claude y Higgsfield; avisos en la interfaz | ✅ tests + Playwright |
| Frontend: 17 rutas, claro/oscuro, responsive | ✅ build + Playwright |
| Docker Compose (db, redis, api, worker, web) | ✅ arrancado y health OK |
| CI GitHub Actions | ✅ ejecutado en GitHub: success (run 49393853433) |

## Pendiente / limitaciones conocidas

1. **Claude sin probar en vivo**: ninguna organización ha conectado una clave de Anthropic. Con BYOK (por defecto) cada organización la añade en **Integraciones → Claude → Save → Test connection** y luego lanza un trabajo `standard`. Las claves del servidor solo se usan con `ALLOW_SERVER_PAID_CREDENTIALS=true`.
2. **Fuentes con credenciales sin probar**: Reddit, eBay, AliExpress, CJ, Meta Ad Library (implementadas según documentación oficial; sin credenciales no se pueden verificar). Sin eBay/Meta la competencia queda *no evaluable*; sin AliExpress/CJ no hay ofertas automáticas (se pueden añadir manualmente).
3. **Cuotas por IP**: Stack Exchange (sin clave) y Wikimedia limitan la IP compartida de este entorno. Con `STACKEXCHANGE_KEY` y una IP propia se resuelve.
4. **APIs de anuncios (Meta/TikTok/Google Ads)**: planificadas; requieren apps aprobadas. Ahora los resultados se introducen a mano. Nunca se lanzarán campañas automáticamente.
5. **Higgsfield sin créditos**: la cuenta probada no tiene créditos. Con BYOK cada organización conecta su propia clave de Higgsfield (y paga sus créditos) en Integraciones.
6. Las invitaciones no envían email (copias el enlace); una persona con cuenta en otra organización no puede unirse a una segunda.
7. Mercados CA/GB/DE/AU: configuración aceptada; las fuentes y supuestos financieros están calibrados para EE. UU.
8. **Versión personal (en uso)**: `personal-page/index.html`, publicada como página privada de Claude (https://claude.ai/artifact/RuHrxVjGBt4md9fU18zc14). Investiga con la búsqueda web de Claude (fuentes enlazadas), calcula margen y beneficio, guarda productos en tu espacio privado, registra pruebas, genera ideas de anuncio y vídeos con el conector Higgsfield (presupuesto + aprobación explícita + saldo), compara y descarga informes. Sin servidor ni claves. Probada con dobles de prueba en Playwright; la búsqueda real y Higgsfield real se prueban al abrirla.
   - Checkpoint 2026-12-15 (versión 1797303664-47a7): app con Inicio (radar de hits guardado en `sys-radar`), Nichos (8 nichos puntuados por fórmula, guardados en `sys-niches`), Investigar (4 búsquedas separadas Amazon/TikTok/proveedores/quejas → comprobación de que cada URL citada salió en `res.sources` → fusión entre plataformas → verificación a fondo de los mejores → nota y probabilidad de hit calculadas por código), Mis productos y Comparar. Los documentos `sys-*` comparten la colección `data/users/<uid>` y se excluyen de los productos guardados. Probado solo con dobles de prueba (Playwright, sin errores); la búsqueda web real no se ha ejecutado desde esta sesión.
   - Checkpoint 2026-12-15 (versión 1797304498-f44b): investigación de vendedores (`sellerDive`): tiendas Shopify/TikTok Shop de cada producto, sus cuentas, vídeos con fecha y estadísticas, anuncios vistos y margen con el precio de cada vendedor. Impulso reciente (`momentumOf`): hit naciente / calentándose / tendencia vieja según vídeos de ≤30 días y >90 días; las señales de más de 90 días no puntúan. Nuevo escaneo `sellers` y modo “Vendedores de Shopify”. Probado solo con dobles de prueba.
9. **Despliegue del SaaS completo**: `Dockerfile.railway` (un solo servicio) preparado pero **sin construir ni desplegar**: Docker Hub limita esta IP (429) y la cuenta de Railway tiene la prueba caducada ("select a plan"). Al activar un plan: crear proyecto + Postgres + servicio con `Dockerfile.railway`, variables del README, crear la cuenta y cerrar el registro.

## Antes de producción

- `ENVIRONMENT=production`, `SECRETS_ENCRYPTION_KEY` (obligatoria, el arranque falla sin ella), `COOKIE_SECURE=true`, HTTPS delante, `HTTP_USER_AGENT` con tu URL/email de contacto, `ALLOW_REGISTRATION` según convenga.
- Backups de PostgreSQL y almacenamiento S3 para vídeos (`STORAGE_BACKEND=s3`).
- Revisar términos de cada API con tu cuenta y uso comercial.
- Mantener la CI en verde.

## Cómo continuar

```bash
cd product-discovery-ai/backend && . .venv/bin/activate   # o recrear: pip install -r requirements-dev.txt
python -m pytest -q                                        # debe dar 60 passed
uvicorn app.main:app --port 8000 & python -m app.worker &
cd ../frontend && npm run dev
```
