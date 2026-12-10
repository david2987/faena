# Jornix

**Sistema de gestión operativa para PyMEs de servicios.**
*Cada entrada verificada en el sitio. Cada material, rendido.*

Jornix es una app en el campo, un panel en la oficina y una sola base de datos:
fichaje con geolocalización y selfie, horas trabajadas, turnos y cobertura de faltas,
pedidos de materiales, stock y compras, checklists, recorridos de supervisión,
reclamos por QR, cotizador paramétrico, CRM de prospectos y prenómina.

> Proyecto originalmente documentado como "Faena" (dossier de producto 2026,
> `Faena-Funcionalidades.pdf`). El nombre comercial definitivo es **Jornix**.

| 22 | 4 | 39 | 9 | 1 |
|---|---|---|---|---|
| secciones en el panel de oficina | superficies: campo, oficina, portal y QR | permisos asignables por rol | roles de fábrica | base de datos: el dato se carga una sola vez |

---

## Índice

1. [El problema que resuelve](#1-el-problema-que-resuelve)
2. [Para quién es](#2-para-quién-es)
3. [Cómo está organizado: cuatro superficies, una base](#3-cómo-está-organizado)
4. [App de campo (PWA)](#4-app-de-campo-pwa)
5. [Validación de un fichaje](#5-validación-de-un-fichaje)
6. [Panel de oficina: operación](#6-panel-de-oficina-operación)
7. [Horas trabajadas y prenómina](#7-horas-trabajadas-y-prenómina)
8. [Materiales: pedidos, stock y compras](#8-materiales-pedidos-stock-y-compras)
9. [Calidad: checklists, recorridos y reclamos](#9-calidad-checklists-recorridos-y-reclamos)
10. [Comercial: cotizador, prospectos, clientes y sitios](#10-comercial)
11. [Personal, roles, permisos y administración](#11-personal-roles-permisos-y-administración)
12. [Seguridad](#12-seguridad)
13. [Arquitectura y stack tecnológico](#13-arquitectura-y-stack-tecnológico)
14. [Modelo de datos](#14-modelo-de-datos)
15. [Estructura del repositorio](#15-estructura-del-repositorio)
16. [Puesta en marcha](#16-puesta-en-marcha)
17. [Tests](#17-tests)
18. [Despliegue](#18-despliegue)
19. [Antes y después](#19-antes-y-después)
20. [Hoja de ruta](#20-hoja-de-ruta)
21. [Glosario](#21-glosario)

---

## 1. El problema que resuelve

**Personal repartido en muchos sitios y el control llegando por mensaje.**

En las empresas de servicios el trabajo pasa en el sitio del cliente, lejos de la oficina.
Saber quién llegó, a qué hora, qué materiales se usaron y si se cumplió el plan de tareas
depende de lo que cada persona avise. Jornix reemplaza ese aviso por un **registro
verificado** que alimenta todo lo demás.

| Lo que reemplaza | Con Jornix |
|---|---|
| El grupo de WhatsApp haciendo de reloj fichador. | Fichaje con selfie en vivo, sólo dentro de la geocerca. |
| La planilla impresa donde se anota quién vino. | Planificación de turnos con vacantes visibles de antemano. |
| La búsqueda de un reemplazo a fuerza de llamadas. | Faltas detectadas solas y cubrefaltas asignada desde el panel. |
| El pedido de materiales por mensaje y el stock contado a ojo. | Pedido desde el celular → aprobación → entrega firmada → stock. |
| La hoja de supervisión en papel, sin fotos ni historial. | Recorrido punto por punto con foto y firma del cliente. |
| La cotización armada desde cero en cada visita. | Cotizador paramétrico con propuesta en PDF. |
| La quincena cargada a mano dos veces en Excel. | Prenómina calculada desde los fichajes, validada y congelada. |

> *"Una entrada que no se marcó en el sitio no es una asistencia: es un mensaje."*
> — el criterio con el que está construido todo el sistema.

- **0 recapturas**: la prenómina sale de las asistencias marcadas.
- **9 roles** listos de fábrica, de Dirección a Operario y Cliente.
- **100 %** de las acciones verificadas en el servidor contra permiso y alcance.

## 2. Para quién es

PyMEs, startups y emprendedores con personal en la calle o en sitios de clientes:
**limpieza, seguridad, mantenimiento, construcción, servicios técnicos, logística y facilities.**

Multi-empresa (multi-tenant): cada empresa tiene sus datos aislados, pensado para ofrecerse
a muchas PyMEs desde una misma instalación.

## 3. Cómo está organizado

Operación, administración y comercial trabajan sobre el mismo sistema. No hay un archivo de
un área contra el de otra: si dos personas ven números distintos, el problema es el dato,
no la planilla.

| Superficie | Ruta | Usuarios | Acceso |
|---|---|---|---|
| **Campo** — App de campo (PWA) | `/campo` | Operarios, encargados, supervisores | Celular + PIN de 6 dígitos. Se instala desde un enlace, sin tiendas. Funciona sin señal. |
| **Oficina** — Panel de gestión | `/panel` | Dirección, operaciones, RRHH, depósito, comercial | Email + contraseña. Cada rol ve sólo lo suyo; lo que no puede hacer no se le muestra. 22 secciones en 6 áreas, tiempo real. |
| **Cliente** — Portal | `/portal` | Clientes | Email. Ve el estado de sus reclamos. Aislado por la base de datos: nunca ve información de otro cliente. |
| **Público** — Reclamos por QR | `/r/{token}` | Cualquiera en el sitio | Sin app ni contraseña. Un QR pegado en cada sitio abre el formulario. |

**Una sola base de datos:** Personal · Sitios · Turnos · Fichajes · Materiales · Stock ·
Recorridos · Reclamos · Prenómina · Auditoría.

- **El dato se carga una vez.** Lo que se registra en la operación alimenta el mapa, la
  cobertura, el checklist, el stock y la prenómina.
- **Multi-empresa.** Cada empresa con sus datos aislados por RLS (`empresa_id`).
- **Crece por módulos.** Lo que se agrega hereda usuarios, permisos, auditoría y reportes.

## 4. App de campo (PWA)

Pensada para quien no usa sistemas, no para la oficina. Navegación inferior:
**Inicio · Tareas · Pedidos · Horas · Más**.

1. **Fichaje con geolocalización** — entrada, salida, inicio y fin de pausa.
   - Sólo dentro de la geocerca del sitio (radio o polígono). Muestra la distancia y la
     precisión del GPS antes de confirmar.
   - Selfie en vivo con la cámara frontal (no se puede elegir una foto de la galería),
     comprimida a 640 px.
   - La hora la pone el servidor, no el teléfono.
   - Sin señal: queda guardado en el celular (IndexedDB) con la hora real y se envía solo
     al volver la conexión.
2. **Tareas** — checklist del sitio tarea por tarea, con foto obligatoria donde corresponde
   y barra de avance. También sin señal.
3. **Pedir materiales** — catálogo con buscador, carrito con cantidades, prioridad y
   seguimiento del estado del pedido.
4. **Mis horas** — horas del período, extras, retardos y jornadas sin salida, día por día.
5. **Licencias y novedades** — pedido de licencia con foto del certificado; novedades del
   sitio (bitácora) con foto.

| Rol de campo | Qué ve |
|---|---|
| Operario | Su turno, su fichaje, sus tareas y sus pedidos. |
| Encargado | Lo mismo más el checklist de su equipo. |
| Supervisor | Cobertura de su zona en el día, recorridos, asignación de cubrefaltas y aprobación de pedidos. |

## 5. Validación de un fichaje

**La geocerca se verifica en el servidor, no sólo en el celular.** Un teléfono se puede
manipular; la base de datos no. Cada fichaje pasa por la función `registrar_fichaje()`
(PostgreSQL, `security definer`) que decide si es **válido, observado o rechazado**.

| Paso | Qué ocurre |
|---|---|
| 1. Foto del momento | Cámara en vivo, comprimida a 640 px. Se guarda en almacenamiento privado de la empresa. |
| 2. Ubicación | Latitud, longitud y precisión del GPS. Pre-chequeo de distancia en pantalla. |
| 3. Turno y sitio | El servidor busca el turno del momento (desde 2 h antes del inicio hasta 4 h después del fin) y su sitio. |
| 4. Validación | Distancia exacta (Haversine) o punto-en-polígono, selfie, precisión y secuencia lógica. |

| Resultado | Cuándo |
|---|---|
| **VÁLIDO** | Dentro de la geocerca, con selfie y en orden. Actualiza el turno a `en_curso` o `completado`. |
| **OBSERVADO** | Se registra pero queda marcado: GPS impreciso, entrada sobre entrada, salida sin entrada, fuera de geocerca si la empresa lo permite, fichaje sin señal. |
| **RECHAZADO** | Fuera del sitio (indica a cuántos metros), sin selfie, sin legajo o sin permiso. Fichaje sin señal fuera de la ventana permitida. |

### Reglas que protegen la evidencia

| Regla | Cómo funciona |
|---|---|
| Fichajes inmutables | Un trigger bloquea cualquier `UPDATE`/`DELETE`. Una corrección es un registro nuevo (`corrige_id`), con la hora correcta, el motivo y el autor; el original queda en el historial. |
| Hora del sitio | Retardos, horas nocturnas y jornadas se calculan en la zona horaria de cada sitio, aunque la oficina esté en otra. |
| Ventana sin señal | Los fichajes sin conexión se aceptan con la hora del dispositivo sólo dentro de la ventana configurada (por defecto 72 h) y quedan marcados "sin señal". |
| Sitios habilitados | Cada persona puede tener sitios asignados; si no tiene, ficha en el sitio más cercano de la empresa. |
| Configurable | Exigir o no geocerca y selfie, precisión GPS máxima y radio de cada sitio (20 m a 5 km). |

## 6. Panel de oficina: operación

*Abrir el panel a media mañana y saber quién llegó, sin preguntar.*

### Las 22 secciones en 6 áreas

| Área | Secciones |
|---|---|
| **Operación** | 1. Dirección · 2. Mapa en vivo · 3. Asistencia · 4. Turnos · 5. Ausencias y cobertura · 6. Horas |
| **Administración** | 7. Prenómina · 8. Personal |
| **Materiales** | 9. Pedidos · 10. Stock · 11. Catálogo · 12. Compras |
| **Calidad** | 13. Checklists · 14. Recorridos · 15. Reclamos |
| **Comercial** | 16. Clientes y sitios · 17. Cotizador · 18. Prospectos |
| **Empresa** | 19. Reportes · 20. Usuarios y roles · 21. Auditoría · 22. Configuración |

- **Panel de dirección** — servicios del día, presentes, retardos en minutos y ausentes.
  Faltas sin cubrir con la ventana de respuesta corriendo. Asistencia de 14 días y los más
  puntuales del mes. Pedidos por aprobar, stock bajo mínimo y reclamos. En tiempo real
  (Supabase Realtime).
- **Mapa en vivo** — sitios con su geocerca y cada persona en colores: en curso, con
  retardo, fuera de geocerca o cubrefaltas (MapLibre + OpenFreeMap).
- **Asistencia** — resumen por persona y registro de cada fichaje con selfie, mapa y
  validación. Corrección con motivo obligatorio. Exportación a Excel.
- **Turnos** — grilla semanal por sitio; turnos de 4 a 12 h y nocturnos. Vacantes visibles
  antes de que llegue el día. Patrones semanales, duplicar semana y carga masiva.
- **Ausencias y cobertura** — cada 5 minutos (`pg_cron`) se detectan turnos sin entrada
  pasada la tolerancia y se abre la falta. Sugiere cubrefaltas que conozcan el sitio y la
  asigna en un clic. Licencias con aprobación; al aprobar, los turnos afectados pasan a
  cobertura.

## 7. Horas trabajadas y prenómina

*Los minutos que antes no aparecían, ahora están en la planilla.* Cinco minutos tarde a la
entrada y cinco antes a la salida, repartidos en toda la plantilla, son el margen del
contrato. Jornix los calcula desde los fichajes reales contra el turno planificado
(`lib/domain/horas.ts`).

| Concepto | Cómo se calcula |
|---|---|
| Horas trabajadas | Suma de los tramos entrada → salida, descontando pausas fichadas. Si no se fichó la pausa, se descuenta la pausa planificada del turno. |
| Normales y extra | Extra = lo trabajado por encima de la duración del turno (o de la jornada normal configurada si no hay turno). |
| Nocturnas | Minutos dentro de la franja nocturna configurable (por defecto 21:00 a 06:00), incluso si la jornada cruza la medianoche. |
| Feriado | Horas trabajadas en los feriados cargados por la empresa. |
| Retardo | Minutos de llegada tarde contra el inicio del turno, sólo si superan la tolerancia (por defecto 5 min). |
| Salida anticipada | Minutos entre la salida fichada y el fin del turno. |
| Jornada incompleta | Entrada sin salida: se señala para revisar. |

### Prenómina (`lib/domain/prenomina.ts`)

- Período semanal, quincenal o mensual (o rango libre).
- Tres modalidades de remuneración: **por hora, por jornal o mensual**.
- Importes de básico, extras (con recargo por persona), adicional nocturno y feriado.
- Mensuales: descuento de retardos y de faltas injustificadas (una falta cubierta por
  licencia paga aprobada no se descuenta).
- Bonos y descuentos manuales por persona.
- Exportación a Excel con legajo, CUIL y desglose completo.
- **Validada = congelada.** Sólo un rol con el permiso `prenomina.validar` puede validar.
  Desde ese momento un trigger rechaza cualquier cambio en el período, para siempre.
  Flujo: `borrador` (recalcular y ajustar) → `validada` (congelada y auditada).
- Los importes son **estimados de prenómina** para el liquidador de sueldos; no incluyen
  retenciones ni aportes.

### Recibos con firma del empleado (migración 0015)

*El empleado firma desde el celular; RRHH da el OK.*

1. **Preparar** (prenómina validada): un recibo por persona con la foto inmutable de la
   liquidación (`recibos.contenido`).
2. **Adjuntar el PDF** del recibo legal que emite el liquidador de sueldos: de a uno, o en
   lote asociando cada archivo por el legajo con que empieza su nombre (`D001.pdf`). Se
   verifica que sea un PDF real y se guarda su huella SHA-256.
3. **Publicar**: cada persona recibe el aviso y lo ve en la app (*Inicio* y *Más → Mis recibos*).
4. **Firmar**: conforme o **en disconformidad** (con motivo), con firma en pantalla y el
   **PIN** de nuevo. La constancia guarda fecha y hora del servidor, IP, dispositivo, la firma
   y una huella SHA-256 del detalle + PDF. La firma la graba el servidor (`firmar_recibo`
   sólo la ejecuta el service role): la IP y el dispositivo no vienen del cliente.
5. **Aprobar** (RRHH): da el OK; si hubo disconformidad, la respuesta es obligatoria. O
   **reemitir**: el recibo queda anulado con su firma y se crea una versión nueva.
6. Recordatorio automático (pg_cron, diario) a quien no firma en 3 días.

Estados: `borrador` → `publicado` → `firmado` / `observado` → `aprobado` (o `anulado`).
Nada se escribe directo en la tabla: todo pasa por funciones; una vez firmada, la constancia
no se modifica ni se borra (trigger). Permisos: `recibos.firmar` (supervisor, encargado,
operario) y `recibos.gestionar` (RRHH, dirección).

> La firma en Jornix es una **constancia de conformidad**. Si se quiere que reemplace la firma
> del recibo en papel, validarlo antes con el estudio contable o laboral: el recibo digital
> tiene requisitos propios de firma.

## 8. Materiales: pedidos, stock y compras

*El campo pide, la oficina aprueba, el depósito entrega con firma.*

```
CAMPO: Pedido          OFICINA: Aprobación        DEPÓSITO: Entrega              AUTOMÁTICO
materiales, cant.,  →  ajusta cantidades o     →  elige depósito, total o    →  descuenta stock, imputa
prioridad y fecha.     rechaza con motivo.        parcial; firma en pantalla    consumo al sitio y queda
Funciona sin señal.    Ve el stock disponible.    de quien recibe.              el remito.
```

- **Estados del pedido:** `pendiente` · `aprobado` · `parcial` · `entregado` · `rechazado` ·
  `cancelado`. Numeración automática por empresa. Aviso en tiempo real en el panel.
- **Stock y depósitos:** depósito central, pañoles y depósitos en obra o en el cliente.
  Movimientos de ingreso, egreso, consumo, transferencia y ajuste. Movimientos inmutables;
  no permite quedar en negativo (configurable). Existencias por depósito, valor del
  inventario y alertas de stock mínimo.
- **Catálogo:** materiales, EPP y herramientas con código, categoría y unidad. Costo unitario
  (se actualiza con cada compra recibida) y stock mínimo. Exportación a Excel.
- **Compras:** proveedores y órdenes de compra numeradas. Recepción total o parcial que
  ingresa al depósito y registra la factura. Orden imprimible en PDF.
- **Contratado vs. entregado:** por sitio se carga lo pactado con el cliente por mes; el
  sistema muestra cuánto salió realmente y el porcentaje (p. ej. *Lavandina 5 L · 14 de 20*,
  *Papel higiénico · 52 de 48*).

## 9. Calidad: checklists, recorridos y reclamos

*La hoja de supervisión de siempre, ahora con fotos, firma e historial.*

1. **Checklists y plan de tareas**
   - Plantillas por sitio o generales, agrupadas por área.
   - Carga rápida: una línea por tarea; `Área: tarea *` (el asterisco exige foto).
   - Se completan desde la app de campo, con foto donde corresponde, incluso sin señal.
   - No se puede cerrar con tareas o fotos pendientes.
   - Historial de ejecuciones por sitio y persona, vinculado al turno.
   - Activar o desactivar plantillas sin perder el historial.
2. **Recorridos de supervisión**
   - Se crean desde una plantilla o punto por punto.
   - Cada punto: cumple / no cumple, observación y foto. Cálculo automático del % de cumplimiento.
   - Cierre con firma del cliente en pantalla y su nombre. Informe imprimible en PDF con
     membrete de la empresa. Una vez cerrado, no se modifica.
3. **Reclamos por QR**
   - Un QR imprimible por sitio abre el formulario: qué pasó, dónde, urgencia y foto.
     Sin app ni contraseña; en menos de un minuto.
   - Aviso inmediato a los responsables en el sistema. Límite anti-abuso por sitio.
   - Dos relojes: **primera respuesta** y **solución**, con promedios.
   - Estados: `abierto`, `en_proceso`, `resuelto`, `fuera_alcance` (no cuenta en los promedios).
   - Responsable asignado y respuesta visible en el portal del cliente. Exportación a Excel.

## 10. Comercial

*Cotizar en la visita, no días después.*

### Cotizador paramétrico (`lib/domain/cotizador.ts`)

Salario, cargas, turno, transporte, uniformes y materiales en una sola cuenta. El precio se
ve mientras se cargan los datos y la propuesta sale en PDF.

- **Datos del servicio:** personas · horas por día · días por semana · días de fin de
  semana · % horas nocturnas · materiales, equipos y otros por mes.
- **Parámetros de costo (versionados):** salario por hora · cargas sociales · aguinaldo y
  vacaciones · ART y seguros · adicional nocturno y de fin de semana · uniforme por persona ·
  transporte por día · supervisión · gastos de estructura · margen · IVA.
  Cambiar los parámetros crea una versión nueva: las propuestas ya emitidas conservan la suya.
- **Desglose:** salarios y adicionales · aguinaldo, cargas y ART · uniformes y transporte ·
  materiales y equipos · supervisión y estructura · margen e IVA.
- Ejemplo del dossier: 3 personas · 8 h · lun a vie → 520 h/mes, precio mensual con IVA
  ≈ $ 5.911.200 (≈ $ 9.402/h + IVA). Parámetros por defecto, ilustrativos.

### Propuesta en PDF
Membrete, destinatario, descripción del servicio, desglose y validez.
Estados: `borrador`, `enviada`, `aceptada`, `rechazada`.

### Prospectos (CRM)
Tablero por etapa: `nuevo`, `contactado`, `visita`, `propuesta`, `negociacion`, `ganado`,
`perdido`. Próxima acción con fecha y valor. El prospecto ganado se convierte en cliente.

### Clientes y sitios
Cada cliente con sus sitios. Geocerca sobre el mapa con buscador de dirección, radio
ajustable (20 m – 5 km) o polígono, zona horaria por sitio y QR de reclamos.

## 11. Personal, roles, permisos y administración

*Cada perfil ve lo suyo, con permisos que se asignan sin tocar código.*

### Roles por defecto (9)

| Rol | Dónde | Qué puede hacer |
|---|---|---|
| Dirección | Panel | Todo. |
| Operaciones | Panel | Panel, mapa, turnos, asistencia y correcciones, ausencias y cobertura, aprobación de pedidos, checklists, recorridos, reclamos, reportes. |
| Administración / RRHH | Panel | Personal, asistencia, horas, prenómina (generar y validar), recibos (publicar y aprobar firmas), compras, reportes. |
| Depósito / Pañol | Panel | Catálogo, stock, aprobación y entrega de pedidos, compras. |
| Comercial | Panel | Clientes y sitios, cotizador, prospectos, reportes. |
| Supervisor | Campo | Fichar, ver su zona, asignar cubrefaltas, aprobar pedidos, recorridos, checklists, firmar sus recibos. |
| Encargado | Campo | Fichar, checklists (de su equipo), pedir materiales, pedir licencias, firmar sus recibos. |
| Operario | Campo | Fichar, checklists, pedir materiales, pedir licencias, firmar sus recibos. |
| Cliente | Portal | Sus reclamos y su estado. |

### Los 39 permisos en 13 módulos

| Módulo | Permisos |
|---|---|
| panel | `panel.ver`, `mapa.ver` |
| asistencia | `fichaje.marcar`, `asistencia.ver`, `asistencia.corregir` |
| turnos | `turnos.ver`, `turnos.gestionar` |
| ausencias | `ausencias.ver`, `cobertura.asignar`, `licencias.solicitar`, `licencias.aprobar` |
| horas | `horas.ver` |
| prenomina | `prenomina.ver`, `prenomina.generar`, `prenomina.validar`, `recibos.firmar`, `recibos.gestionar` |
| personal | `personal.ver`, `personal.gestionar` |
| pedidos | `pedidos.crear`, `pedidos.ver`, `pedidos.aprobar`, `pedidos.entregar` |
| stock | `stock.ver`, `stock.mover`, `catalogo.gestionar` |
| compras | `compras.gestionar` |
| calidad | `checklists.ejecutar`, `checklists.gestionar`, `recorridos.gestionar`, `reclamos.ver`, `reclamos.gestionar` |
| comercial | `clientes.gestionar`, `cotizador.usar`, `prospectos.gestionar` |
| administracion | `reportes.ver`, `usuarios.gestionar`, `auditoria.ver`, `configuracion.gestionar` |

El catálogo vive en `lib/domain/permisos.ts` y en la tabla `permisos` (seed). Se pueden
crear roles nuevos para campo, oficina o portal. **Alcance por zona:** un rol con alcance
`zona` (p. ej. Supervisor) ve sólo los sitios y personas de sus zonas.

### Personal
- Legajo con DNI, CUIL, puesto, ingreso, zona y estado.
- Remuneración por hora, jornal o mensual; recargos propios (extra, nocturno, feriado).
- Sitios habilitados y marca de cubrefaltas.
- Documentación con vencimientos (ART, aptos, cursos, carnets) y avisos a 30, 7 y 0 días.
- Acceso a la app con celular y PIN de 6 dígitos.
- Ficha con horas, extras, retardos y faltas de los últimos 30 días.

### Reportes
Catálogo de 20 consultas en `/panel/reportes`, agrupadas por área. Cada rol ve sólo las de su
sector: cada reporte declara los permisos que lo habilitan (`lib/domain/reportes.ts`) y,
además, RLS filtra los datos por empresa y zona. Todos tienen período (atajos: hoy, 7 y 30
días, este mes, mes anterior), filtro por sitio cuando aplica, indicadores, tabla con barras,
Excel (números crudos, minutos en horas decimales) e impresión a PDF.

| Área | Reportes | Permiso |
|---|---|---|
| Dirección | Resumen por sitio | `reportes.ver` |
| Operación | Asistencia día por día · Fichajes con problemas | `asistencia.ver` |
| Operación | Faltas y cobertura por sitio | `ausencias.ver` |
| Personal | Horas por persona | `horas.ver` o `prenomina.ver` |
| Personal | Llegadas tarde y salidas anticipadas | `horas.ver` |
| Personal | Ausentismo por persona · Licencias por tipo | `ausencias.ver` (licencias: también `personal.ver`) |
| Personal | Firmas de recibos | `recibos.gestionar` |
| Materiales | Materiales más pedidos · Pedidos por sitio | `pedidos.ver` |
| Materiales | Consumo de materiales · Gasto por sitio · Stock bajo mínimo | `stock.ver` |
| Materiales | Compras por proveedor | `compras.gestionar` |
| Calidad | Reclamos por sitio | `reclamos.ver` o `reclamos.gestionar` |
| Calidad | Cumplimiento de recorridos | `recorridos.gestionar` o `reportes.ver` |
| Calidad | Checklists realizados | `checklists.gestionar` |
| Comercial | Embudo de prospectos | `prospectos.gestionar` |
| Comercial | Cotizaciones | `cotizador.usar` |

Con los roles por defecto: Dirección ve los 20; Operaciones, todos salvo compras y
comercial; Administración/RRHH, asistencia, personal, horas, firmas de recibos, consumo, stock y compras;
Depósito, sólo materiales y compras; Comercial, embudo, cotizaciones, reclamos, recorridos y
el resumen por sitio. Para ajustarlo se cambian los permisos del rol en Usuarios y roles.

### Auditoría y configuración
- Auditoría: quién cambió qué y cuándo, con el antes y el después, filtrable por módulo.
- Configuración por empresa: tolerancia, jornada, franja nocturna, liquidación, ventana de
  cobertura, reglas de fichaje y stock, zonas, feriados, moneda y zona horaria.

### Mi cuenta: doble factor y avisos
- **Doble factor (TOTP).** Cada usuario de oficina (y de `/admin`) puede sumar un código de
  una app del celular (Google Authenticator, Authy, 1Password…) además de la contraseña.
  La Dirección puede exigirlo a todo el personal de oficina (Configuración → Seguridad y
  avisos) y quitárselo a quien perdió el celular (Usuarios). La app de campo sigue con PIN.
- **Avisos al celular.** Todo aviso de la campana puede llegar también como notificación
  push (cada usuario la activa en cada dispositivo) y por WhatsApp (la Dirección lo habilita
  para la empresa y cada usuario carga su número). «Enviarme un aviso de prueba» recorre el
  circuito completo.
- **Ayuda con IA.** El ícono de salvavidas (panel) o «Más → Ayuda y soporte» (campo) abre un
  asistente que responde cómo usar Jornix según el rol de cada uno. No ve ni cambia datos.

## 12. Seguridad

*Reglas en la base de datos, no en la buena voluntad.*

- **Verificado en el servidor.** Cada lectura y escritura pasa por *Row Level Security*:
  empresa, permiso del rol y zona. Aunque alguien manipule la app, la base no entrega ni
  acepta lo que no corresponde. Helpers SQL: `auth_empresa_id()`, `tiene_permiso(text)`,
  `en_alcance(zona_id)`.
- **Evidencia que no se edita.** Fichajes y movimientos de stock son inmutables;
  recorridos cerrados y prenóminas validadas quedan congelados. Las correcciones dejan
  rastro con motivo y autor.
- **Fotos privadas.** Selfies, fotos de tareas, firmas y certificados en un bucket privado
  por empresa (`evidencias/{empresa_id}/...`), servidos con URLs firmadas de 1 hora.
- **Tareas automáticas.** `pg_cron`: cada 5 minutos se detectan faltas; cada día se avisan
  documentos por vencer. Funciones internas no expuestas al público (`revoke execute`).
- **Auditoría** automática por trigger en las tablas de negocio.
- **Aislamiento entre empresas.** Toda referencia (empleado, sitio, rol, cliente…) debe
  pertenecer a la misma empresa: lo valida un trigger en cada tabla. Sin login sólo se
  pueden ejecutar las dos funciones del QR público; `TRUNCATE` está revocado.
- **Evidencia sensible.** Certificados y selfies los ve su autor y el personal de oficina
  con permiso; ni el resto del personal de campo ni los clientes del portal.
- **PIN protegido.** El PIN de campo nunca llega a Supabase Auth: la contraseña real es
  `HMAC(CAMPO_PIN_SECRETO, celular:PIN)`, así no se puede probar por fuerza bruta contra la
  API pública. El ingreso se bloquea 15 minutos tras 5 intentos fallidos por celular, 8 por
  email o 30 por IP.
- **Archivos validados.** Sólo fotos (JPG, PNG, WEBP, HEIC) y PDF de hasta 10 MB.
- **Doble factor en la base.** Con un factor verificado, mientras la sesión no ingresó el
  código (`aal1`) los helpers de seguridad (`auth_empresa_id()`, `tiene_permiso()`,
  `es_plataforma_admin()`…) devuelven null/false: la contraseña sola no da acceso a ningún
  dato, ni siquiera usando la API de Supabase directamente (migración 0022).
- **Cabeceras HTTP**: `X-Frame-Options`, `Content-Security-Policy` (frame-ancestors),
  `Strict-Transport-Security`, `Permissions-Policy` (cámara y GPS sólo propios), `nosniff`.

## 13. Arquitectura y stack tecnológico

| Capa | Tecnología |
|---|---|
| Aplicación | Next.js 15 (App Router) · React 19 · TypeScript estricto · Server Actions · Tailwind CSS 4 · modo claro y oscuro |
| Base de datos | Supabase: PostgreSQL con migraciones versionadas, RLS, funciones y triggers de negocio, Realtime, `pg_cron` |
| Autenticación | Supabase Auth: email + contraseña para oficina y portal; celular + PIN de 6 dígitos para campo |
| Infraestructura | Cloudflare Workers vía OpenNext: red global, dominio propio, sin servidores que mantener |
| Campo | PWA instalable con service worker y cola sin conexión (IndexedDB) en el teléfono |
| Mapas | MapLibre GL + OpenFreeMap: mapas abiertos, sin costo por uso |
| Documentos | PDF por impresión del navegador (recorridos, propuestas, remitos, órdenes, QR) · Excel generado en el navegador (ExcelJS) |
| Calidad | Vitest: tests de reglas (horas, geocerca, zonas horarias, prenómina, cotizador) · tests SQL de permisos y reglas |

**Principios:** 100 % del código y la base de datos son de la empresa; $0 de licencias por
usuario, sitio o fichaje; tecnología abierta y documentada, sin dependencia del proveedor.

### Flujo de una request

```
Navegador / PWA ──► Next.js (Server Components + Server Actions)
                         │  cliente Supabase con la sesión del usuario (cookies)
                         ▼
                  PostgreSQL (RLS: empresa + permiso + zona)
                         │  funciones security definer para operaciones críticas
                         ▼  (registrar_fichaje, entregar_pedido, validar_prenomina, ...)
                  Triggers: inmutabilidad · auditoría · numeración · stock
```

La lógica de cálculo pura (horas, geocerca, prenómina, cotizador, zonas horarias) vive en
`lib/domain/` sin dependencias de framework, para poder testearla y reutilizarla en el
cliente (pre-chequeos) y en el servidor. La geocerca y la secuencia del fichaje se
**revalidan siempre en PostgreSQL**.

## 14. Modelo de datos

Todas las tablas de negocio tienen `empresa_id` y RLS. Migraciones en `supabase/migrations/`.

| Dominio | Tablas |
|---|---|
| Tenancy y acceso | `empresas`, `zonas`, `permisos`, `roles`, `rol_permisos`, `perfiles`, `perfil_zonas` |
| Personal | `empleados`, `empleado_sitios`, `empleado_documentos`, `feriados` |
| Clientes | `clientes`, `sitios` (lat/lng, `radio_m`, `poligono`, `zona_horaria`, `qr_token`) |
| Operación | `turnos`, `fichajes` (inmutable), `faltas`, `licencias`, `novedades` |
| Prenómina | `prenominas`, `prenomina_items` |
| Materiales | `materiales`, `depositos`, `stock_movimientos` (inmutable), `stock_existencias`, `pedidos`, `pedido_items`, `entregas`, `entrega_items`, `sitio_contratado` |
| Compras | `proveedores`, `ordenes_compra`, `orden_compra_items`, `recepciones` |
| Calidad | `checklist_plantillas`, `checklist_tareas`, `checklist_ejecuciones`, `checklist_respuestas`, `recorridos`, `recorrido_puntos`, `reclamos` |
| Comercial | `cotizador_parametros` (versionados), `cotizaciones`, `prospectos` |
| Sistema | `auditoria`, `notificaciones`, `numeradores` |

## 15. Estructura del repositorio

```
.
├── app/
│   ├── login/                 # login de oficina y portal (email)
│   ├── campo/                 # PWA de campo (login con celular + PIN)
│   ├── panel/                 # panel de oficina: 22 secciones
│   ├── portal/                # portal de cliente
│   └── r/[token]/             # formulario público de reclamos por QR
├── components/                # UI compartida (tablas, formularios, mapa, firma, cámara)
├── lib/
│   ├── domain/                # lógica pura + tests (horas, geo, prenómina, cotizador, permisos)
│   ├── supabase/              # clientes server / browser / admin
│   └── auth.ts                # sesión, perfil y guardas de permiso
├── public/                    # manifest PWA, service worker, íconos
├── supabase/
│   ├── migrations/            # esquema, RLS, funciones, triggers, cron y catálogo de permisos
│   └── seed.sql               # datos de demostración (opcional)
├── scripts/bootstrap.mjs      # alta de la primera empresa + usuario Dirección
├── docs/ESTADO.md             # estado de implementación por módulo
├── .claude/skills/jornix/     # skill de Claude Code con el conocimiento del proyecto
└── Faena-Funcionalidades.pdf  # dossier de producto original
```

## 16. Puesta en marcha

### Requisitos
- Node.js 20+ (probado con 24) y npm.
- Un proyecto de Supabase (https://supabase.com, plan gratuito alcanza para desarrollo).
- Opcional: Supabase CLI (`npx supabase`) para aplicar migraciones.

### Pasos

1. Instalar dependencias:
   ```bash
   npm install
   ```
2. Crear el proyecto en Supabase y copiar las claves a `.env.local`:
   ```bash
   cp .env.example .env.local
   ```
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=...
   SUPABASE_SERVICE_ROLE_KEY=...        # sólo servidor: alta de usuarios, foto del QR público, límite de intentos
   CAMPO_PIN_SECRETO=...                # sólo servidor: openssl rand -base64 32 (no cambiarlo después)
   NEXT_PUBLIC_APP_URL=http://localhost:3000
   ```
3. En Supabase: **Database → Extensions** habilitar `pg_cron` (detección de faltas cada 5
   minutos y aviso diario de documentos). Si no está habilitada, las migraciones igual se
   aplican y avisan con un `NOTICE`; después se puede habilitar y volver a correr el bloque
   final de `0008_sistema.sql`. PostGIS **no** hace falta: la geocerca se calcula con
   Haversine y ray casting en SQL puro.
4. Aplicar las migraciones. **Opción rápida, sin CLI:** abrir `supabase/instalar_todo.sql`,
   completar la configuración del principio (nombre de la empresa, email y clave del usuario
   de Dirección, y si se cargan datos de demo), pegarlo entero en el **SQL Editor** y
   ejecutarlo. Corre todas las migraciones, crea la empresa con su usuario (reemplaza los
   pasos 7 y 8) y opcionalmente los datos de demo, en una sola transacción. Se regenera con
   `npm run sql:unico` cada vez que cambia una migración o el seed.

   **Opción con CLI:**
   ```bash
   npx supabase login
   npx supabase link --project-ref <ref>
   npx supabase db push
   ```
   Alternativa sin CLI: pegar en orden (`0001` → `0010`) los archivos de
   `supabase/migrations/` en el **SQL Editor** del dashboard.
5. En **Authentication → Providers** dejar habilitado Email. El login de campo usa
   `{celular}@campo.jornix.app` + PIN como contraseña (ver `lib/auth.ts`), por lo que no
   requiere proveedor SMS. Los usuarios creados desde el panel nacen confirmados (`email_confirm`).
6. El bucket privado `evidencias` y sus políticas los crea la migración `0008_sistema.sql`.
7. Crear la primera empresa y el usuario de Dirección:
   ```bash
   npm run bootstrap -- --empresa "Mi Empresa" --email admin@miempresa.com --password "********"
   ```
   Para administrar varias empresas clientes, crear además un usuario del backoffice y dar de
   alta las siguientes empresas desde `/admin`:
   ```bash
   npm run plataforma:admin -- --email soporte@miempresa.com --password "********"
   ```
   Desde `/admin` cada empresa nueva elige plan (por defecto **Prueba**, 14 días). Los planes,
   sus límites y precios se editan en `/admin/planes`; los pagos se registran en la ficha de
   cada empresa y extienden su vencimiento. Una tarea diaria (pg_cron) avisa 7, 3 y 1 día antes
   y suspende pasada la gracia del plan; registrar el pago la reactiva.
   Subdominio por empresa (opcional): con `NEXT_PUBLIC_DOMINIO_BASE=jornix.app` y un registro DNS
   comodín `*.jornix.app` hacia la app (en Cloudflare: registro proxied + ruta del Worker
   `*.jornix.app/*`), `limsur.jornix.app` muestra el login con el nombre y logo de la empresa y
   precarga el código de campo.
8. Opcional — datos de demostración: pegar `supabase/seed.sql` en el **SQL Editor** y
   ejecutarlo. Carga en la empresa creada en el paso anterior 4 clientes, 6 sitios,
   13 empleados, dos semanas de turnos y fichajes, faltas, licencias, stock, pedidos,
   compras, checklists, recorridos, reclamos, prospectos y cotizaciones. Las fechas son
   relativas al día en que se ejecuta y se puede correr más de una vez sin duplicar.
9. Levantar el entorno:
   ```bash
   npm run dev
   ```
   - Panel: http://localhost:3000/panel
   - Campo: http://localhost:3000/campo
   - Portal: http://localhost:3000/portal

10. Opcional — **avisos por push y WhatsApp** (migración 0021):
    - `npm run vapid` y copiar las tres variables `VAPID` a `.env.local` / Cloudflare.
    - Habilitar la extensión `pg_net` (Database → Extensions) y volver a correr el bloque
      final de `0021_avisos_push_whatsapp.sql` si `pg_cron` se habilitó después.
    - Generar un secreto (`openssl rand -base64 32`), cargarlo como `AVISOS_SECRETO` en el
      servidor y en la base:
      ```sql
      insert into sistema_parametros (clave, valor) values
        ('avisos_url', 'https://TU-DOMINIO/api/avisos/despachar'),
        ('avisos_secreto', 'EL-MISMO-SECRETO');
      ```
    - **WhatsApp Cloud API:** en Meta Business crear una app con el producto WhatsApp,
      verificar el número y generar un token permanente de un usuario del sistema
      (`WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_WABA_ID`). Crear la plantilla
      **`aviso_jornix`** (categoría *Utilidad*, idioma *es_AR*) con el cuerpo
      `{{1}}: {{2}}. {{3}}` (empresa, título y detalle con enlace) y esperar la aprobación.
      Webhook: URL `https://TU-DOMINIO/api/whatsapp/webhook`, token `WHATSAPP_VERIFY_TOKEN`,
      campo `messages`; `WHATSAPP_APP_SECRET` es el secreto de la app (Configuración básica).
    - Verificar todo en **`/admin/canales`**: chequea contra Meta el token, el número y la
      plantilla, el circuito base → app, y permite mandar un WhatsApp de prueba.
11. Opcional — **asistente de soporte con IA**: cargar `ANTHROPIC_API_KEY` (de
    platform.claude.com). Usa Claude Opus 5.5 con esfuerzo bajo y caché del prompt; cupo de 20
    consultas por hora por usuario y 300 por día por empresa (migración 0023). La
    documentación que lee sale de las secciones de producto de este README y de
    `docs/AYUDA.md`: al cambiarlas, correr `npm run soporte:conocimiento`.

### Scripts

| Script | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` / `npm start` | Build y ejecución de producción |
| `npm test` | Tests de dominio (Vitest) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run bootstrap` | Crea empresa + usuario Dirección con la service role key |
| `npm run plataforma:admin` | Da acceso al backoffice `/admin` (empresas, planes, pagos y suspensión) |
| `npm run sql:unico` | Regenera `supabase/instalar_todo.sql` (migraciones + alta + demo en un solo script) |
| `npm run vapid` | Genera el par de claves VAPID de las notificaciones push |
| `npm run soporte:conocimiento` | Regenera la documentación que usa el asistente de IA |

## 17. Tests

- `lib/domain/*.test.ts` — reglas de negocio puras: cálculo de horas (pausas fichadas y
  planificadas, extras, nocturnas cruzando medianoche, feriados, retardo con tolerancia,
  salida anticipada, jornada incompleta), geocerca (Haversine y polígono), zonas horarias
  por sitio, prenómina (hora / jornal / mensual, descuentos, bonos) y cotizador.
- `supabase/tests/*.test.ts` — integración SQL sobre PGlite (Postgres en memoria con `auth` y
  `storage` de Supabase simulados): aplican todas las migraciones y el seed en dos empresas y
  verifican el aislamiento en cada tabla con `empresa_id`, la suspensión de empresas y el
  backoffice. Inmutabilidad de fichajes, congelamiento de prenómina y stock no negativo
  todavía no tienen tests automáticos.

## 18. Despliegue

Cloudflare Workers con [OpenNext](https://opennext.js.org/cloudflare). Antes del primer
despliegue: `npm i -D @opennextjs/cloudflare wrangler` y crear `wrangler.jsonc`
(ver la guía de OpenNext). También funciona en Vercel o cualquier host de Node sin cambios.

```bash
npm run build:cf     # opennextjs-cloudflare build
npm run deploy:cf    # opennextjs-cloudflare deploy
```

Variables de entorno en el Worker (`wrangler secret put`). Las tareas programadas corren en
`pg_cron` dentro de Supabase, no en el Worker.

## 19. Antes y después

| Proceso | Coordinado a mano | Con Jornix |
|---|---|---|
| Saber quién llegó | Mensajes en un grupo, uno por uno. | Entrada con selfie dentro de la geocerca, en el panel al instante. |
| Medir el retardo | A ojo, o no se mide. | Minutos contra el horario del turno, en la hora del sitio. |
| Cubrir una falta | Llamadas hasta encontrar a alguien. | Falta detectada sola, con reloj corriendo y cubrefaltas sugerida. |
| Pedir materiales | Mensaje, papel y stock contado a ojo. | Pedido desde el celular, aprobación, entrega firmada y stock actualizado. |
| Controlar consumo | Se descubre al fin de mes. | Contratado contra entregado por sitio, en tiempo real. |
| Supervisar un sitio | Hoja impresa, sin fotos ni historial. | Recorrido con foto, firma del cliente y PDF con membrete. |
| Atender un reclamo | Llamado al supervisor, sin registro. | QR en el sitio, aviso inmediato y tiempos de respuesta medidos. |
| Cotizar un servicio | Una cuenta nueva en cada visita. | Cotizador paramétrico, propuesta en PDF y seguimiento hasta el cierre. |
| Cerrar la quincena | Cargar a mano quién vino y quién faltó. | Prenómina desde las asistencias, validada, congelada y exportada a Excel. |

## 20. Hoja de ruta

Ampliaciones sugeridas en el dossier:

- ~~Avisos por WhatsApp o push de faltas y reclamos.~~ Hecho (0021).
- Informe semanal automático por cliente, por email.
- Exportación con el formato exacto del liquidador de sueldos.
- Portal de cliente con evidencias y calendario.

El estado de implementación de cada módulo se mantiene en
[`docs/ESTADO.md`](docs/ESTADO.md).

## 21. Glosario

| Término | Significado |
|---|---|
| Fichaje | Marca de entrada, salida, inicio o fin de pausa. |
| Geocerca | Área válida del sitio: círculo (centro + radio) o polígono. |
| Cubrefaltas | Persona disponible para cubrir el turno de quien faltó. |
| Falta | Turno planificado sin entrada pasada la tolerancia. |
| Prenómina | Cálculo previo a la liquidación de sueldos: horas e importes estimados. |
| Remito | Comprobante de entrega de materiales, con firma de quien recibe. |
| Pañol | Depósito chico de herramientas y materiales. |
| Recorrido | Inspección de supervisión punto por punto en un sitio. |
| Legajo | Ficha del empleado (número interno, DNI, CUIL, etc.). |
| Alcance | Qué parte de la empresa ve un rol: toda, sus zonas o sólo lo propio. |
