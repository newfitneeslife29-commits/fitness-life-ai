# Changelog

## 0.3.0 — 2026-12-14

- **Claves propias por organización (BYOK)**: Claude y Higgsfield solo usan las claves que conecta cada organización en Integraciones; las claves del servidor se ignoran salvo `ALLOW_SERVER_PAID_CREDENTIALS=true`.
- Avisos en el panel, en Nueva investigación y en Creative Studio cuando falta una clave de pago, con enlace a Integraciones.
- Mensajes de error claros ("Claude/Higgsfield is not connected: add your own key in Integrations").
- 3 tests nuevos (`test_byok.py`): claves del servidor ignoradas por defecto, claves de la organización usadas y aisladas, opción explícita del operador.

## 0.2.0 — 2026-12-14

- Miembros e invitaciones: enlace de un solo uso (7 días, solo se guarda el hash), roles, expulsión con revocación de sesiones; registro por invitación aunque el registro público esté cerrado. Migración `0002`.
- Informe de oportunidad en PDF (`/api/candidates/{id}/report.pdf`).
- Importación CSV de resultados de campañas (alias de columnas de Meta, TikTok y Google Ads; todo o nada).
- Prueba real de Higgsfield: la cuenta no tiene créditos; manejo correcto sin cargo.

## 0.1.0 — 2026-12-14

Primera versión funcional.

- Backend FastAPI: auth (cookie HttpOnly, CSRF, argon2, bloqueo, roles), multi-tenant, auditoría, límites de gasto, credenciales cifradas, cabeceras de seguridad, redacción de logs.
- 24 tablas (migración `0001`): organizaciones, usuarios, proyectos, trabajos, tareas, fuentes, evidencia, problemas, candidatos, evaluaciones, proveedores, ofertas, cálculos, decisiones, proyectos/conceptos/assets creativos, experimentos, métricas, integraciones, ledger de uso, auditoría.
- Cola de trabajos en Postgres con leases, heartbeat, pausa/reanudar/cancelar, aprobación de presupuesto, tareas idempotentes.
- 12 agentes y orquestador; fuentes oficiales con rate limit, reintentos y circuit breaker; Claude opcional con guardas anti-inyección.
- Finanzas completas con 3 escenarios; scoring de 15 dimensiones ajustado por evidencia; abogado del diablo; experimentos con criterios congelados.
- Creative Studio con comprobación de cumplimiento; vídeo con Higgsfield (estimación, aprobación, envío idempotente, polling, reembolso en fallos).
- Frontend Next.js con todas las pantallas, modo claro/oscuro, responsive.
- Docker Compose, CI (`.github/workflows/product-discovery-ci.yml`), 51 tests.

### Correcciones tras ejecuciones reales
- Trabajo sin datos ya no termina "COMPLETED": queda PAUSED con el motivo.
- User-Agent con URL de contacto; hosts inalcanzables fallan rápido y no se reintentan 16 veces; mensaje distinto para "inalcanzable" y "limitado".
- Tope de peticiones comprobado antes de enviar.
- Retiradas CPSC genéricas ya no causan rechazo fatal; motivos de rechazo siempre explícitos.
- `/api/usage` devolvía 500 (GROUP BY); validación precio mín ≤ máx; aprobación de solo peticiones.
