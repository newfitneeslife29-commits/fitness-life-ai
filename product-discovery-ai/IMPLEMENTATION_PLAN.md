# Plan de implementación

| Fase | Contenido | Estado |
| --- | --- | --- |
| 1. Fundaciones | Config, modelos (24 tablas), Alembic, auth/roles/CSRF, multi-tenant, auditoría, cifrado de credenciales, límites de gasto | ✅ |
| 2. Trabajos | Cola Postgres con leases, estados (QUEUED…CANCELLED), checkpoints, tareas idempotentes, aprobación de presupuesto | ✅ |
| 3. Investigación | Adaptadores de APIs oficiales, rate limit, circuit breaker, registro de fuentes no accesibles; agentes discovery → consumer intel → problemas → productos | ✅ (Claude pendiente de clave) |
| 4. Evaluación | Demanda, competencia, proveedores, riesgo, finanzas, abogado del diablo, scoring de 15 dimensiones, siguiente experimento, informe | ✅ |
| 5. Creatividad | Conceptos/hooks/guiones, cumplimiento, Higgsfield con estimación y aprobación, galería, export CSV | ✅ (vídeo real pendiente de tu aprobación) |
| 6. Validación | Experimentos con criterios congelados, métricas manuales, analítica y etiquetas estadísticas, VALIDATED/SCALABLE | ✅ |
| 7. Producto | Frontend completo, Docker Compose, CI, documentación, tests | ✅ |

## Siguientes iteraciones (por valor)

1. Conectar Claude y repetir ejecuciones reales; ajustar prompts con resultados.
2. Credenciales de eBay + Meta Ad Library (competencia) y AliExpress/CJ (ofertas).
3. Exportación PDF del informe; invitación de miembros.
4. Importación CSV de métricas de Meta/TikTok/Google; más adelante, APIs de lectura de anuncios (solo lectura).
5. Calibración por mercado (CA, GB, DE, AU): IVA/aranceles, fuentes locales.
