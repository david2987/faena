# Jornix · Estado de implementación

Última actualización: 2026-12-08.

Leyenda: ✅ implementado · 🟡 implementado sin verificar contra una base real · ⏳ pendiente

> **Verificación:** las migraciones `0001`–`0010` y `supabase/seed.sql` se ejecutaron de
> punta a punta sobre PostgreSQL 17 (PGlite) con los esquemas `auth` y `storage` de Supabase
> simulados, incluida la RLS con un usuario de Dirección y un supervisor con alcance de zona.
> Falta correrlas en el proyecto Supabase real (pg_cron, Realtime y Storage reales).
> La lógica de dominio en TypeScript sí está verificada (Vitest, 170 tests, incluidos los de aislamiento entre empresas, planes, cobertura y pedidos sobre PGlite) y el build de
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
| Materiales y stock | movimientos inmutables, stock no negativo, pedidos con reparto y recepción firmada, control contra 3 meses, OC, recepciones | Pedidos (aprobar con cambios y plazo, observados, despacho, remitos con firma), historial por persona y por sitio, stock, catálogo, compras | Pedir desde el QR del sitio, recibir y firmar, repartos (rol Repartidor), aprobar (supervisor), avisos | 🟡 |
| Checklists | plantillas, tareas, ejecuciones | Plantillas con carga rápida | Ejecutar con fotos (offline) | 🟡 |
| Recorridos | puntos, cierre con firma, congelado | Recorridos + informe imprimible | Recorridos | 🟡 |
| Reclamos | QR público con límite por hora, dos relojes | Bandeja, respuesta, métricas | — | 🟡 |
| Portal de cliente | RLS por `cliente_id` | — | `/portal`: reclamos y alta | 🟡 |
| Comercial | parámetros versionados, cotizaciones, prospectos | Cotizador, propuesta PDF, embudo | — | 🟡 |
| Recibos y firma | `recibos`, funciones de preparar/publicar/firmar/aprobar/reemitir, constancia inmutable, recordatorio pg_cron | Recibos y firmas por prenómina, PDF en lote, OK de RRHH, reporte de firmas | Mis recibos, firma + PIN, conforme o en disconformidad | ✅ |
| Reportes | — (lectura con RLS) | Catálogo de 21 reportes por área y permiso, período, sitio, indicadores, Excel y PDF | — | ✅ |
| Sistema | roles, permisos, auditoría, notificaciones, realtime | Usuarios y roles, auditoría, configuración | — | 🟡 |
| Avisos push y WhatsApp | `suscripciones_push`, `preferencias_aviso`, cola `avisos_envios` armada por trigger al crear cada aviso, disparo con pg_net, reintentos pg_cron | Mi cuenta (activar push, WhatsApp, aviso de prueba), Configuración → Seguridad y avisos, `/admin/canales` (chequeo contra Meta y prueba) | Más → Notificaciones; service worker muestra y abre el aviso | 🟡 |
| Doble factor | TOTP de Supabase; con factor verificado y sesión `aal1` los helpers de RLS no dan acceso | Mi cuenta, código al ingresar, exigir por empresa, quitar a un usuario | — (campo sigue con PIN) | 🟡 |
| Soporte con IA | `soporte_consultas` (registro y cupo) | Ayuda y soporte (asistente Claude con la documentación y el rol) | Más → Ayuda y soporte | 🟡 |

## Correcciones

- `0010_fix_rls_sitios.sql`: la política de `sitios` se consultaba a sí misma
  (recursión infinita en la RLS). Ahora el filtro por zona usa `sitio_en_alcance()`.
- `supabase/seed.sql`: datos de demostración.

- `0011_usuarios.sql`: alta de usuarios todo-o-nada y recuperación de usuarios huérfanos.
- `0012_fichaje_qr.sql`: fichaje con el QR único del sitio (entrada: QR + GPS + selfie; salida: QR + GPS;
  pausas: un botón). Sin señal se acepta y queda **observado**; suma horas hasta que la oficina lo
  valida o rechaza (`revisar_fichaje`, pestaña Asistencia → Para revisar). La selfie se verifica en
  Storage. Corrige además un error de la versión anterior (`text[] || 'motivo'` fallaba al agregar el
  primer motivo). Verificado en PGlite con 20 escenarios.
- `0013_codigo_sitio.sql`: código corto por sitio (ej. `SUR-004`) impreso bajo el QR y visible en el
  formulario público, la pantalla de fichaje y la ficha del sitio. Automático por zona o editable.
- `0014_seguridad.sql`: auditoría de seguridad. Cierra `notificar()` y `siguiente_numero()` (se podían
  llamar sin login hacia cualquier empresa), valida que toda referencia sea de la misma empresa
  (un admin podía vincular su usuario a un empleado o cliente ajeno), limita las notificaciones a
  "leída", restringe certificados y selfies a su autor y a la oficina, valida la foto del reclamo
  público y crea `intentos_acceso` para limitar la fuerza bruta. Verificado en PGlite con 44 ataques
  bloqueados y 12 operaciones legítimas que siguen funcionando.
- App: PIN de campo derivado con HMAC (`CAMPO_PIN_SECRETO`; los usuarios viejos se migran solos al
  entrar), límite de intentos de ingreso, archivos sólo foto/PDF de hasta 10 MB, enlaces de
  notificaciones sólo internos, cabeceras HTTP de seguridad, zod 4 y PostCSS actualizado.
- Validación de entrada: todas las Server Actions validan el `FormData` con zod usando los esquemas
  comunes de `lib/validacion.ts` (uuids, fechas, números no negativos, enums, textos con máximo).
  El destino del redirect al crear un recorrido sólo acepta rutas internas (antes venía del formulario
  sin filtrar).
- Despliegue en Cloudflare configurado: `wrangler.jsonc` (worker `faena`) y `open-next.config.ts`;
  scripts `npm run build:cf` y `npm run deploy:cf`.

- `0016_multiempresa.sql` (fase 1 para vender a varias empresas):
  - Suspensión: una empresa con `activa = false` queda sin acceso (los helpers de seguridad la
    ignoran) y no puede reactivarse ni cambiar su código sola. El login explica el motivo.
  - Código de empresa (ej. `LIMSUR`) en el login de campo: el mismo celular puede trabajar para
    dos empresas. Los usuarios de campo existentes se migran solos la primera vez que entran
    con el código.
  - Backoffice `/admin` para la administración de la plataforma: alta de empresas, suspensión y
    uso por empresa. Alta de administradores con `npm run plataforma:admin`.
  - La auditoría de cambios en `empresas` ahora queda asociada a la empresa (antes quedaba sin
    empresa y no aparecía en su Auditoría).
- Tests de aislamiento automáticos (`supabase/tests/`): todas las migraciones y el seed en PGlite,
  dos empresas con datos de demo; verifican lectura, edición y borrado cruzado en cada tabla con
  `empresa_id`, inserciones y funciones sobre otra empresa, archivos, suspensión y backoffice.
- `npm run sql:unico` funcionaba mal en Windows (finales de línea CRLF): corregido.

- `0017_planes.sql` (fase 2 para vender a varias empresas):
  - Planes (Prueba 14 días, Básico, Profesional, Empresa) con límites de empleados activos, sitios
    activos y usuarios de oficina, controlados en la base. Editables en `/admin/planes`. Las
    empresas existentes pasan a "Empresa" (sin límites ni vencimiento): no cambia nada para ellas.
  - Cobro manual: plan, vencimiento y pagos por empresa en `/admin/empresas/[id]`. Aviso a 7, 3 y
    1 día y suspensión automática pasada la gracia (pg_cron); el pago la reactiva.
  - Configuración muestra el plan, el uso y los pagos; el panel avisa cuando está por vencer.
  - Primeros pasos en el inicio del panel (alta guiada) según lo que la empresa ya cargó.
  - Logo por empresa (panel, login, remitos, propuestas, OC, recorridos y QR del sitio).
  - Subdominio por empresa (`limsur.dominio`): login con su marca y código de campo precargado.

- `0019_pedidos_reparto.sql` (circuito de pedidos):
  - El personal pide desde el QR del sitio (`/r/<token>` → «Pedir materiales para este sitio») o la app.
    La oficina recibe el aviso con quién pidió y qué; el repartidor recibe una copia.
  - La oficina modifica cantidades, agrega materiales, rechaza (avisa a quien pidió) o aprueba con
    entrega estimada (24/48/72/96 hs, 1 semana o una fecha): avisa al repartidor y a quien pidió.
  - Rol nuevo **Repartidor** (campo, alcance empresa): ve los pedidos y los despacha (`despachar_pedido`:
    baja el stock, arma el remito y queda «en camino»).
  - Recepción en el sitio (`confirmar_recepcion`): quien pidió o el personal del sitio controla lo
    recibido contra lo despachado, firma y queda la fecha. Si falta algo, explica y avisa a la oficina.
  - Control de consumo: con el pedido, si el sitio recibe en el mes más que su promedio de los 3
    meses anteriores (+ tolerancia de Configuración, 20 % por defecto), el pedido queda **observado**
    y avisa a la oficina, que registra el motivo (`revisar_observado`).
  - Historial de pedidos y gasto mensual en la ficha de cada persona y de cada sitio; reportes nuevos
    «Pedidos por persona» y «Gasto por servicio vs. 3 meses anteriores».
  - Avisos en la app de campo (campana) y enlace `/pedido/<id>` que abre el pedido en el panel o en campo.
  - Verificado en PGlite (`supabase/tests/pedidos.test.ts`, 11 escenarios).

- `0020_plazo_reparto.sql`: al aprobar, el pedido queda «En proceso» y corre un plazo máximo de reparto
  (7 días, configurable). El repartidor elige cuándo lo lleva (24/48/72/96 hs, 1 semana o fecha) dentro
  del plazo y avisa a quien pidió. `revisar_repartos()` (pg_cron cada hora): un día antes avisa al
  repartidor y a la oficina; vencido, el pedido queda «urgente de reparto» (prioridad urgente, pestaña
  Urgentes en el panel, marca roja en la app del repartidor) y vuelve a avisar.

- `0021_avisos_push_whatsapp.sql`: cada aviso de `notificar()` también sale por push y/o WhatsApp según las
  preferencias del usuario y si la empresa habilitó WhatsApp. La cola se despacha en `/api/avisos/despachar`
  (Web Push con VAPID y cifrado aes128gcm propios, verificados con el vector de la RFC 8291; WhatsApp Cloud API
  con plantilla). El webhook `/api/whatsapp/webhook` registra entregado/leído/falló.
- `0022_doble_factor.sql`: `mfa_ok()` en todos los helpers de seguridad (también `es_plataforma_admin()`).
- `0023_soporte_ia.sql`: registro de consultas al asistente y cupo (20/hora por usuario, 300/día por empresa).
  Verificado en PGlite (`supabase/tests/avisos.test.ts`).

## Pendiente

- ⏳ Ejecutar `0015_recibos.sql`, `0016_multiempresa.sql`, `0017_planes.sql`, `0018_cobertura_turno_terminado.sql`
  `0019_pedidos_reparto.sql`, `0020_plazo_reparto.sql`, `0021_avisos_push_whatsapp.sql`, `0022_doble_factor.sql` y
  `0023_soporte_ia.sql` en producción **antes** de desplegar esta versión de la app.
- ⏳ Avisos: claves VAPID, `AVISOS_SECRETO` + `sistema_parametros`, extensión `pg_net` (README → Puesta en marcha, paso 10).
- ⏳ WhatsApp: cuenta de WhatsApp Business, número verificado, token, plantilla `aviso_jornix` aprobada y webhook.
  Revisar en `/admin/canales` hasta que todo quede en verde y mandar una prueba real.
- ⏳ Asistente de IA: cargar `ANTHROPIC_API_KEY` en el servidor.
- ⏳ Definir los precios de los planes en `/admin/planes` (vienen vacíos, salvo Prueba).
- ⏳ Subdominios: DNS comodín y ruta `*.dominio/*` del Worker en Cloudflare + `NEXT_PUBLIC_DOMINIO_BASE`.
- ⏳ Crear el primer administrador de la plataforma (`npm run plataforma:admin`) y avisar a cada
  empresa su código de campo (se ve en Configuración y en la ficha de cada empleado).
- ⏳ Aplicar las migraciones en el proyecto Supabase real.
- ⏳ Correr los tests de `supabase/tests/` también contra el Supabase real (pg_cron, Storage, Realtime).
- ⏳ Cobro automático con un proveedor (Mercado Pago / Stripe) sobre `plataforma_registrar_pago`.
- ⏳ Registro público de empresas (autoalta con prueba gratis y verificación de email).
- ⏳ Multi-empresa fase 3: tareas programadas que salteen empresas suspendidas, exportación y
  baja de datos por empresa, términos y condiciones.
- ⏳ Ingreso de soporte a una empresa (impersonación con auditoría) desde `/admin`.
- ⏳ Configurar `CAMPO_PIN_SECRETO` en Cloudflare antes de desplegar.
- ⏳ Tests end-to-end (Playwright) de los flujos de campo.
- ⏳ Hoja de ruta del dossier: avisos por WhatsApp/push, informe semanal por email,
  exportación al formato exacto del liquidador, portal con evidencias y calendario.
