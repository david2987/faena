---
name: jornix
description: Conocimiento completo del producto Jornix (ex "Faena"), sistema de gestión operativa multi-empresa para PyMEs de servicios — fichaje con geocerca y selfie, turnos, faltas y cubrefaltas, horas y prenómina, pedidos/stock/compras, checklists, recorridos, reclamos por QR, cotizador, CRM, roles y 39 permisos, recibos con firma. Usar SIEMPRE que se trabaje en este repositorio (Next.js 15 + Supabase) o se pregunte por reglas de negocio, modelo de datos, permisos, cálculos de horas/prenómina/cotizador o cómo agregar un módulo o sección.
---

# Jornix — conocimiento del proyecto

Jornix es un sistema de gestión operativa para PyMEs con personal en sitios de clientes
(limpieza, seguridad, mantenimiento, construcción, servicios técnicos, logística, facilities).
Fuente original: `Faena-Funcionalidades.pdf` (dossier de producto). Documentación extensa
para humanos: `README.md`. Estado de implementación por módulo: `docs/ESTADO.md`.

**Principio rector:** *"Una entrada que no se marcó en el sitio no es una asistencia: es un
mensaje."* El dato se carga una sola vez y todo (mapa, cobertura, checklist, stock,
prenómina) se deriva de él. Toda acción se verifica en el servidor contra empresa, permiso
y zona. Nunca confiar en el cliente.

## 1. Superficies (4) y rutas

| Superficie | Ruta | Login | Roles |
|---|---|---|---|
| App de campo (PWA, offline) | `/campo` | código de empresa + celular + PIN 6 dígitos (`{celular}.{codigo}@campo.jornix.app`) | supervisor, encargado, operario |
| Panel de oficina | `/panel` | email + contraseña | direccion, operaciones, administracion, deposito, comercial |
| Portal de cliente | `/portal` | email | cliente (sólo sus reclamos) |
| Reclamos públicos por QR | `/r/[token]` | ninguno | público; rate limit por sitio |
| Backoffice de la plataforma | `/admin` | email + contraseña | `plataforma_admins` (no pertenecen a ninguna empresa) |

## 2. Panel: 22 secciones en 6 áreas

Definidas en `lib/navegacion.ts` (fuente única; cada sección declara el permiso requerido):

- **Operación:** dirección, mapa, asistencia, turnos, ausencias (y cobertura), horas
- **Administración:** prenomina, personal
- **Materiales:** pedidos, stock, catalogo, compras
- **Calidad:** checklists, recorridos, reclamos
- **Comercial:** clientes (y sitios), cotizador, prospectos
- **Empresa:** reportes, usuarios (y roles), auditoria, configuracion

Regla de UI: **lo que el rol no puede hacer, no se le muestra** (filtrar menú y botones con
`puede(perfil, 'permiso')`), pero la seguridad real está en RLS/funciones SQL.

## 3. Roles (9) y permisos (39 en 13 módulos)

Catálogo único en `lib/domain/permisos.ts` (espejado en `supabase/migrations/0009_permisos.sql`). Si se agrega
un permiso, actualizar ambos y el test `permisos.test.ts` (que verifica 39/13 — ajustarlo
conscientemente).

| Módulo | Permisos |
|---|---|
| panel | panel.ver, mapa.ver |
| asistencia | fichaje.marcar, asistencia.ver, asistencia.corregir |
| turnos | turnos.ver, turnos.gestionar |
| ausencias | ausencias.ver, cobertura.asignar, licencias.solicitar, licencias.aprobar |
| horas | horas.ver |
| prenomina | prenomina.ver, prenomina.generar, prenomina.validar, recibos.firmar, recibos.gestionar |
| personal | personal.ver, personal.gestionar |
| pedidos | pedidos.crear, pedidos.ver, pedidos.aprobar, pedidos.entregar |
| stock | stock.ver, stock.mover, catalogo.gestionar |
| compras | compras.gestionar |
| calidad | checklists.ejecutar, checklists.gestionar, recorridos.gestionar, reclamos.ver, reclamos.gestionar |
| comercial | clientes.gestionar, cotizador.usar, prospectos.gestionar |
| administracion | reportes.ver, usuarios.gestionar, auditoria.ver, configuracion.gestionar |

Roles: `direccion` (todo), `operaciones`, `administracion` (RRHH), `deposito`, `comercial`
(superficie panel); `supervisor` (campo, alcance zona), `encargado`, `operario` (campo,
alcance propio); `cliente` (portal). Cada rol tiene `superficie` (panel|campo|portal) y
`alcance` (empresa|zona|propio). Roles nuevos se crean por empresa sin tocar código.

## 4. Reglas de negocio críticas

### Fichaje (`registrar_fichaje()` en SQL; pre-chequeo en `lib/domain/geo.ts`)
- Tipos: `entrada`, `salida`, `pausa_inicio`, `pausa_fin`.
- Hora = `now()` del servidor. Offline: se acepta `hora_dispositivo` sólo si está dentro de
  `ventana_sin_senal_h` (def. 72 h) → marcado `sin_senal` y `observado`; fuera → `rechazado`.
- Turno del momento: desde 2 h antes del inicio hasta 4 h después del fin.
- Sitios habilitados por persona (`empleado_sitios`); si no tiene, el más cercano de la empresa.
- Geocerca: círculo (Haversine, radio 20 m – 5 km) o polígono (ray casting).
- Resultado: **válido** (dentro, selfie, secuencia ok → turno `en_curso`/`completado`),
  **observado** (GPS > precisión máx., entrada sobre entrada, salida sin entrada, fuera de
  geocerca con `permitir_fuera_geocerca`, sin señal), **rechazado** (fuera del sitio con
  distancia en metros, sin selfie si se exige, sin legajo, sin permiso, offline vencido).
- Selfie en vivo (cámara frontal, nunca galería), comprimida a 640 px, en bucket privado.
- **Inmutable:** trigger bloquea UPDATE/DELETE. Corrección = nuevo registro con
  `corrige_id`, `motivo_correccion` obligatorio y autor.

### Horas (`lib/domain/horas.ts`) — todo en la zona horaria del SITIO
- Trabajadas = Σ(entrada→salida) − pausas fichadas; si no hubo pausa fichada, − pausa planificada.
- Extra = trabajado − duración del turno (o `jornada_normal_min` si no hay turno), mínimo 0.
- Nocturnas = minutos dentro de la franja (def. 21:00–06:00), cruzando medianoche.
- Feriado = minutos trabajados en fechas de `feriados`.
- Retardo = entrada − inicio turno, sólo si > `tolerancia_min` (def. 5); si supera, cuenta completo.
- Salida anticipada = fin turno − salida (si > 0). Entrada sin salida → `incompleta`.

### Prenómina (`lib/domain/prenomina.ts`)
- Períodos semanal/quincenal/mensual/libre. Modalidades `hora`, `jornal`, `mensual`.
- Básico + extras (recargo % por persona, def. 50) + adicional nocturno + feriado (def. 100).
- Mensual: descuenta retardos (valor minuto = sueldo / (días hábiles × jornada)) y faltas
  injustificadas; licencia paga aprobada NO descuenta.
- Bonos y descuentos manuales. No incluye retenciones/aportes (es estimado).
- `borrador` → `validada` (permiso `prenomina.validar`): trigger congela para siempre.

### Recibos (0015, `lib/domain/recibos.ts`, `lib/recibos.ts`)
- Prenómina validada → `preparar_recibos` (borrador, `contenido` = foto jsonb del ítem) →
  `adjuntar_pdf_recibo` (PDF legal + SHA-256) → `publicar_recibos` (aviso) → el empleado firma
  en `/campo/recibos/[id]` → `aprobar_recibo` (respuesta obligatoria si es disconforme) o
  `reemitir_recibo` (anula y crea versión+1 en borrador).
- `firmar_recibo(p_perfil, …)` SÓLO service role: la action verifica el PIN (`pinCorrecto`,
  cliente sin cookies), limita intentos (`firma:<perfil>`) y graba IP/dispositivo.
  `hash` = SHA-256(contenido + pdf_hash). Trigger: firmada no cambia; nunca se borra.
- PDFs del empleado se sirven con `urlsDeRecibos` (firma URLs con admin sólo de recibos que
  el usuario ya leyó por RLS). Recordatorio diario `recordar_recibos()` (pg_cron).

### Faltas y cobertura
- `pg_cron` cada 5 min ejecuta `detectar_faltas()`: turnos `planificado` sin entrada pasada
  `inicio + tolerancia` → falta `abierta` con `vence_en = inicio + ventana_cobertura_min`.
- Sugerir cubrefaltas: empleados `es_cubrefaltas`, que conozcan el sitio (habilitados o con
  turnos previos), sin turno superpuesto. Asignar crea turno `es_cobertura` y cierra la falta.
- Licencia aprobada → turnos del rango pasan a `cobertura` (vacantes a cubrir).

### Materiales
- Pedido: `pendiente → aprobado → parcial → entregado`, o `rechazado`/`cancelado`.
  Numeración por empresa (`siguiente_numero(empresa,'pedido')`).
- Entrega (`entregar_pedido()`): elige depósito, total/parcial, firma + nombre de quien
  recibe → movimientos `consumo` imputados al sitio → remito.
- `stock_movimientos` inmutable; `stock_existencias` mantenida por trigger; rechaza negativo
  salvo `stock_permite_negativo`. Costo unitario se actualiza con cada recepción de compra.
- Contratado vs entregado por sitio y mes (`sitio_contratado`).

### Calidad
- Checklist carga rápida: una línea por tarea, `Área: tarea *` (asterisco = foto obligatoria).
  `lib/domain/checklist.ts::parsearCargaRapida`. No se cierra con tareas/fotos pendientes.
- Recorrido: puntos cumple/no cumple + observación + foto; % cumplimiento automático;
  cierre con firma y nombre del cliente → congelado (trigger).
- Reclamos: estados `abierto`, `en_proceso`, `resuelto`, `fuera_alcance` (excluido de
  promedios). Relojes `primera_respuesta_en` y `resuelto_en`. Alta pública vía
  `crear_reclamo_publico(qr_token, ...)` con límite por sitio/hora.

### Cotizador (`lib/domain/cotizador.ts`)
- Entrada: personas, horas/día, días/semana, días fin de semana, % nocturno, materiales,
  equipos y otros por mes. Horas/mes = personas × h/día × (días/sem + finde) × 4,33.
- Parámetros versionados (`cotizador_parametros`): editar = nueva versión; la cotización
  guarda `parametros_version`. Desglose: salarios y adicionales; aguinaldo/cargas/ART;
  uniformes y transporte; materiales y equipos; supervisión y estructura; margen e IVA.

## 5. Arquitectura y convenciones de código

- **Stack:** Next.js 15 App Router, React 19, TypeScript estricto, Server Actions,
  Tailwind 4 (dark mode por clase `dark`), Supabase (Postgres + RLS + Realtime + pg_cron +
  Storage), MapLibre + OpenFreeMap, ExcelJS en el navegador, PDF por `window.print()` con
  CSS `@media print`, despliegue en Cloudflare Workers (OpenNext).
- `lib/domain/` = lógica **pura** sin imports de Next/Supabase, con `*.test.ts` (Vitest).
  Cualquier regla de cálculo nueva va acá con su test.
- `lib/supabase/server.ts` (sesión del usuario, respeta RLS) para casi todo.
  `lib/supabase/admin.ts` (service role) SOLO para: alta de usuarios, formulario QR público,
  cron. Nunca importarlo desde un componente cliente.
- `lib/auth.ts`: `getPerfil()`, `requirePermiso('x.y')` en cada page/action del panel.
- Server Actions en `app/**/actions.ts`, validar input con `zod` usando los esquemas de `lib/validacion.ts` (`leer`, `id`, `idOpc`, `texto`, `numero`, `fecha`, `rutaInterna`, `itemsConPrefijo`…), devolver
  `{ ok: true } | { ok: false, error }`, luego `revalidatePath`.
- Operaciones con varias escrituras o reglas de evidencia → función SQL `security definer`
  que re-verifica `tiene_permiso()` y `auth_empresa_id()`; la action sólo la invoca vía `rpc`.
- Migraciones: `supabase/migrations/NNNN_descripcion.sql`, nunca editar una ya aplicada;
  crear una nueva. Toda tabla nueva: `empresa_id uuid not null`, RLS habilitado, policy con
  `empresa_id = auth_empresa_id() and tiene_permiso(...)`, trigger de auditoría.
  Usar `_policies(tabla, leer[], escribir[], col_sitio)`; el filtro por zona va por
  `sitio_en_alcance()` (security definer). Una policy nunca debe consultar su propia tabla
  (recursión infinita: ver `0010_fix_rls_sitios.sql`).
- Instalación en un paso: `supabase/instalar_todo.sql`, GENERADO con `npm run sql:unico`
  (no editarlo a mano: regenerarlo tras cambiar una migración o el seed).
- Datos de demo: `supabase/seed.sql` (idempotente por legajo `D001`, fechas relativas).
  Las migraciones + seed se pueden verificar en PGlite simulando los esquemas `auth`/`storage`.
- Textos de UI en español rioplatense neutro ("fichar", "cubrefaltas", "legajo").
- Sistema visual: fuente Geist, paleta `marca-50…950` (jade), íconos `lucide-react`
  (nunca emojis ni glifos unicode como íconos). Clases en `app/globals.css` (`@utility`):
  `card`, `card-hover`, `input`, `btn-primario|secundario|fantasma|peligro`, `btn-chico`,
  `btn-icono`, `badge`, `eyebrow`, `enlace`, `tabla-wrap`, `fondo-malla`, `fondo-grilla`,
  `texto-degrade`. Componentes en `components/ui.tsx`: `Encabezado` (con `eyebrow`),
  `Stat` (con `icono`/`href`), `Badge` (tonos verde/ambar/rojo/azul/violeta/gris), `Estado`,
  `Vacio`, `Aviso`, `TituloTarjeta`, `Avatar`, `Pestanas`, `Campo`; marca en `components/Logo.tsx`.
  Cada ítem de `lib/navegacion.ts` lleva su ícono lucide.
- Fechas: guardar `timestamptz` en UTC; mostrar/calcular en `sitios.zona_horaria`
  (helpers en `lib/domain/tz.ts`).
- Archivos: bucket privado `evidencias`, ruta `{empresa_id}/{tipo}/{uuid}.jpg`, servir con
  `createSignedUrl(path, 3600)`.

## 6. Cómo agregar una sección al panel

1. Agregar entrada en `lib/navegacion.ts` (área, slug, título, permiso).
2. Si requiere permiso nuevo: `lib/domain/permisos.ts` + migración que lo inserte y lo
   asigne a roles + actualizar tabla del README.
3. Crear `app/panel/<slug>/page.tsx` (Server Component) con `await requirePermiso(...)`.
4. Mutaciones en `app/panel/<slug>/actions.ts`.
5. Tabla(s) nuevas → migración con RLS + auditoría.
6. Actualizar `docs/ESTADO.md`.

## 6b. Reportes

- Catálogo en `lib/domain/reportes.ts` (`REPORTES`: clave, área, permisos — alcanza uno —,
  `porSitio`, `sinPeriodo`). La sección del menú se habilita con `PERMISOS_REPORTES`.
- Consultas en `lib/reportes.ts` (server-only): un ejecutor por clave que devuelve
  `{ columnas, filas, kpis, nota }`. Tipos de columna: entero, decimal, dinero, pct, minutos,
  horas, fecha; `barra: true` dibuja la barra proporcional. La UI y el Excel son genéricos
  (`app/panel/reportes/`).
- Reporte nuevo: agregarlo a `REPORTES` con permisos que coincidan con los que dan LECTURA por
  RLS a sus tablas (si no, se ve vacío), agregar su ejecutor y su ícono, y ajustar el test.

## 6c. Multi-empresa (0016)

- Modelo: una sola base para todas las empresas; aislamiento por `empresa_id` + RLS.
- `empresas.activa = false` (suspendida) → `auth_empresa_id()`, `tiene_permiso()` y demás helpers
  devuelven null/false: la empresa no ve ni escribe nada. `getPerfil()` devuelve null y el login
  muestra el motivo (`estado_mi_empresa()`). La empresa NO puede cambiar `activa`, `codigo` ni la
  suspensión (trigger `proteger_empresa`); sólo `plataforma_cambiar_estado()`.
- `empresas.codigo` (3–10 letras/números, único, se genera del nombre): identifica la empresa en
  el login de campo. Email de campo: `emailDeCelular(celular, codigo)` de `lib/domain/campo.ts`.
  Los usuarios con el formato viejo (`{celular}@…`) se migran solos al entrar con el código.
  El código se recuerda en la cookie `jx_empresa` y se puede pasar en `/campo/login?empresa=X`.
- Backoffice `/admin` (`lib/plataforma.ts`, `requireAdminPlataforma()`): lista empresas con uso
  (`plataforma_empresas()`), alta de empresa (service role: crea el usuario de Auth +
  `crear_empresa(..., p_codigo)`) y suspensión. Alta de admins: `npm run plataforma:admin`.
- Tests de aislamiento: `supabase/tests/aislamiento.test.ts` corre TODAS las migraciones + seed en
  PGlite (`supabase/tests/entorno.ts` simula `auth`/`storage`) y verifica, para cada tabla con
  `empresa_id`, que otra empresa no lea/edite/borre. Tabla nueva → queda cubierta sola; correr
  `npm test` después de cada migración.

## 6d. Planes, cuenta y marca (0017)

- `planes` (global, sólo lectura para empresas; se edita en `/admin/planes` con
  `plataforma_guardar_plan`): `max_empleados` (activos, `estado <> 'baja'`), `max_sitios`
  (activos), `max_usuarios` (perfiles activos con rol de superficie panel). null = sin límite.
  `dias_prueba` no null = plan de prueba; `dias_gracia` = días tras el vencimiento antes de suspender.
- Los límites se controlan en la BASE (constraint triggers `trg_limite_plan` en empleados, sitios
  y perfiles → `controlar_limite_plan`), para cualquier rol, incluido service role. El mensaje
  ("Tu plan X permite hasta N …") llega tal cual a la action. No poner el control sólo en la UI.
- `empresas.plan`, `vence_el` (null = sin vencimiento), `suspendida_auto`: protegidos por
  `proteger_empresa`. `crear_empresa(..., p_codigo, p_plan default 'empresa')`: sin plan =
  sin límites ni vencimiento (instalación propia); desde `/admin` se elige (por defecto prueba).
- Cobro manual: `/admin/empresas/[id]` → `plataforma_registrar_pago` (tabla `pagos_empresa`,
  la empresa la lee en Configuración) extiende `vence_el` y reactiva si estaba `suspendida_auto`.
  `revisar_vencimientos()` (pg_cron 09:30) avisa a 7/3/1 días y suspende pasada la gracia.
- `mi_plan()` → uso del plan (`lib/cuenta.ts::getMiPlan`): Configuración y franja de aviso del panel.
- Primeros pasos (`lib/domain/plan.ts::pasosOnboarding`, `app/panel/PrimerosPasos.tsx`): se
  calculan con los datos cargados; se ocultan con `config.onboarding_oculto`.
- Logo: bucket PÚBLICO `logos/{empresa_id}/logo-<ts>.(png|jpg|webp)`, 1 MB; `empresas.logo_path`
  (el trigger exige que apunte a la carpeta propia). `<LogoEmpresa>` en `components/Logo.tsx`
  (panel, impresos, QR, login).
- Subdominio: `{codigo}.NEXT_PUBLIC_DOMINIO_BASE` (o el host de `NEXT_PUBLIC_APP_URL`). El
  middleware pasa el código en `x-jornix-empresa` (descarta el que mande el navegador);
  `empresaDelHost()` (`lib/subdominio.ts`) usa `empresa_publica()` (anon: nombre, código, logo).
  Sólo marca el login y precarga el código de campo; no restringe quién entra.

## 7. Comandos

```
npm run dev        # http://localhost:3000
npm test           # vitest (lib/domain + supabase/tests en PGlite)
npm run typecheck
npm run build
npm run bootstrap -- --empresa "X" --email a@b.com --password "..." [--codigo X]
npm run plataforma:admin -- --email soporte@x.com --password "..."
```

Entorno: `.env.local` con `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`, `CAMPO_PIN_SECRETO`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_DOMINIO_BASE` (opcional).

Reglas de seguridad (migración 0014):
- Funciones nuevas: quedan cerradas a `anon`; si son internas, `revoke execute ... from authenticated`.
- Tablas nuevas con `empresa_id` y claves foráneas: volver a correr el bloque `do $$` de 0014 (o crear
  `trg_fk_misma_empresa`) para validar que las referencias sean de la misma empresa.
- PIN de campo: siempre `claveCampo(celular, pin)` de `lib/acceso.ts`, nunca el PIN crudo.
- Subidas: `subirArchivo` (sólo foto/PDF, 10 MB); enlaces y redirecciones con `esRutaInterna`.
No hay Docker en la máquina de desarrollo original: la base es Supabase en la nube.
