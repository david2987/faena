# Jornix · Estado de implementación

Última actualización: 2026-12-03.

Leyenda: ✅ implementado · 🟡 implementado sin verificar contra una base real · ⏳ pendiente

> **Importante:** las migraciones SQL (`supabase/migrations/0001`–`0009`) todavía no se
> ejecutaron contra un proyecto Supabase real. Están escritas y revisadas, pero el primer
> `supabase db push` puede revelar errores de sintaxis u orden que haya que corregir.
> La lógica de dominio en TypeScript sí está verificada (Vitest, 45 tests) y el build de
> Next.js compila sin errores de tipos.

## Por módulo

| Módulo | Base de datos | Panel | App de campo | Estado |
|---|---|---|---|---|
| Fichaje con geocerca + selfie + offline | `registrar_fichaje`, inmutabilidad, corrección por registro nuevo | Asistencia en vivo, corrección | Fichar (GPS → selfie → confirmar), cola IndexedDB | 🟡 |
| Turnos | turnos, estados | Planificación semanal, copia | Próximos turnos en Inicio | 🟡 |
| Ausencias y cobertura | `detectar_faltas` (pg_cron 5 min), `sugerir/asignar_cubrefaltas`, licencias | Faltas, licencias, cubrefaltas | Cobertura (supervisor), pedir licencia | 🟡 |
| Horas | — (cálculo en `lib/domain/horas.ts`) | Horas por período | Mis horas | ✅ dominio / 🟡 UI |
| Prenómina | prenominas, ítems congelados al validar | Generar, ajustar, validar, Excel | — | 🟡 |
| Personal | empleados, documentos, sitios habilitados | ABM, ficha, alta de acceso de campo (celular + PIN) | — | 🟡 |
| Materiales y stock | movimientos inmutables, stock no negativo, pedidos, entregas, OC, recepciones | Pedidos, remito, stock, catálogo, compras | Pedir materiales, aprobar (supervisor) | 🟡 |
| Checklists | plantillas, tareas, ejecuciones | Plantillas con carga rápida | Ejecutar con fotos (offline) | 🟡 |
| Recorridos | puntos, cierre con firma, congelado | Recorridos + informe imprimible | Recorridos | 🟡 |
| Reclamos | QR público con límite por hora, dos relojes | Bandeja, respuesta, métricas | — | 🟡 |
| Portal de cliente | RLS por `cliente_id` | — | `/portal`: reclamos y alta | 🟡 |
| Comercial | parámetros versionados, cotizaciones, prospectos | Cotizador, propuesta PDF, embudo | — | 🟡 |
| Sistema | roles, permisos, auditoría, notificaciones, realtime | Usuarios y roles, auditoría, configuración | — | 🟡 |

## Pendiente

- ⏳ Aplicar las migraciones en Supabase y corregir lo que aparezca.
- ⏳ Tests SQL (pgTAP) de RLS: aislamiento entre empresas, inmutabilidad, congelamiento, stock.
- ⏳ Datos de demostración (`supabase/seed.sql`).
- ⏳ Tests end-to-end (Playwright) de los flujos de campo.
- ⏳ Configuración de Cloudflare (`@opennextjs/cloudflare`, `wrangler.jsonc`).
- ⏳ Hoja de ruta del dossier: avisos por WhatsApp/push, informe semanal por email,
  exportación al formato exacto del liquidador, portal con evidencias y calendario.
