-- =====================================================================
-- Jornix · Instalación completa en un solo script
-- ---------------------------------------------------------------------
-- GENERADO por scripts/armar-sql-unico.mjs — no editar a mano salvo la
-- configuración de abajo. Contiene: 0001_base.sql, 0002_personal_clientes.sql, 0003_operacion.sql, 0004_prenomina.sql, 0005_materiales.sql, 0006_calidad.sql, 0007_comercial.sql, 0008_sistema.sql, 0009_permisos.sql, 0010_fix_rls_sitios.sql, 0011_usuarios.sql, 0012_fichaje_qr.sql, 0013_codigo_sitio.sql, 0014_seguridad.sql, 0015_recibos.sql, 0016_multiempresa.sql, 0017_planes.sql, 0018_cobertura_turno_terminado.sql, 0019_pedidos_reparto.sql, 0020_plazo_reparto.sql, 0021_avisos_push_whatsapp.sql, 0022_doble_factor.sql, 0023_soporte_ia.sql,
-- el alta de la empresa con su usuario de Dirección y los datos de demo.
--
-- Uso: Supabase → SQL Editor → pegar TODO el archivo → Run.
--   1. Antes: Database → Extensions → habilitar pg_cron (opcional, para la
--      detección automática de faltas cada 5 minutos).
--   2. Completar la configuración de abajo (empresa, nombre, email, clave).
--   3. Correrlo UNA vez sobre una base vacía. Es una sola transacción: si algo
--      falla no queda nada aplicado y se puede volver a correr.
--
-- ⚠ Después de completar la clave, NO subas este archivo al repositorio.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- CONFIGURACIÓN
-- ---------------------------------------------------------------------
set local jornix.empresa        = 'Mi Empresa';
set local jornix.admin_nombre   = 'Administrador';
set local jornix.admin_email    = 'admin@miempresa.com';
set local jornix.admin_password = 'CAMBIAR-ESTA-CLAVE';
set local jornix.cargar_demo    = 'si';   -- 'si' carga datos de demostración; 'no' deja la empresa vacía


-- #####################################################################
-- 0001_base.sql
-- #####################################################################
-- =====================================================================
-- Jornix · 0001 · Base: multi-empresa, roles, permisos, helpers, auditoría
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Empresas (tenant) y zonas
-- ---------------------------------------------------------------------
create table public.empresas (
  id            uuid primary key default gen_random_uuid(),
  nombre        text not null,
  cuit          text,
  direccion     text,
  telefono      text,
  email         text,
  logo_path     text,
  zona_horaria  text not null default 'America/Argentina/Buenos_Aires',
  moneda        text not null default 'ARS',
  config        jsonb not null default '{
    "tolerancia_min": 5,
    "jornada_normal_min": 480,
    "nocturna_inicio": "21:00",
    "nocturna_fin": "06:00",
    "ventana_sin_senal_h": 72,
    "ventana_cobertura_min": 60,
    "exigir_geocerca": true,
    "exigir_selfie": true,
    "permitir_fuera_geocerca": false,
    "precision_max_m": 100,
    "stock_permite_negativo": false,
    "periodo_liquidacion": "quincenal",
    "recargo_extra_pct": 50,
    "recargo_nocturno_pct": 20,
    "recargo_feriado_pct": 100,
    "reclamos_limite_hora": 10
  }'::jsonb,
  activa        boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.zonas (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  nombre      text not null,
  created_at  timestamptz not null default now(),
  unique (empresa_id, nombre)
);

-- ---------------------------------------------------------------------
-- Permisos (catálogo global), roles por empresa
-- ---------------------------------------------------------------------
create table public.permisos (
  clave        text primary key,
  modulo       text not null,
  descripcion  text not null
);

create table public.roles (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  clave       text not null,
  nombre      text not null,
  superficie  text not null check (superficie in ('panel','campo','portal')),
  alcance     text not null default 'empresa' check (alcance in ('empresa','zona','propio')),
  sistema     boolean not null default false,
  created_at  timestamptz not null default now(),
  unique (empresa_id, clave)
);

create table public.rol_permisos (
  rol_id   uuid not null references public.roles(id) on delete cascade,
  permiso  text not null references public.permisos(clave) on delete cascade,
  primary key (rol_id, permiso)
);

-- ---------------------------------------------------------------------
-- Perfiles (1:1 con auth.users)
-- empleado_id / cliente_id se agregan como FK en migraciones posteriores
-- ---------------------------------------------------------------------
create table public.perfiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  empresa_id   uuid not null references public.empresas(id) on delete cascade,
  rol_id       uuid not null references public.roles(id),
  nombre       text not null,
  email        text,
  telefono     text,
  empleado_id  uuid,
  cliente_id   uuid,
  activo       boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index on public.perfiles (empresa_id);

create table public.perfil_zonas (
  perfil_id  uuid not null references public.perfiles(id) on delete cascade,
  zona_id    uuid not null references public.zonas(id) on delete cascade,
  primary key (perfil_id, zona_id)
);

-- ---------------------------------------------------------------------
-- Helpers de seguridad (usados por RLS y funciones)
-- ---------------------------------------------------------------------
create or replace function public.auth_empresa_id() returns uuid
language sql stable security definer set search_path = public as $$
  select empresa_id from perfiles where id = auth.uid() and activo
$$;

create or replace function public.auth_empleado_id() returns uuid
language sql stable security definer set search_path = public as $$
  select empleado_id from perfiles where id = auth.uid() and activo
$$;

create or replace function public.auth_cliente_id() returns uuid
language sql stable security definer set search_path = public as $$
  select cliente_id from perfiles where id = auth.uid() and activo
$$;

create or replace function public.auth_alcance() returns text
language sql stable security definer set search_path = public as $$
  select r.alcance from perfiles p join roles r on r.id = p.rol_id
  where p.id = auth.uid() and p.activo
$$;

create or replace function public.tiene_permiso(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from perfiles pf join rol_permisos rp on rp.rol_id = pf.rol_id
    where pf.id = auth.uid() and pf.activo and rp.permiso = p
  )
$$;

create or replace function public.tiene_algun_permiso(ps text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from perfiles pf join rol_permisos rp on rp.rol_id = pf.rol_id
    where pf.id = auth.uid() and pf.activo and rp.permiso = any(ps)
  )
$$;

create or replace function public.zona_en_alcance(z uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case auth_alcance()
    when 'empresa' then true
    when 'zona' then z is not null and exists (
      select 1 from perfil_zonas where perfil_id = auth.uid() and zona_id = z)
    else false end
$$;

create or replace function public.exigir_permiso(p text) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not tiene_permiso(p) then
    raise exception 'Permiso denegado: %', p using errcode = '42501';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Utilitarios: updated_at, numeración por empresa, inmutabilidad
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at := now(); return new; end $$;

create trigger trg_empresas_upd before update on public.empresas
  for each row execute function public.set_updated_at();
create trigger trg_perfiles_upd before update on public.perfiles
  for each row execute function public.set_updated_at();

create table public.numeradores (
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  tipo        text not null,
  ultimo      integer not null default 0,
  primary key (empresa_id, tipo)
);

create or replace function public.siguiente_numero(p_empresa uuid, p_tipo text) returns integer
language plpgsql security definer set search_path = public as $$
declare v integer;
begin
  insert into numeradores (empresa_id, tipo, ultimo) values (p_empresa, p_tipo, 1)
  on conflict (empresa_id, tipo) do update set ultimo = numeradores.ultimo + 1
  returning ultimo into v;
  return v;
end $$;

create or replace function public.set_numero() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.numero is null then
    new.numero := siguiente_numero(new.empresa_id, tg_argv[0]);
  end if;
  return new;
end $$;

create or replace function public.bloquear_modificacion() returns trigger
language plpgsql as $$
begin
  raise exception 'Registro inmutable (%): las correcciones se registran como un registro nuevo', tg_table_name
    using errcode = '42501';
end $$;

-- ---------------------------------------------------------------------
-- Auditoría
-- ---------------------------------------------------------------------
create table public.auditoria (
  id           bigint generated always as identity primary key,
  empresa_id   uuid references public.empresas(id) on delete cascade,
  modulo       text not null,
  tabla        text not null,
  registro_id  text,
  accion       text not null check (accion in ('INSERT','UPDATE','DELETE')),
  antes        jsonb,
  despues      jsonb,
  usuario_id   uuid,
  created_at   timestamptz not null default now()
);
create index on public.auditoria (empresa_id, created_at desc);
create index on public.auditoria (empresa_id, modulo);

create or replace function public.auditar() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end;
  v_emp uuid := coalesce((v_new->>'empresa_id')::uuid, (v_old->>'empresa_id')::uuid);
begin
  if tg_op = 'UPDATE' and v_old = v_new then return new; end if;
  insert into auditoria (empresa_id, modulo, tabla, registro_id, accion, antes, despues, usuario_id)
  values (v_emp, coalesce(tg_argv[0], tg_table_name), tg_table_name,
          coalesce(v_new->>'id', v_old->>'id'), tg_op, v_old, v_new, auth.uid());
  return coalesce(new, old);
end $$;

-- La auditoría no se edita ni se borra
create trigger trg_auditoria_inmutable before update or delete on public.auditoria
  for each row execute function public.bloquear_modificacion();

-- ---------------------------------------------------------------------
-- Notificaciones (avisos en tiempo real del panel)
-- ---------------------------------------------------------------------
create table public.notificaciones (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid not null references public.empresas(id) on delete cascade,
  permiso      text,            -- la ve quien tenga este permiso (o null = todos los de panel)
  perfil_id    uuid references public.perfiles(id) on delete cascade, -- o un destinatario puntual
  tipo         text not null,   -- falta, pedido, reclamo, documento, licencia...
  titulo       text not null,
  cuerpo       text,
  enlace       text,
  leida        boolean not null default false,
  created_at   timestamptz not null default now()
);
create index on public.notificaciones (empresa_id, created_at desc);

create or replace function public.notificar(p_empresa uuid, p_permiso text, p_tipo text,
  p_titulo text, p_cuerpo text default null, p_enlace text default null, p_perfil uuid default null)
returns void language sql security definer set search_path = public as $$
  insert into notificaciones (empresa_id, permiso, tipo, titulo, cuerpo, enlace, perfil_id)
  values (p_empresa, p_permiso, p_tipo, p_titulo, p_cuerpo, p_enlace, p_perfil)
$$;

-- ---------------------------------------------------------------------
-- RLS base
-- ---------------------------------------------------------------------
alter table public.empresas       enable row level security;
alter table public.zonas          enable row level security;
alter table public.permisos       enable row level security;
alter table public.roles          enable row level security;
alter table public.rol_permisos   enable row level security;
alter table public.perfiles       enable row level security;
alter table public.perfil_zonas   enable row level security;
alter table public.numeradores    enable row level security;
alter table public.auditoria      enable row level security;
alter table public.notificaciones enable row level security;

create policy empresas_leer on public.empresas for select to authenticated
  using (id = auth_empresa_id());
create policy empresas_editar on public.empresas for update to authenticated
  using (id = auth_empresa_id() and tiene_permiso('configuracion.gestionar'))
  with check (id = auth_empresa_id());

create policy zonas_leer on public.zonas for select to authenticated
  using (empresa_id = auth_empresa_id());
create policy zonas_editar on public.zonas for all to authenticated
  using (empresa_id = auth_empresa_id() and tiene_permiso('configuracion.gestionar'))
  with check (empresa_id = auth_empresa_id() and tiene_permiso('configuracion.gestionar'));

create policy permisos_leer on public.permisos for select to authenticated using (true);

create policy roles_leer on public.roles for select to authenticated
  using (empresa_id = auth_empresa_id());
create policy roles_editar on public.roles for all to authenticated
  using (empresa_id = auth_empresa_id() and tiene_permiso('usuarios.gestionar'))
  with check (empresa_id = auth_empresa_id() and tiene_permiso('usuarios.gestionar'));

create policy rol_permisos_leer on public.rol_permisos for select to authenticated
  using (exists (select 1 from roles r where r.id = rol_id and r.empresa_id = auth_empresa_id()));
create policy rol_permisos_editar on public.rol_permisos for all to authenticated
  using (tiene_permiso('usuarios.gestionar') and exists (
    select 1 from roles r where r.id = rol_id and r.empresa_id = auth_empresa_id()))
  with check (tiene_permiso('usuarios.gestionar') and exists (
    select 1 from roles r where r.id = rol_id and r.empresa_id = auth_empresa_id()));

create policy perfiles_leer on public.perfiles for select to authenticated
  using (id = auth.uid() or (empresa_id = auth_empresa_id()
         and tiene_algun_permiso(array['usuarios.gestionar','personal.ver','reclamos.gestionar','panel.ver'])));
create policy perfiles_editar on public.perfiles for update to authenticated
  using (empresa_id = auth_empresa_id() and tiene_permiso('usuarios.gestionar'))
  with check (empresa_id = auth_empresa_id());

create policy perfil_zonas_leer on public.perfil_zonas for select to authenticated
  using (perfil_id = auth.uid() or exists (
    select 1 from perfiles p where p.id = perfil_id and p.empresa_id = auth_empresa_id()));
create policy perfil_zonas_editar on public.perfil_zonas for all to authenticated
  using (tiene_permiso('usuarios.gestionar') and exists (
    select 1 from perfiles p where p.id = perfil_id and p.empresa_id = auth_empresa_id()))
  with check (tiene_permiso('usuarios.gestionar') and exists (
    select 1 from perfiles p where p.id = perfil_id and p.empresa_id = auth_empresa_id()));

create policy auditoria_leer on public.auditoria for select to authenticated
  using (empresa_id = auth_empresa_id() and tiene_permiso('auditoria.ver'));

create policy notificaciones_leer on public.notificaciones for select to authenticated
  using (empresa_id = auth_empresa_id() and (
    perfil_id = auth.uid() or (perfil_id is null and (permiso is null or tiene_permiso(permiso)))));
create policy notificaciones_marcar on public.notificaciones for update to authenticated
  using (empresa_id = auth_empresa_id() and (perfil_id = auth.uid() or perfil_id is null))
  with check (empresa_id = auth_empresa_id());

-- ---------------------------------------------------------------------
-- Generador de policies estándar por permiso (lo usan las migraciones siguientes)
--   leer:     permisos que habilitan SELECT
--   escribir: permisos que habilitan INSERT/UPDATE/DELETE (null = sólo vía funciones)
--   col_sitio: si se indica, además filtra por zona del sitio (alcance zona)
-- ---------------------------------------------------------------------
create or replace function public._policies(t text, leer text[], escribir text[], col_sitio text default null)
returns void language plpgsql as $$
declare v_scope text := '';
begin
  if col_sitio is not null then
    v_scope := format(' and (auth_alcance() = ''empresa'' or exists (select 1 from public.sitios s where s.id = %I.%I and zona_en_alcance(s.zona_id)))', t, col_sitio);
  end if;
  execute format('alter table public.%I enable row level security', t);
  execute format('drop policy if exists %I on public.%I', t || '_leer', t);
  execute format('create policy %I on public.%I for select to authenticated using (empresa_id = auth_empresa_id() and tiene_algun_permiso(%L::text[])%s)',
                 t || '_leer', t, leer, v_scope);
  if escribir is not null then
    execute format('drop policy if exists %I on public.%I', t || '_escribir', t);
    execute format('create policy %I on public.%I for all to authenticated using (empresa_id = auth_empresa_id() and tiene_algun_permiso(%L::text[])%s) with check (empresa_id = auth_empresa_id() and tiene_algun_permiso(%L::text[]))',
                   t || '_escribir', t, escribir, v_scope, escribir);
  end if;
end $$;
revoke all on function public._policies(text, text[], text[], text) from public;


-- #####################################################################
-- 0002_personal_clientes.sql
-- #####################################################################
-- =====================================================================
-- Jornix · 0002 · Personal, clientes, sitios (geocercas), feriados
-- =====================================================================

create table public.clientes (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  nombre      text not null,
  cuit        text,
  contacto    text,
  email       text,
  telefono    text,
  direccion   text,
  notas       text,
  activo      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index on public.clientes (empresa_id);

create table public.sitios (
  id                    uuid primary key default gen_random_uuid(),
  empresa_id            uuid not null references public.empresas(id) on delete cascade,
  cliente_id            uuid references public.clientes(id) on delete set null,
  zona_id               uuid references public.zonas(id) on delete set null,
  nombre                text not null,
  direccion             text,
  lat                   double precision not null,
  lng                   double precision not null,
  radio_m               integer not null default 100 check (radio_m between 20 and 5000),
  poligono              jsonb,   -- [[lat,lng],...] opcional; si existe, manda sobre el radio
  zona_horaria          text not null default 'America/Argentina/Buenos_Aires',
  qr_token              text not null unique default encode(gen_random_bytes(12), 'hex'),
  reclamos_limite_hora  integer not null default 10,
  activo                boolean not null default true,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index on public.sitios (empresa_id);

create table public.empleados (
  id                   uuid primary key default gen_random_uuid(),
  empresa_id           uuid not null references public.empresas(id) on delete cascade,
  legajo               text not null,
  nombre               text not null,
  apellido             text not null,
  dni                  text,
  cuil                 text,
  puesto               text,
  fecha_ingreso        date,
  zona_id              uuid references public.zonas(id) on delete set null,
  telefono             text,
  email                text,
  estado               text not null default 'activo' check (estado in ('activo','licencia','baja')),
  modalidad            text not null default 'hora' check (modalidad in ('hora','jornal','mensual')),
  valor_hora           numeric(14,2) not null default 0,
  valor_jornal         numeric(14,2) not null default 0,
  sueldo_mensual       numeric(14,2) not null default 0,
  recargo_extra_pct    numeric(6,2),   -- null = usa el de la empresa
  recargo_nocturno_pct numeric(6,2),
  recargo_feriado_pct  numeric(6,2),
  es_cubrefaltas       boolean not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (empresa_id, legajo)
);
create index on public.empleados (empresa_id);

alter table public.perfiles
  add constraint perfiles_empleado_fk foreign key (empleado_id) references public.empleados(id) on delete set null,
  add constraint perfiles_cliente_fk  foreign key (cliente_id)  references public.clientes(id)  on delete set null;

create table public.empleado_sitios (
  empleado_id  uuid not null references public.empleados(id) on delete cascade,
  sitio_id     uuid not null references public.sitios(id) on delete cascade,
  empresa_id   uuid not null references public.empresas(id) on delete cascade,
  primary key (empleado_id, sitio_id)
);

create table public.empleado_documentos (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid not null references public.empresas(id) on delete cascade,
  empleado_id  uuid not null references public.empleados(id) on delete cascade,
  tipo         text not null,     -- ART, apto médico, curso, carnet...
  descripcion  text,
  vence_el     date,
  archivo_path text,
  created_at   timestamptz not null default now()
);
create index on public.empleado_documentos (empresa_id, vence_el);

create table public.feriados (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  fecha       date not null,
  nombre      text not null,
  unique (empresa_id, fecha)
);

-- updated_at
create trigger trg_clientes_upd  before update on public.clientes  for each row execute function public.set_updated_at();
create trigger trg_sitios_upd    before update on public.sitios    for each row execute function public.set_updated_at();
create trigger trg_empleados_upd before update on public.empleados for each row execute function public.set_updated_at();

-- auditoría
create trigger aud_clientes  after insert or update or delete on public.clientes  for each row execute function public.auditar('comercial');
create trigger aud_sitios    after insert or update or delete on public.sitios    for each row execute function public.auditar('comercial');
create trigger aud_empleados after insert or update or delete on public.empleados for each row execute function public.auditar('personal');
create trigger aud_documentos after insert or update or delete on public.empleado_documentos for each row execute function public.auditar('personal');
create trigger aud_feriados  after insert or update or delete on public.feriados  for each row execute function public.auditar('configuracion');
create trigger aud_perfiles  after insert or update or delete on public.perfiles  for each row execute function public.auditar('usuarios');
create trigger aud_empresas  after update on public.empresas for each row execute function public.auditar('configuracion');

-- ---------------------------------------------------------------------
-- Geocerca en SQL puro (Haversine + ray casting). La misma lógica vive en lib/domain/geo.ts
-- ---------------------------------------------------------------------
create or replace function public.distancia_m(lat1 double precision, lng1 double precision,
                                              lat2 double precision, lng2 double precision)
returns double precision language sql immutable as $$
  select 2 * 6371008.8 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)))
$$;

create or replace function public.punto_en_poligono(p_lat double precision, p_lng double precision, p_poly jsonb)
returns boolean language plpgsql immutable as $$
declare
  n int := jsonb_array_length(p_poly);
  i int; j int; dentro boolean := false;
  yi double precision; xi double precision; yj double precision; xj double precision;
begin
  if n < 3 then return false; end if;
  j := n - 1;
  for i in 0 .. n - 1 loop
    yi := (p_poly->i->>0)::double precision; xi := (p_poly->i->>1)::double precision;
    yj := (p_poly->j->>0)::double precision; xj := (p_poly->j->>1)::double precision;
    if ((yi > p_lat) <> (yj > p_lat)) and
       (p_lng < (xj - xi) * (p_lat - yi) / (yj - yi) + xi) then
      dentro := not dentro;
    end if;
    j := i;
  end loop;
  return dentro;
end $$;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
select public._policies('clientes',
  array['clientes.gestionar','reclamos.ver','turnos.ver','reportes.ver','cotizador.usar','prospectos.gestionar','panel.ver'],
  array['clientes.gestionar']);
select public._policies('sitios',
  array['clientes.gestionar','turnos.ver','asistencia.ver','mapa.ver','reclamos.ver','pedidos.ver','stock.ver','checklists.gestionar','recorridos.gestionar','reportes.ver','panel.ver'],
  array['clientes.gestionar'], 'id');
select public._policies('empleados',
  array['personal.ver','personal.gestionar','asistencia.ver','turnos.ver','horas.ver','prenomina.ver','ausencias.ver','mapa.ver','panel.ver'],
  array['personal.gestionar']);
select public._policies('empleado_sitios',
  array['personal.ver','turnos.ver','ausencias.ver'],
  array['personal.gestionar']);
select public._policies('empleado_documentos', array['personal.ver'], array['personal.gestionar']);
select public._policies('feriados',
  array['panel.ver','horas.ver','prenomina.ver','turnos.ver','configuracion.gestionar'],
  array['configuracion.gestionar']);

-- Campo: cada persona ve su propio legajo y sus sitios habilitados
create policy empleados_propio on public.empleados for select to authenticated
  using (id = auth_empleado_id());
create policy sitios_propios on public.sitios for select to authenticated
  using (empresa_id = auth_empresa_id() and auth_empleado_id() is not null);
create policy empleado_sitios_propio on public.empleado_sitios for select to authenticated
  using (empleado_id = auth_empleado_id());
create policy feriados_todos on public.feriados for select to authenticated
  using (empresa_id = auth_empresa_id());
-- Portal: el cliente ve su propia ficha y sus sitios
create policy clientes_portal on public.clientes for select to authenticated
  using (id = auth_cliente_id());
create policy sitios_portal on public.sitios for select to authenticated
  using (cliente_id is not null and cliente_id = auth_cliente_id());


-- #####################################################################
-- 0003_operacion.sql
-- #####################################################################
-- =====================================================================
-- Jornix · 0003 · Operación: turnos, fichajes, faltas, licencias, novedades
-- =====================================================================

create table public.turnos (
  id                 uuid primary key default gen_random_uuid(),
  empresa_id         uuid not null references public.empresas(id) on delete cascade,
  sitio_id           uuid not null references public.sitios(id) on delete cascade,
  empleado_id        uuid references public.empleados(id) on delete set null, -- null = vacante
  inicio             timestamptz not null,
  fin                timestamptz not null,
  pausa_min          integer not null default 0,
  estado             text not null default 'planificado'
                     check (estado in ('planificado','en_curso','completado','ausente','licencia','cancelado')),
  es_cobertura       boolean not null default false,
  turno_original_id  uuid references public.turnos(id) on delete set null,
  notas              text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (fin > inicio),
  check (fin - inicio between interval '1 hour' and interval '16 hours')
);
create index on public.turnos (empresa_id, inicio);
create index on public.turnos (empleado_id, inicio);
create index on public.turnos (sitio_id, inicio);

create table public.fichajes (
  id                 uuid primary key default gen_random_uuid(),
  empresa_id         uuid not null references public.empresas(id) on delete cascade,
  empleado_id        uuid not null references public.empleados(id) on delete cascade,
  turno_id           uuid references public.turnos(id) on delete set null,
  sitio_id           uuid references public.sitios(id) on delete set null,
  tipo               text not null check (tipo in ('entrada','salida','pausa_inicio','pausa_fin')),
  hora               timestamptz not null,            -- hora efectiva (servidor, o dispositivo si sin señal)
  hora_servidor      timestamptz not null default now(),
  hora_dispositivo   timestamptz,
  sin_senal          boolean not null default false,
  lat                double precision,
  lng                double precision,
  precision_m        double precision,
  distancia_m        double precision,
  selfie_path        text,
  estado             text not null check (estado in ('valido','observado','rechazado')),
  motivos            text[] not null default '{}',
  corrige_id         uuid references public.fichajes(id),
  motivo_correccion  text,
  autor_id           uuid references public.perfiles(id),
  id_local           text,     -- idempotencia de la cola sin conexión
  created_at         timestamptz not null default now(),
  check (corrige_id is null or motivo_correccion is not null)
);
create index on public.fichajes (empresa_id, hora desc);
create index on public.fichajes (empleado_id, hora);
create index on public.fichajes (turno_id);
create unique index on public.fichajes (empresa_id, id_local) where id_local is not null;

-- Fichajes inmutables
create trigger trg_fichajes_inmutable before update or delete on public.fichajes
  for each row execute function public.bloquear_modificacion();

create table public.faltas (
  id                    uuid primary key default gen_random_uuid(),
  empresa_id            uuid not null references public.empresas(id) on delete cascade,
  turno_id              uuid not null references public.turnos(id) on delete cascade,
  sitio_id              uuid not null references public.sitios(id) on delete cascade,
  empleado_id           uuid references public.empleados(id) on delete set null,
  motivo                text not null default 'sin_entrada' check (motivo in ('sin_entrada','licencia','vacante')),
  estado                text not null default 'abierta' check (estado in ('abierta','cubierta','sin_cubrir','justificada')),
  justificada           boolean not null default false,
  detectada_en          timestamptz not null default now(),
  vence_en              timestamptz,
  cubrefaltas_id        uuid references public.empleados(id) on delete set null,
  turno_cobertura_id    uuid references public.turnos(id) on delete set null,
  resuelta_por          uuid references public.perfiles(id),
  resuelta_en           timestamptz,
  created_at            timestamptz not null default now(),
  unique (turno_id)
);
create index on public.faltas (empresa_id, estado);

create table public.licencias (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null references public.empresas(id) on delete cascade,
  empleado_id       uuid not null references public.empleados(id) on delete cascade,
  tipo              text not null,   -- enfermedad, vacaciones, estudio, familiar, otra
  desde             date not null,
  hasta             date not null,
  paga              boolean not null default true,
  certificado_path  text,
  observaciones     text,
  estado            text not null default 'pendiente' check (estado in ('pendiente','aprobada','rechazada')),
  resuelta_por      uuid references public.perfiles(id),
  resuelta_en       timestamptz,
  motivo_rechazo    text,
  created_at        timestamptz not null default now(),
  check (hasta >= desde)
);
create index on public.licencias (empresa_id, estado);

create table public.novedades (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid not null references public.empresas(id) on delete cascade,
  sitio_id     uuid not null references public.sitios(id) on delete cascade,
  empleado_id  uuid references public.empleados(id) on delete set null,
  autor_id     uuid references public.perfiles(id),
  texto        text not null,
  foto_path    text,
  created_at   timestamptz not null default now()
);
create index on public.novedades (sitio_id, created_at desc);

create trigger trg_turnos_upd before update on public.turnos for each row execute function public.set_updated_at();
create trigger aud_turnos    after insert or update or delete on public.turnos    for each row execute function public.auditar('turnos');
create trigger aud_fichajes  after insert on public.fichajes for each row execute function public.auditar('asistencia');
create trigger aud_faltas    after insert or update on public.faltas for each row execute function public.auditar('ausencias');
create trigger aud_licencias after insert or update on public.licencias for each row execute function public.auditar('ausencias');

-- ---------------------------------------------------------------------
-- registrar_fichaje: el servidor decide válido / observado / rechazado
-- ---------------------------------------------------------------------
create or replace function public.registrar_fichaje(
  p_tipo              text,
  p_lat               double precision,
  p_lng               double precision,
  p_precision         double precision,
  p_selfie_path       text,
  p_hora_dispositivo  timestamptz default null,
  p_sin_senal         boolean default false,
  p_id_local          text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_perfil   perfiles;
  v_empresa  empresas;
  v_cfg      jsonb;
  v_emp      empleados;
  v_hora     timestamptz := now();
  v_turno    turnos;
  v_sitio    sitios;
  v_dist     double precision;
  v_dentro   boolean;
  v_estado   text := 'valido';
  v_motivos  text[] := '{}';
  v_ultimo   text;
  v_id       uuid;
  v_ventana  interval;
begin
  if p_tipo not in ('entrada','salida','pausa_inicio','pausa_fin') then
    raise exception 'Tipo de fichaje inválido';
  end if;

  select * into v_perfil from perfiles where id = auth.uid() and activo;
  if not found then
    return jsonb_build_object('estado','rechazado','motivos',array['sin_usuario']);
  end if;
  if not tiene_permiso('fichaje.marcar') then
    return jsonb_build_object('estado','rechazado','motivos',array['sin_permiso']);
  end if;
  if v_perfil.empleado_id is null then
    return jsonb_build_object('estado','rechazado','motivos',array['sin_legajo']);
  end if;

  -- Idempotencia: la cola sin conexión puede reenviar
  if p_id_local is not null then
    select id into v_id from fichajes where empresa_id = v_perfil.empresa_id and id_local = p_id_local;
    if found then
      return jsonb_build_object('id', v_id, 'estado', 'duplicado', 'motivos', '{}'::text[]);
    end if;
  end if;

  select * into v_empresa from empresas where id = v_perfil.empresa_id;
  v_cfg := v_empresa.config;
  select * into v_emp from empleados where id = v_perfil.empleado_id and estado <> 'baja';
  if not found then
    return jsonb_build_object('estado','rechazado','motivos',array['sin_legajo']);
  end if;

  -- Hora: la pone el servidor salvo fichaje sin señal dentro de la ventana
  if p_sin_senal and p_hora_dispositivo is not null then
    v_ventana := make_interval(hours => coalesce((v_cfg->>'ventana_sin_senal_h')::int, 72));
    if p_hora_dispositivo < now() - v_ventana or p_hora_dispositivo > now() + interval '5 minutes' then
      v_estado := 'rechazado';
      v_motivos := v_motivos || 'sin_senal_fuera_de_ventana';
    end if;
    v_hora := least(p_hora_dispositivo, now());
  end if;

  -- Turno del momento: desde 2 h antes del inicio hasta 4 h después del fin
  select * into v_turno from turnos
   where empleado_id = v_emp.id and estado not in ('cancelado','licencia')
     and v_hora between inicio - interval '2 hours' and fin + interval '4 hours'
   order by abs(extract(epoch from (inicio - v_hora))) limit 1;

  if v_turno.id is not null then
    select * into v_sitio from sitios where id = v_turno.sitio_id;
  elsif p_lat is not null then
    -- Sin turno: sitio habilitado más cercano (o el más cercano de la empresa)
    select s.* into v_sitio from sitios s
     where s.empresa_id = v_emp.empresa_id and s.activo
       and (not exists (select 1 from empleado_sitios es where es.empleado_id = v_emp.id)
            or exists (select 1 from empleado_sitios es where es.empleado_id = v_emp.id and es.sitio_id = s.id))
     order by distancia_m(p_lat, p_lng, s.lat, s.lng) limit 1;
  end if;

  -- Geocerca
  if v_sitio.id is null then
    v_estado := 'rechazado';
    v_motivos := v_motivos || 'sin_sitio';
  elsif p_lat is null or p_lng is null then
    if coalesce((v_cfg->>'exigir_geocerca')::boolean, true) then
      v_estado := 'rechazado';
      v_motivos := v_motivos || 'sin_ubicacion';
    end if;
  else
    v_dist := distancia_m(p_lat, p_lng, v_sitio.lat, v_sitio.lng);
    if v_sitio.poligono is not null and jsonb_array_length(v_sitio.poligono) >= 3 then
      v_dentro := punto_en_poligono(p_lat, p_lng, v_sitio.poligono);
    else
      v_dentro := v_dist <= v_sitio.radio_m;
    end if;
    if not v_dentro and coalesce((v_cfg->>'exigir_geocerca')::boolean, true) then
      if coalesce((v_cfg->>'permitir_fuera_geocerca')::boolean, false) then
        if v_estado <> 'rechazado' then v_estado := 'observado'; end if;
        v_motivos := v_motivos || 'fuera_geocerca';
      else
        v_estado := 'rechazado';
        v_motivos := v_motivos || 'fuera_geocerca';
      end if;
    end if;
    if p_precision is not null and p_precision > coalesce((v_cfg->>'precision_max_m')::numeric, 100) then
      if v_estado = 'valido' then v_estado := 'observado'; end if;
      v_motivos := v_motivos || 'gps_impreciso';
    end if;
  end if;

  -- Selfie
  if p_selfie_path is null and coalesce((v_cfg->>'exigir_selfie')::boolean, true) then
    v_estado := 'rechazado';
    v_motivos := v_motivos || 'sin_selfie';
  end if;

  -- Secuencia lógica (último fichaje vigente de las últimas 18 h)
  select f.tipo into v_ultimo from fichajes f
   where f.empleado_id = v_emp.id and f.estado <> 'rechazado'
     and f.hora > v_hora - interval '18 hours' and f.hora <= v_hora
     and not exists (select 1 from fichajes c where c.corrige_id = f.id)
   order by f.hora desc limit 1;

  if v_estado <> 'rechazado' then
    if (p_tipo = 'entrada' and v_ultimo in ('entrada','pausa_inicio','pausa_fin')) then
      v_estado := 'observado'; v_motivos := v_motivos || 'entrada_sobre_entrada';
    elsif (p_tipo = 'salida' and (v_ultimo is null or v_ultimo = 'salida')) then
      v_estado := 'observado'; v_motivos := v_motivos || 'salida_sin_entrada';
    elsif (p_tipo = 'pausa_inicio' and (v_ultimo is null or v_ultimo in ('salida','pausa_inicio'))) then
      v_estado := 'observado'; v_motivos := v_motivos || 'secuencia_invalida';
    elsif (p_tipo = 'pausa_fin' and v_ultimo is distinct from 'pausa_inicio') then
      v_estado := 'observado'; v_motivos := v_motivos || 'secuencia_invalida';
    end if;
  end if;

  if p_sin_senal then v_motivos := v_motivos || 'sin_senal'; end if;

  insert into fichajes (empresa_id, empleado_id, turno_id, sitio_id, tipo, hora, hora_dispositivo,
                        sin_senal, lat, lng, precision_m, distancia_m, selfie_path, estado, motivos,
                        autor_id, id_local)
  values (v_emp.empresa_id, v_emp.id, v_turno.id, v_sitio.id, p_tipo, v_hora, p_hora_dispositivo,
          coalesce(p_sin_senal,false), p_lat, p_lng, p_precision, round(v_dist::numeric, 1), p_selfie_path,
          v_estado, v_motivos, v_perfil.id, p_id_local)
  returning id into v_id;

  -- Estado del turno
  if v_estado <> 'rechazado' and v_turno.id is not null then
    if p_tipo = 'entrada' and v_turno.estado in ('planificado','ausente') then
      update turnos set estado = 'en_curso' where id = v_turno.id;
      update faltas set estado = 'justificada', resuelta_en = now()
       where turno_id = v_turno.id and estado = 'abierta' and motivo = 'sin_entrada';
    elsif p_tipo = 'salida' then
      update turnos set estado = 'completado' where id = v_turno.id;
    end if;
  end if;

  return jsonb_build_object(
    'id', v_id, 'estado', v_estado, 'motivos', v_motivos,
    'distancia_m', round(v_dist::numeric, 0), 'radio_m', v_sitio.radio_m,
    'sitio', v_sitio.nombre, 'hora', v_hora, 'turno_id', v_turno.id);
end $$;
grant execute on function public.registrar_fichaje(text, double precision, double precision, double precision, text, timestamptz, boolean, text) to authenticated;

-- ---------------------------------------------------------------------
-- corregir_fichaje: nunca edita; agrega un registro nuevo con motivo y autor
-- ---------------------------------------------------------------------
create or replace function public.corregir_fichaje(
  p_empleado  uuid,
  p_tipo      text,
  p_hora      timestamptz,
  p_motivo    text,
  p_original  uuid default null,
  p_turno     uuid default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_emp empleados; v_turno turnos; v_id uuid; v_orig fichajes;
begin
  perform exigir_permiso('asistencia.corregir');
  if coalesce(trim(p_motivo), '') = '' then raise exception 'El motivo es obligatorio'; end if;
  select * into v_emp from empleados where id = p_empleado and empresa_id = auth_empresa_id();
  if not found then raise exception 'Empleado inexistente'; end if;

  if p_original is not null then
    select * into v_orig from fichajes where id = p_original and empresa_id = auth_empresa_id();
    if not found then raise exception 'Fichaje original inexistente'; end if;
    p_turno := coalesce(p_turno, v_orig.turno_id);
  end if;
  if p_turno is not null then
    select * into v_turno from turnos where id = p_turno and empresa_id = auth_empresa_id();
  end if;

  insert into fichajes (empresa_id, empleado_id, turno_id, sitio_id, tipo, hora, estado, motivos,
                        corrige_id, motivo_correccion, autor_id)
  values (v_emp.empresa_id, v_emp.id, v_turno.id, coalesce(v_turno.sitio_id, v_orig.sitio_id), p_tipo, p_hora,
          'valido', array['correccion'], p_original, p_motivo, auth.uid())
  returning id into v_id;

  if v_turno.id is not null then
    if p_tipo = 'entrada' and v_turno.estado in ('planificado','ausente') then
      update turnos set estado = 'en_curso' where id = v_turno.id;
    elsif p_tipo = 'salida' then
      update turnos set estado = 'completado' where id = v_turno.id;
    end if;
  end if;
  return v_id;
end $$;
grant execute on function public.corregir_fichaje(uuid, text, timestamptz, text, uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------
-- detectar_faltas (pg_cron cada 5 min): turnos sin entrada pasada la tolerancia
-- ---------------------------------------------------------------------
create or replace function public.detectar_faltas() returns integer
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in
    select t.*, e.config, s.nombre as sitio_nombre
      from turnos t
      join empresas e on e.id = t.empresa_id
      join sitios s on s.id = t.sitio_id
     where t.estado = 'planificado'
       and t.inicio > now() - interval '1 day'
       and t.inicio + make_interval(mins => coalesce((e.config->>'tolerancia_min')::int, 5)) < now()
       and not exists (select 1 from fichajes f where f.turno_id = t.id and f.tipo = 'entrada' and f.estado <> 'rechazado')
       and not exists (select 1 from faltas fa where fa.turno_id = t.id)
  loop
    update turnos set estado = 'ausente' where id = r.id;
    insert into faltas (empresa_id, turno_id, sitio_id, empleado_id, motivo, vence_en)
    values (r.empresa_id, r.id, r.sitio_id, r.empleado_id,
            case when r.empleado_id is null then 'vacante' else 'sin_entrada' end,
            r.inicio + make_interval(mins => coalesce((r.config->>'ventana_cobertura_min')::int, 60)));
    perform notificar(r.empresa_id, 'cobertura.asignar', 'falta',
      'Falta sin cubrir · ' || r.sitio_nombre,
      'Turno de las ' || to_char(r.inicio at time zone 'UTC', 'HH24:MI') || ' UTC sin entrada', '/panel/ausencias');
    n := n + 1;
  end loop;

  -- Faltas cuya ventana venció sin cobertura
  update faltas set estado = 'sin_cubrir'
   where estado = 'abierta' and vence_en is not null and vence_en < now() - interval '12 hours';
  return n;
end $$;
revoke all on function public.detectar_faltas() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Cubrefaltas: sugerencia y asignación
-- ---------------------------------------------------------------------
create or replace function public.sugerir_cubrefaltas(p_falta uuid)
returns table (empleado_id uuid, nombre text, conoce_sitio boolean, turnos_en_sitio bigint)
language plpgsql stable security definer set search_path = public as $$
declare v_falta faltas; v_turno turnos;
begin
  perform exigir_permiso('cobertura.asignar');
  select * into v_falta from faltas where id = p_falta and empresa_id = auth_empresa_id();
  if not found then raise exception 'Falta inexistente'; end if;
  select * into v_turno from turnos where id = v_falta.turno_id;
  return query
    select e.id, e.apellido || ', ' || e.nombre,
           exists (select 1 from empleado_sitios es where es.empleado_id = e.id and es.sitio_id = v_turno.sitio_id),
           (select count(*) from turnos t2 where t2.empleado_id = e.id and t2.sitio_id = v_turno.sitio_id and t2.estado = 'completado')
      from empleados e
     where e.empresa_id = v_falta.empresa_id and e.estado = 'activo'
       and e.es_cubrefaltas
       and e.id is distinct from v_falta.empleado_id
       and not exists (select 1 from turnos t3 where t3.empleado_id = e.id and t3.estado not in ('cancelado')
                       and tstzrange(t3.inicio, t3.fin) && tstzrange(v_turno.inicio, v_turno.fin))
     order by 3 desc, 4 desc, 2;
end $$;
grant execute on function public.sugerir_cubrefaltas(uuid) to authenticated;

create or replace function public.asignar_cubrefaltas(p_falta uuid, p_empleado uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_falta faltas; v_turno turnos; v_nuevo uuid;
begin
  perform exigir_permiso('cobertura.asignar');
  select * into v_falta from faltas where id = p_falta and empresa_id = auth_empresa_id() for update;
  if not found then raise exception 'Falta inexistente'; end if;
  if v_falta.estado not in ('abierta','sin_cubrir') then raise exception 'La falta ya fue resuelta'; end if;
  if not exists (select 1 from empleados where id = p_empleado and empresa_id = v_falta.empresa_id and estado = 'activo') then
    raise exception 'Cubrefaltas inválido';
  end if;
  select * into v_turno from turnos where id = v_falta.turno_id;

  insert into turnos (empresa_id, sitio_id, empleado_id, inicio, fin, pausa_min, estado, es_cobertura, turno_original_id, notas)
  values (v_turno.empresa_id, v_turno.sitio_id, p_empleado,
          greatest(v_turno.inicio, date_trunc('minute', now())), v_turno.fin, v_turno.pausa_min,
          'planificado', true, v_turno.id, 'Cobertura de falta')
  returning id into v_nuevo;

  update faltas set estado = 'cubierta', cubrefaltas_id = p_empleado, turno_cobertura_id = v_nuevo,
                    resuelta_por = auth.uid(), resuelta_en = now()
   where id = p_falta;
  return v_nuevo;
end $$;
grant execute on function public.asignar_cubrefaltas(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Licencias: al aprobar, los turnos del rango pasan a cobertura
-- ---------------------------------------------------------------------
create or replace function public.resolver_licencia(p_licencia uuid, p_aprobar boolean, p_motivo text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_lic licencias; t record; v_tz text;
begin
  perform exigir_permiso('licencias.aprobar');
  select * into v_lic from licencias where id = p_licencia and empresa_id = auth_empresa_id() for update;
  if not found then raise exception 'Licencia inexistente'; end if;
  if v_lic.estado <> 'pendiente' then raise exception 'La licencia ya fue resuelta'; end if;

  if not p_aprobar then
    update licencias set estado = 'rechazada', motivo_rechazo = p_motivo, resuelta_por = auth.uid(), resuelta_en = now()
     where id = p_licencia;
    return;
  end if;

  update licencias set estado = 'aprobada', resuelta_por = auth.uid(), resuelta_en = now() where id = p_licencia;

  for t in
    select tu.* , s.zona_horaria from turnos tu join sitios s on s.id = tu.sitio_id
     where tu.empleado_id = v_lic.empleado_id
       and tu.estado in ('planificado','ausente')
       and (tu.inicio at time zone s.zona_horaria)::date between v_lic.desde and v_lic.hasta
  loop
    update turnos set estado = 'licencia' where id = t.id;
    insert into faltas (empresa_id, turno_id, sitio_id, empleado_id, motivo, justificada, vence_en)
    values (t.empresa_id, t.id, t.sitio_id, t.empleado_id, 'licencia', true, t.inicio)
    on conflict (turno_id) do update set motivo = 'licencia', justificada = true;
  end loop;
end $$;
grant execute on function public.resolver_licencia(uuid, boolean, text) to authenticated;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
select public._policies('turnos',
  array['turnos.ver','turnos.gestionar','asistencia.ver','ausencias.ver','mapa.ver','horas.ver','prenomina.ver','panel.ver','reportes.ver'],
  array['turnos.gestionar'], 'sitio_id');
select public._policies('fichajes',
  array['asistencia.ver','mapa.ver','horas.ver','prenomina.ver','panel.ver','reportes.ver'],
  null, 'sitio_id');   -- sólo se insertan vía registrar_fichaje / corregir_fichaje
select public._policies('faltas',
  array['ausencias.ver','cobertura.asignar','panel.ver','prenomina.ver','reportes.ver'],
  array['cobertura.asignar'], 'sitio_id');
select public._policies('licencias',
  array['ausencias.ver','licencias.aprobar','prenomina.ver','personal.ver'],
  array['licencias.aprobar']);
select public._policies('novedades',
  array['asistencia.ver','panel.ver','recorridos.gestionar'],
  array['asistencia.ver'], 'sitio_id');

-- Campo: lo propio
create policy turnos_propios on public.turnos for select to authenticated
  using (empleado_id = auth_empleado_id());
create policy fichajes_propios on public.fichajes for select to authenticated
  using (empleado_id = auth_empleado_id());
create policy licencias_propias_leer on public.licencias for select to authenticated
  using (empleado_id = auth_empleado_id());
create policy licencias_propias_crear on public.licencias for insert to authenticated
  with check (empleado_id = auth_empleado_id() and empresa_id = auth_empresa_id()
              and tiene_permiso('licencias.solicitar') and estado = 'pendiente');
create policy novedades_campo_crear on public.novedades for insert to authenticated
  with check (empresa_id = auth_empresa_id() and empleado_id = auth_empleado_id());
create policy novedades_campo_leer on public.novedades for select to authenticated
  using (empleado_id = auth_empleado_id());


-- #####################################################################
-- 0004_prenomina.sql
-- #####################################################################
-- =====================================================================
-- Jornix · 0004 · Prenómina (validada = congelada para siempre)
-- El cálculo se hace en lib/domain/prenomina.ts (server action) y se persiste acá.
-- =====================================================================

create table public.prenominas (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresas(id) on delete cascade,
  nombre         text not null,
  tipo_periodo   text not null check (tipo_periodo in ('semanal','quincenal','mensual','libre')),
  desde          date not null,
  hasta          date not null,
  estado         text not null default 'borrador' check (estado in ('borrador','validada')),
  total          numeric(16,2) not null default 0,
  calculada_en   timestamptz,
  validada_por   uuid references public.perfiles(id),
  validada_en    timestamptz,
  created_at     timestamptz not null default now(),
  check (hasta >= desde)
);
create index on public.prenominas (empresa_id, desde desc);

create table public.prenomina_items (
  id                     uuid primary key default gen_random_uuid(),
  empresa_id             uuid not null references public.empresas(id) on delete cascade,
  prenomina_id           uuid not null references public.prenominas(id) on delete cascade,
  empleado_id            uuid not null references public.empleados(id) on delete cascade,
  modalidad              text not null,
  jornadas               integer not null default 0,
  min_trabajados         integer not null default 0,
  min_normales           integer not null default 0,
  min_extra              integer not null default 0,
  min_nocturnos          integer not null default 0,
  min_feriado            integer not null default 0,
  min_retardo            integer not null default 0,
  min_salida_anticipada  integer not null default 0,
  jornadas_incompletas   integer not null default 0,
  faltas_injustificadas  integer not null default 0,
  basico                 numeric(14,2) not null default 0,
  importe_extra          numeric(14,2) not null default 0,
  importe_nocturno       numeric(14,2) not null default 0,
  importe_feriado        numeric(14,2) not null default 0,
  descuento_retardos     numeric(14,2) not null default 0,
  descuento_faltas       numeric(14,2) not null default 0,
  bonos                  numeric(14,2) not null default 0,
  descuentos             numeric(14,2) not null default 0,
  total                  numeric(14,2) not null default 0,
  detalle                jsonb,
  unique (prenomina_id, empleado_id)
);

-- Congelamiento: una prenómina validada rechaza cualquier cambio, para siempre
create or replace function public.prenomina_congelada() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_estado text;
begin
  if tg_table_name = 'prenominas' then
    if old.estado = 'validada' then
      raise exception 'Prenómina validada: no admite cambios' using errcode = '42501';
    end if;
    return coalesce(new, old);
  end if;
  select estado into v_estado from prenominas where id = coalesce(new.prenomina_id, old.prenomina_id);
  if v_estado = 'validada' then
    raise exception 'Prenómina validada: no admite cambios' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;

create trigger trg_prenominas_congelada before update or delete on public.prenominas
  for each row execute function public.prenomina_congelada();
create trigger trg_prenomina_items_congelada before insert or update or delete on public.prenomina_items
  for each row execute function public.prenomina_congelada();

create trigger aud_prenominas after insert or update or delete on public.prenominas
  for each row execute function public.auditar('prenomina');
create trigger aud_prenomina_items after update on public.prenomina_items
  for each row execute function public.auditar('prenomina');

create or replace function public.validar_prenomina(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v prenominas;
begin
  perform exigir_permiso('prenomina.validar');
  select * into v from prenominas where id = p_id and empresa_id = auth_empresa_id() for update;
  if not found then raise exception 'Prenómina inexistente'; end if;
  if v.estado = 'validada' then raise exception 'Ya está validada'; end if;
  if v.calculada_en is null then raise exception 'Calcule la prenómina antes de validarla'; end if;
  update prenominas
     set estado = 'validada', validada_por = auth.uid(), validada_en = now(),
         total = (select coalesce(sum(total),0) from prenomina_items where prenomina_id = p_id)
   where id = p_id;
end $$;
grant execute on function public.validar_prenomina(uuid) to authenticated;

select public._policies('prenominas', array['prenomina.ver','prenomina.generar','prenomina.validar'], array['prenomina.generar']);
select public._policies('prenomina_items', array['prenomina.ver','prenomina.generar','prenomina.validar'], array['prenomina.generar']);


-- #####################################################################
-- 0005_materiales.sql
-- #####################################################################
-- =====================================================================
-- Jornix · 0005 · Materiales: catálogo, depósitos, stock, pedidos, entregas, compras
-- =====================================================================

create table public.materiales (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null references public.empresas(id) on delete cascade,
  codigo          text not null,
  nombre          text not null,
  categoria       text,
  tipo            text not null default 'material' check (tipo in ('material','epp','herramienta')),
  unidad          text not null default 'u',
  costo_unitario  numeric(14,2) not null default 0,
  stock_minimo    numeric(14,3) not null default 0,
  activo          boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (empresa_id, codigo)
);

create table public.depositos (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  nombre      text not null,
  tipo        text not null default 'central' check (tipo in ('central','panol','obra','cliente')),
  sitio_id    uuid references public.sitios(id) on delete set null,
  activo      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.stock_existencias (
  empresa_id   uuid not null references public.empresas(id) on delete cascade,
  deposito_id  uuid not null references public.depositos(id) on delete cascade,
  material_id  uuid not null references public.materiales(id) on delete cascade,
  cantidad     numeric(14,3) not null default 0,
  primary key (deposito_id, material_id)
);

create table public.stock_movimientos (
  id                   uuid primary key default gen_random_uuid(),
  empresa_id           uuid not null references public.empresas(id) on delete cascade,
  tipo                 text not null check (tipo in ('ingreso','egreso','consumo','transferencia','ajuste')),
  material_id          uuid not null references public.materiales(id),
  deposito_id          uuid not null references public.depositos(id),
  deposito_destino_id  uuid references public.depositos(id),
  cantidad             numeric(14,3) not null,   -- positiva; en 'ajuste' puede ser negativa
  costo_unitario       numeric(14,2),
  sitio_id             uuid references public.sitios(id),   -- imputación de consumo
  referencia_tipo      text,      -- entrega, recepcion, manual
  referencia_id        uuid,
  observacion          text,
  autor_id             uuid references public.perfiles(id) default auth.uid(),
  created_at           timestamptz not null default now(),
  check (tipo = 'ajuste' or cantidad > 0),
  check (tipo <> 'transferencia' or deposito_destino_id is not null)
);
create index on public.stock_movimientos (empresa_id, created_at desc);
create index on public.stock_movimientos (sitio_id, created_at) where sitio_id is not null;

create trigger trg_stock_mov_inmutable before update or delete on public.stock_movimientos
  for each row execute function public.bloquear_modificacion();

-- Aplica el movimiento a las existencias; no permite negativo salvo configuración
create or replace function public.aplicar_movimiento() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_delta numeric; v_cant numeric; v_permite boolean;
begin
  select coalesce((config->>'stock_permite_negativo')::boolean, false) into v_permite
    from empresas where id = new.empresa_id;

  v_delta := case new.tipo
    when 'ingreso' then new.cantidad
    when 'ajuste'  then new.cantidad
    else -new.cantidad end;

  insert into stock_existencias (empresa_id, deposito_id, material_id, cantidad)
  values (new.empresa_id, new.deposito_id, new.material_id, v_delta)
  on conflict (deposito_id, material_id) do update set cantidad = stock_existencias.cantidad + v_delta
  returning cantidad into v_cant;

  if v_cant < 0 and not v_permite then
    raise exception 'Stock insuficiente en el depósito (quedaría en %)', v_cant using errcode = '23514';
  end if;

  if new.tipo = 'transferencia' then
    insert into stock_existencias (empresa_id, deposito_id, material_id, cantidad)
    values (new.empresa_id, new.deposito_destino_id, new.material_id, new.cantidad)
    on conflict (deposito_id, material_id) do update set cantidad = stock_existencias.cantidad + new.cantidad;
  end if;
  return new;
end $$;
create trigger trg_aplicar_movimiento after insert on public.stock_movimientos
  for each row execute function public.aplicar_movimiento();

-- ---------------------------------------------------------------------
-- Pedidos de materiales
-- ---------------------------------------------------------------------
create table public.pedidos (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null references public.empresas(id) on delete cascade,
  numero           integer,
  sitio_id         uuid not null references public.sitios(id),
  empleado_id      uuid references public.empleados(id),
  creado_por       uuid references public.perfiles(id) default auth.uid(),
  prioridad        text not null default 'normal' check (prioridad in ('baja','normal','alta','urgente')),
  fecha_necesaria  date,
  observaciones    text,
  estado           text not null default 'pendiente'
                   check (estado in ('pendiente','aprobado','parcial','entregado','rechazado','cancelado')),
  motivo_rechazo   text,
  aprobado_por     uuid references public.perfiles(id),
  aprobado_en      timestamptz,
  id_local         text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (empresa_id, numero)
);
create unique index on public.pedidos (empresa_id, id_local) where id_local is not null;
create index on public.pedidos (empresa_id, estado);

create table public.pedido_items (
  id                  uuid primary key default gen_random_uuid(),
  empresa_id          uuid not null references public.empresas(id) on delete cascade,
  pedido_id           uuid not null references public.pedidos(id) on delete cascade,
  material_id         uuid not null references public.materiales(id),
  cantidad            numeric(14,3) not null check (cantidad > 0),
  cantidad_aprobada   numeric(14,3),
  cantidad_entregada  numeric(14,3) not null default 0
);

create table public.entregas (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresas(id) on delete cascade,
  numero         integer,     -- número de remito
  pedido_id      uuid not null references public.pedidos(id),
  deposito_id    uuid not null references public.depositos(id),
  recibe_nombre  text not null,
  firma_path     text,
  entregado_por  uuid references public.perfiles(id) default auth.uid(),
  created_at     timestamptz not null default now(),
  unique (empresa_id, numero)
);

create table public.entrega_items (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null references public.empresas(id) on delete cascade,
  entrega_id      uuid not null references public.entregas(id) on delete cascade,
  pedido_item_id  uuid not null references public.pedido_items(id),
  material_id     uuid not null references public.materiales(id),
  cantidad        numeric(14,3) not null check (cantidad > 0)
);

create table public.sitio_contratado (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null references public.empresas(id) on delete cascade,
  sitio_id          uuid not null references public.sitios(id) on delete cascade,
  material_id       uuid not null references public.materiales(id) on delete cascade,
  cantidad_mensual  numeric(14,3) not null check (cantidad_mensual >= 0),
  unique (sitio_id, material_id)
);

-- ---------------------------------------------------------------------
-- Compras
-- ---------------------------------------------------------------------
create table public.proveedores (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  nombre      text not null,
  cuit        text,
  contacto    text,
  email       text,
  telefono    text,
  activo      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.ordenes_compra (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresas(id) on delete cascade,
  numero         integer,
  proveedor_id   uuid not null references public.proveedores(id),
  deposito_id    uuid not null references public.depositos(id),
  fecha          date not null default current_date,
  estado         text not null default 'borrador' check (estado in ('borrador','emitida','parcial','recibida','anulada')),
  observaciones  text,
  creado_por     uuid references public.perfiles(id) default auth.uid(),
  created_at     timestamptz not null default now(),
  unique (empresa_id, numero)
);

create table public.orden_compra_items (
  id                 uuid primary key default gen_random_uuid(),
  empresa_id         uuid not null references public.empresas(id) on delete cascade,
  orden_id           uuid not null references public.ordenes_compra(id) on delete cascade,
  material_id        uuid not null references public.materiales(id),
  cantidad           numeric(14,3) not null check (cantidad > 0),
  costo_unitario     numeric(14,2) not null default 0,
  cantidad_recibida  numeric(14,3) not null default 0
);

create table public.recepciones (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null references public.empresas(id) on delete cascade,
  orden_id        uuid not null references public.ordenes_compra(id),
  factura_numero  text,
  factura_fecha   date,
  items           jsonb not null,
  recibido_por    uuid references public.perfiles(id) default auth.uid(),
  created_at      timestamptz not null default now()
);

-- numeración, updated_at, auditoría
create trigger trg_pedidos_numero  before insert on public.pedidos        for each row execute function public.set_numero('pedido');
create trigger trg_entregas_numero before insert on public.entregas       for each row execute function public.set_numero('remito');
create trigger trg_oc_numero       before insert on public.ordenes_compra for each row execute function public.set_numero('orden_compra');
create trigger trg_materiales_upd  before update on public.materiales     for each row execute function public.set_updated_at();
create trigger trg_pedidos_upd     before update on public.pedidos        for each row execute function public.set_updated_at();
create trigger aud_materiales after insert or update or delete on public.materiales     for each row execute function public.auditar('stock');
create trigger aud_pedidos    after insert or update or delete on public.pedidos        for each row execute function public.auditar('pedidos');
create trigger aud_oc         after insert or update or delete on public.ordenes_compra for each row execute function public.auditar('compras');
create trigger aud_stock_mov  after insert on public.stock_movimientos for each row execute function public.auditar('stock');

-- Aviso de pedido nuevo
create or replace function public.notificar_pedido() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform notificar(new.empresa_id, 'pedidos.aprobar', 'pedido',
    'Pedido #' || new.numero || ' por aprobar',
    (select nombre from sitios where id = new.sitio_id) || ' · prioridad ' || new.prioridad, '/panel/pedidos');
  return new;
end $$;
create trigger trg_notificar_pedido after insert on public.pedidos for each row execute function public.notificar_pedido();

-- ---------------------------------------------------------------------
-- Funciones de negocio
-- ---------------------------------------------------------------------
-- p_items: [{"material_id": uuid, "cantidad": n}]
create or replace function public.crear_pedido(p_sitio uuid, p_prioridad text, p_fecha date,
  p_observaciones text, p_items jsonb, p_id_local text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_emp uuid := auth_empresa_id(); it jsonb;
begin
  perform exigir_permiso('pedidos.crear');
  if p_id_local is not null then
    select id into v_id from pedidos where empresa_id = v_emp and id_local = p_id_local;
    if found then return v_id; end if;
  end if;
  if jsonb_array_length(coalesce(p_items,'[]')) = 0 then raise exception 'El pedido no tiene materiales'; end if;
  if not exists (select 1 from sitios where id = p_sitio and empresa_id = v_emp) then raise exception 'Sitio inválido'; end if;

  insert into pedidos (empresa_id, sitio_id, empleado_id, prioridad, fecha_necesaria, observaciones, id_local)
  values (v_emp, p_sitio, auth_empleado_id(), coalesce(p_prioridad,'normal'), p_fecha, p_observaciones, p_id_local)
  returning id into v_id;

  for it in select * from jsonb_array_elements(p_items) loop
    if not exists (select 1 from materiales where id = (it->>'material_id')::uuid and empresa_id = v_emp) then
      raise exception 'Material inválido';
    end if;
    insert into pedido_items (empresa_id, pedido_id, material_id, cantidad)
    values (v_emp, v_id, (it->>'material_id')::uuid, (it->>'cantidad')::numeric);
  end loop;
  return v_id;
end $$;
grant execute on function public.crear_pedido(uuid, text, date, text, jsonb, text) to authenticated;

-- p_items: [{"id": pedido_item_id, "cantidad_aprobada": n}]
create or replace function public.resolver_pedido(p_pedido uuid, p_aprobar boolean, p_items jsonb default null,
  p_motivo text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v pedidos; it jsonb;
begin
  perform exigir_permiso('pedidos.aprobar');
  select * into v from pedidos where id = p_pedido and empresa_id = auth_empresa_id() for update;
  if not found then raise exception 'Pedido inexistente'; end if;
  if v.estado <> 'pendiente' then raise exception 'El pedido ya fue resuelto'; end if;

  if not p_aprobar then
    if coalesce(trim(p_motivo),'') = '' then raise exception 'Indique el motivo del rechazo'; end if;
    update pedidos set estado = 'rechazado', motivo_rechazo = p_motivo, aprobado_por = auth.uid(), aprobado_en = now()
     where id = p_pedido;
    return;
  end if;

  update pedido_items set cantidad_aprobada = cantidad where pedido_id = p_pedido;
  if p_items is not null then
    for it in select * from jsonb_array_elements(p_items) loop
      update pedido_items set cantidad_aprobada = greatest((it->>'cantidad_aprobada')::numeric, 0)
       where id = (it->>'id')::uuid and pedido_id = p_pedido;
    end loop;
  end if;
  update pedidos set estado = 'aprobado', aprobado_por = auth.uid(), aprobado_en = now() where id = p_pedido;
end $$;
grant execute on function public.resolver_pedido(uuid, boolean, jsonb, text) to authenticated;

-- p_items: [{"id": pedido_item_id, "cantidad": n}]
create or replace function public.entregar_pedido(p_pedido uuid, p_deposito uuid, p_items jsonb,
  p_recibe_nombre text, p_firma_path text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v pedidos; v_entrega uuid; it jsonb; pi pedido_items; v_cant numeric; v_costo numeric; v_pend numeric;
begin
  perform exigir_permiso('pedidos.entregar');
  select * into v from pedidos where id = p_pedido and empresa_id = auth_empresa_id() for update;
  if not found then raise exception 'Pedido inexistente'; end if;
  if v.estado not in ('aprobado','parcial') then raise exception 'El pedido no está aprobado'; end if;
  if coalesce(trim(p_recibe_nombre),'') = '' then raise exception 'Indique quién recibe'; end if;
  if not exists (select 1 from depositos where id = p_deposito and empresa_id = v.empresa_id) then
    raise exception 'Depósito inválido';
  end if;

  insert into entregas (empresa_id, pedido_id, deposito_id, recibe_nombre, firma_path)
  values (v.empresa_id, p_pedido, p_deposito, p_recibe_nombre, p_firma_path)
  returning id into v_entrega;

  for it in select * from jsonb_array_elements(p_items) loop
    v_cant := (it->>'cantidad')::numeric;
    continue when v_cant is null or v_cant <= 0;
    select * into pi from pedido_items where id = (it->>'id')::uuid and pedido_id = p_pedido for update;
    if not found then raise exception 'Ítem inválido'; end if;
    if pi.cantidad_entregada + v_cant > coalesce(pi.cantidad_aprobada, pi.cantidad) then
      raise exception 'Se intenta entregar más de lo aprobado';
    end if;
    select costo_unitario into v_costo from materiales where id = pi.material_id;

    insert into entrega_items (empresa_id, entrega_id, pedido_item_id, material_id, cantidad)
    values (v.empresa_id, v_entrega, pi.id, pi.material_id, v_cant);

    insert into stock_movimientos (empresa_id, tipo, material_id, deposito_id, cantidad, costo_unitario,
                                   sitio_id, referencia_tipo, referencia_id)
    values (v.empresa_id, 'consumo', pi.material_id, p_deposito, v_cant, v_costo, v.sitio_id, 'entrega', v_entrega);

    update pedido_items set cantidad_entregada = cantidad_entregada + v_cant where id = pi.id;
  end loop;

  if not exists (select 1 from entrega_items where entrega_id = v_entrega) then
    raise exception 'La entrega no tiene cantidades';
  end if;

  select coalesce(sum(coalesce(cantidad_aprobada, cantidad) - cantidad_entregada), 0) into v_pend
    from pedido_items where pedido_id = p_pedido;
  update pedidos set estado = case when v_pend <= 0 then 'entregado' else 'parcial' end where id = p_pedido;
  return v_entrega;
end $$;
grant execute on function public.entregar_pedido(uuid, uuid, jsonb, text, text) to authenticated;

-- p_items: [{"id": orden_compra_item_id, "cantidad": n, "costo_unitario": n}]
create or replace function public.recibir_orden_compra(p_orden uuid, p_items jsonb,
  p_factura text default null, p_factura_fecha date default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v ordenes_compra; v_rec uuid; it jsonb; oi orden_compra_items; v_cant numeric; v_costo numeric; v_pend numeric;
begin
  perform exigir_permiso('compras.gestionar');
  select * into v from ordenes_compra where id = p_orden and empresa_id = auth_empresa_id() for update;
  if not found then raise exception 'Orden inexistente'; end if;
  if v.estado not in ('emitida','parcial') then raise exception 'La orden no está emitida'; end if;

  insert into recepciones (empresa_id, orden_id, factura_numero, factura_fecha, items)
  values (v.empresa_id, p_orden, p_factura, p_factura_fecha, p_items) returning id into v_rec;

  for it in select * from jsonb_array_elements(p_items) loop
    v_cant := (it->>'cantidad')::numeric;
    continue when v_cant is null or v_cant <= 0;
    select * into oi from orden_compra_items where id = (it->>'id')::uuid and orden_id = p_orden for update;
    if not found then raise exception 'Ítem inválido'; end if;
    v_costo := coalesce((it->>'costo_unitario')::numeric, oi.costo_unitario);

    insert into stock_movimientos (empresa_id, tipo, material_id, deposito_id, cantidad, costo_unitario,
                                   referencia_tipo, referencia_id)
    values (v.empresa_id, 'ingreso', oi.material_id, v.deposito_id, v_cant, v_costo, 'recepcion', v_rec);

    update orden_compra_items set cantidad_recibida = cantidad_recibida + v_cant where id = oi.id;
    -- el costo unitario del catálogo se actualiza con cada compra recibida
    update materiales set costo_unitario = v_costo where id = oi.material_id;
  end loop;

  select coalesce(sum(cantidad - cantidad_recibida), 0) into v_pend from orden_compra_items where orden_id = p_orden;
  update ordenes_compra set estado = case when v_pend <= 0 then 'recibida' else 'parcial' end where id = p_orden;
  return v_rec;
end $$;
grant execute on function public.recibir_orden_compra(uuid, jsonb, text, date) to authenticated;

-- Contratado vs entregado (mes calendario)
create or replace function public.contratado_vs_entregado(p_sitio uuid, p_mes date default current_date)
returns table (material_id uuid, material text, unidad text, contratado numeric, entregado numeric, porcentaje numeric)
language sql stable security definer set search_path = public as $$
  select m.id, m.nombre, m.unidad, sc.cantidad_mensual,
         coalesce((select sum(sm.cantidad) from stock_movimientos sm
                    where sm.sitio_id = p_sitio and sm.material_id = m.id and sm.tipo = 'consumo'
                      and sm.created_at >= date_trunc('month', p_mes)
                      and sm.created_at <  date_trunc('month', p_mes) + interval '1 month'), 0),
         case when sc.cantidad_mensual > 0 then round(100 * coalesce((select sum(sm.cantidad) from stock_movimientos sm
                    where sm.sitio_id = p_sitio and sm.material_id = m.id and sm.tipo = 'consumo'
                      and sm.created_at >= date_trunc('month', p_mes)
                      and sm.created_at <  date_trunc('month', p_mes) + interval '1 month'), 0) / sc.cantidad_mensual, 1) end
    from sitio_contratado sc join materiales m on m.id = sc.material_id
   where sc.sitio_id = p_sitio and sc.empresa_id = auth_empresa_id()
   order by m.nombre
$$;
grant execute on function public.contratado_vs_entregado(uuid, date) to authenticated;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
select public._policies('materiales',
  array['stock.ver','catalogo.gestionar','pedidos.ver','pedidos.aprobar','compras.gestionar','reportes.ver','pedidos.crear','clientes.gestionar'],
  array['catalogo.gestionar']);
select public._policies('depositos', array['stock.ver','pedidos.entregar','compras.gestionar','stock.mover'], array['catalogo.gestionar']);
select public._policies('stock_existencias', array['stock.ver','pedidos.aprobar','pedidos.entregar','compras.gestionar','panel.ver'], null);
select public._policies('stock_movimientos', array['stock.ver','reportes.ver'], array['stock.mover']);
select public._policies('pedidos', array['pedidos.ver','pedidos.aprobar','pedidos.entregar','panel.ver'], null, 'sitio_id');
select public._policies('pedido_items', array['pedidos.ver','pedidos.aprobar','pedidos.entregar','panel.ver'], null);
select public._policies('entregas', array['pedidos.ver','pedidos.entregar','stock.ver'], null);
select public._policies('entrega_items', array['pedidos.ver','pedidos.entregar','stock.ver'], null);
select public._policies('sitio_contratado', array['clientes.gestionar','stock.ver','pedidos.ver','reportes.ver'], array['clientes.gestionar']);
select public._policies('proveedores', array['compras.gestionar','stock.ver'], array['compras.gestionar']);
select public._policies('ordenes_compra', array['compras.gestionar','stock.ver'], array['compras.gestionar']);
select public._policies('orden_compra_items', array['compras.gestionar','stock.ver'], array['compras.gestionar']);
select public._policies('recepciones', array['compras.gestionar','stock.ver'], null);

-- Campo: catálogo activo y sus propios pedidos
create policy materiales_campo on public.materiales for select to authenticated
  using (empresa_id = auth_empresa_id() and activo and tiene_permiso('pedidos.crear'));
create policy pedidos_propios on public.pedidos for select to authenticated
  using (creado_por = auth.uid());
create policy pedido_items_propios on public.pedido_items for select to authenticated
  using (exists (select 1 from pedidos p where p.id = pedido_id and p.creado_por = auth.uid()));
create policy pedidos_cancelar_propio on public.pedidos for update to authenticated
  using (creado_por = auth.uid() and estado = 'pendiente')
  with check (creado_por = auth.uid() and estado in ('pendiente','cancelado'));


-- #####################################################################
-- 0006_calidad.sql
-- #####################################################################
-- =====================================================================
-- Jornix · 0006 · Calidad: checklists, recorridos de supervisión, reclamos por QR
-- =====================================================================

create table public.checklist_plantillas (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  sitio_id    uuid references public.sitios(id) on delete cascade,  -- null = general
  nombre      text not null,
  tipo        text not null default 'checklist' check (tipo in ('checklist','recorrido')),
  activo      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.checklist_tareas (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresas(id) on delete cascade,
  plantilla_id   uuid not null references public.checklist_plantillas(id) on delete cascade,
  area           text not null default 'General',
  descripcion    text not null,
  requiere_foto  boolean not null default false,
  orden          integer not null default 0
);

create table public.checklist_ejecuciones (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references public.empresas(id) on delete cascade,
  plantilla_id  uuid not null references public.checklist_plantillas(id),
  sitio_id      uuid not null references public.sitios(id),
  empleado_id   uuid references public.empleados(id),
  turno_id      uuid references public.turnos(id) on delete set null,
  completada_en timestamptz not null default now(),
  id_local      text,
  created_at    timestamptz not null default now()
);
create unique index on public.checklist_ejecuciones (empresa_id, id_local) where id_local is not null;

create table public.checklist_respuestas (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references public.empresas(id) on delete cascade,
  ejecucion_id  uuid not null references public.checklist_ejecuciones(id) on delete cascade,
  tarea_id      uuid not null references public.checklist_tareas(id),
  hecho         boolean not null,
  foto_path     text,
  observacion   text
);

-- p_respuestas: [{"tarea_id": uuid, "hecho": true, "foto_path": "...", "observacion": "..."}]
-- No se puede cerrar con tareas o fotos pendientes.
create or replace function public.registrar_checklist(p_plantilla uuid, p_sitio uuid, p_respuestas jsonb,
  p_id_local text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_emp uuid := auth_empresa_id(); t checklist_tareas; r jsonb; v_turno uuid;
begin
  perform exigir_permiso('checklists.ejecutar');
  if p_id_local is not null then
    select id into v_id from checklist_ejecuciones where empresa_id = v_emp and id_local = p_id_local;
    if found then return v_id; end if;
  end if;
  if not exists (select 1 from checklist_plantillas where id = p_plantilla and empresa_id = v_emp and activo) then
    raise exception 'Plantilla inválida';
  end if;

  for t in select * from checklist_tareas where plantilla_id = p_plantilla loop
    r := null;
    select x into r from jsonb_array_elements(p_respuestas) x where (x->>'tarea_id')::uuid = t.id limit 1;
    if r is null or not coalesce((r->>'hecho')::boolean, false) then
      raise exception 'Tarea pendiente: %', t.descripcion;
    end if;
    if t.requiere_foto and coalesce(r->>'foto_path','') = '' then
      raise exception 'Falta la foto de: %', t.descripcion;
    end if;
  end loop;

  select id into v_turno from turnos
   where empleado_id = auth_empleado_id() and sitio_id = p_sitio
     and now() between inicio - interval '2 hours' and fin + interval '4 hours'
   order by inicio desc limit 1;

  insert into checklist_ejecuciones (empresa_id, plantilla_id, sitio_id, empleado_id, turno_id, id_local)
  values (v_emp, p_plantilla, p_sitio, auth_empleado_id(), v_turno, p_id_local) returning id into v_id;

  insert into checklist_respuestas (empresa_id, ejecucion_id, tarea_id, hecho, foto_path, observacion)
  select v_emp, v_id, (x->>'tarea_id')::uuid, coalesce((x->>'hecho')::boolean,false), x->>'foto_path', x->>'observacion'
    from jsonb_array_elements(p_respuestas) x
   where exists (select 1 from checklist_tareas ct where ct.id = (x->>'tarea_id')::uuid and ct.plantilla_id = p_plantilla);
  return v_id;
end $$;
grant execute on function public.registrar_checklist(uuid, uuid, jsonb, text) to authenticated;

-- ---------------------------------------------------------------------
-- Recorridos de supervisión
-- ---------------------------------------------------------------------
create table public.recorridos (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null references public.empresas(id) on delete cascade,
  numero            integer,
  sitio_id          uuid not null references public.sitios(id),
  supervisor_id     uuid references public.perfiles(id) default auth.uid(),
  plantilla_id      uuid references public.checklist_plantillas(id),
  estado            text not null default 'abierto' check (estado in ('abierto','cerrado')),
  cumplimiento_pct  numeric(5,1),
  observaciones     text,
  firmante_nombre   text,
  firma_path        text,
  cerrado_en        timestamptz,
  created_at        timestamptz not null default now(),
  unique (empresa_id, numero)
);

create table public.recorrido_puntos (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references public.empresas(id) on delete cascade,
  recorrido_id  uuid not null references public.recorridos(id) on delete cascade,
  orden         integer not null default 0,
  area          text,
  descripcion   text not null,
  cumple        boolean,
  observacion   text,
  foto_path     text
);

create trigger trg_recorridos_numero before insert on public.recorridos for each row execute function public.set_numero('recorrido');

create or replace function public.recorrido_congelado() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_estado text;
begin
  if tg_table_name = 'recorridos' then
    if old.estado = 'cerrado' then raise exception 'Recorrido cerrado: no se modifica' using errcode = '42501'; end if;
    return coalesce(new, old);
  end if;
  select estado into v_estado from recorridos where id = coalesce(new.recorrido_id, old.recorrido_id);
  if v_estado = 'cerrado' then raise exception 'Recorrido cerrado: no se modifica' using errcode = '42501'; end if;
  return coalesce(new, old);
end $$;
create trigger trg_recorridos_congelado before update or delete on public.recorridos
  for each row execute function public.recorrido_congelado();
create trigger trg_recorrido_puntos_congelado before insert or update or delete on public.recorrido_puntos
  for each row execute function public.recorrido_congelado();

create or replace function public.cerrar_recorrido(p_id uuid, p_firmante text, p_firma_path text) returns numeric
language plpgsql security definer set search_path = public as $$
declare v recorridos; v_total int; v_ok int; v_pct numeric;
begin
  perform exigir_permiso('recorridos.gestionar');
  select * into v from recorridos where id = p_id and empresa_id = auth_empresa_id() for update;
  if not found then raise exception 'Recorrido inexistente'; end if;
  if v.estado = 'cerrado' then raise exception 'Ya está cerrado'; end if;
  if coalesce(trim(p_firmante),'') = '' or p_firma_path is null then
    raise exception 'El cierre requiere nombre y firma del cliente';
  end if;
  select count(*), count(*) filter (where cumple) into v_total, v_ok
    from recorrido_puntos where recorrido_id = p_id and cumple is not null;
  if v_total = 0 then raise exception 'No hay puntos evaluados'; end if;
  if exists (select 1 from recorrido_puntos where recorrido_id = p_id and cumple is null) then
    raise exception 'Hay puntos sin evaluar';
  end if;
  v_pct := round(100.0 * v_ok / v_total, 1);
  update recorridos set estado = 'cerrado', cumplimiento_pct = v_pct, firmante_nombre = p_firmante,
                        firma_path = p_firma_path, cerrado_en = now()
   where id = p_id;
  return v_pct;
end $$;
grant execute on function public.cerrar_recorrido(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- Reclamos (QR público y portal de cliente)
-- ---------------------------------------------------------------------
create table public.reclamos (
  id                    uuid primary key default gen_random_uuid(),
  empresa_id            uuid not null references public.empresas(id) on delete cascade,
  numero                integer,
  sitio_id              uuid not null references public.sitios(id),
  cliente_id            uuid references public.clientes(id),
  origen                text not null default 'qr' check (origen in ('qr','portal','panel')),
  descripcion           text not null,
  ubicacion             text,
  urgencia              text not null default 'media' check (urgencia in ('baja','media','alta')),
  foto_path             text,
  contacto_nombre       text,
  contacto_telefono     text,
  estado                text not null default 'abierto' check (estado in ('abierto','en_proceso','resuelto','fuera_alcance')),
  responsable_id        uuid references public.perfiles(id),
  respuesta             text,
  primera_respuesta_en  timestamptz,
  resuelto_en           timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (empresa_id, numero)
);
create index on public.reclamos (empresa_id, estado);
create index on public.reclamos (sitio_id, created_at desc);

create trigger trg_reclamos_numero before insert on public.reclamos for each row execute function public.set_numero('reclamo');
create trigger trg_reclamos_upd before update on public.reclamos for each row execute function public.set_updated_at();
create trigger aud_reclamos after insert or update on public.reclamos for each row execute function public.auditar('reclamos');
create trigger aud_recorridos after insert or update on public.recorridos for each row execute function public.auditar('recorridos');
create trigger aud_plantillas after insert or update or delete on public.checklist_plantillas for each row execute function public.auditar('checklists');

-- Dos relojes: primera respuesta y solución
create or replace function public.reclamo_relojes() returns trigger
language plpgsql as $$
begin
  if new.primera_respuesta_en is null and (
       new.estado <> old.estado or new.respuesta is distinct from old.respuesta
       or new.responsable_id is distinct from old.responsable_id) then
    new.primera_respuesta_en := now();
  end if;
  if new.estado = 'resuelto' and old.estado <> 'resuelto' then
    new.resuelto_en := now();
  elsif new.estado <> 'resuelto' then
    new.resuelto_en := null;
  end if;
  return new;
end $$;
create trigger trg_reclamo_relojes before update on public.reclamos for each row execute function public.reclamo_relojes();

create or replace function public.notificar_reclamo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform notificar(new.empresa_id, 'reclamos.gestionar', 'reclamo',
    'Reclamo #' || new.numero || ' · ' || (select nombre from sitios where id = new.sitio_id),
    left(new.descripcion, 140) || ' (urgencia ' || new.urgencia || ')', '/panel/reclamos');
  return new;
end $$;
create trigger trg_notificar_reclamo after insert on public.reclamos for each row execute function public.notificar_reclamo();

-- Datos públicos mínimos del sitio para el formulario QR
create or replace function public.sitio_por_qr(p_token text)
returns table (sitio text, empresa text)
language sql stable security definer set search_path = public as $$
  select s.nombre, e.nombre from sitios s join empresas e on e.id = s.empresa_id
   where s.qr_token = p_token and s.activo and e.activa
$$;
grant execute on function public.sitio_por_qr(text) to anon, authenticated;

-- Alta pública con límite anti-abuso por sitio
create or replace function public.crear_reclamo_publico(p_token text, p_descripcion text, p_ubicacion text,
  p_urgencia text, p_foto_path text default null, p_contacto_nombre text default null,
  p_contacto_telefono text default null) returns integer
language plpgsql security definer set search_path = public as $$
declare s sitios; v_num integer; v_recientes int;
begin
  select * into s from sitios where qr_token = p_token and activo;
  if not found then raise exception 'Código QR inválido'; end if;
  if coalesce(length(trim(p_descripcion)),0) < 5 then raise exception 'Describa qué pasó'; end if;
  if length(p_descripcion) > 2000 then raise exception 'Descripción demasiado larga'; end if;

  select count(*) into v_recientes from reclamos
   where sitio_id = s.id and origen = 'qr' and created_at > now() - interval '1 hour';
  if v_recientes >= s.reclamos_limite_hora then
    raise exception 'Se alcanzó el límite de reclamos de este sitio. Intente más tarde.';
  end if;

  insert into reclamos (empresa_id, sitio_id, cliente_id, origen, descripcion, ubicacion, urgencia,
                        foto_path, contacto_nombre, contacto_telefono)
  values (s.empresa_id, s.id, s.cliente_id, 'qr', trim(p_descripcion), p_ubicacion,
          case when p_urgencia in ('baja','media','alta') then p_urgencia else 'media' end,
          p_foto_path, p_contacto_nombre, p_contacto_telefono)
  returning numero into v_num;
  return v_num;
end $$;
grant execute on function public.crear_reclamo_publico(text, text, text, text, text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
select public._policies('checklist_plantillas', array['checklists.gestionar','checklists.ejecutar','recorridos.gestionar'], array['checklists.gestionar']);
select public._policies('checklist_tareas', array['checklists.gestionar','checklists.ejecutar','recorridos.gestionar'], array['checklists.gestionar']);
select public._policies('checklist_ejecuciones', array['checklists.gestionar','reportes.ver','panel.ver'], null, 'sitio_id');
select public._policies('checklist_respuestas', array['checklists.gestionar','reportes.ver'], null);
select public._policies('recorridos', array['recorridos.gestionar','reportes.ver','panel.ver'], array['recorridos.gestionar'], 'sitio_id');
select public._policies('recorrido_puntos', array['recorridos.gestionar','reportes.ver'], array['recorridos.gestionar']);
select public._policies('reclamos', array['reclamos.ver','reclamos.gestionar','panel.ver','reportes.ver'], array['reclamos.gestionar'], 'sitio_id');

-- Campo: sus ejecuciones
create policy ejecuciones_propias on public.checklist_ejecuciones for select to authenticated
  using (empleado_id = auth_empleado_id());
-- Portal: el cliente ve sólo sus reclamos (y puede cargar desde el portal)
create policy reclamos_portal_leer on public.reclamos for select to authenticated
  using (cliente_id is not null and cliente_id = auth_cliente_id());
create policy reclamos_portal_crear on public.reclamos for insert to authenticated
  with check (cliente_id = auth_cliente_id() and empresa_id = auth_empresa_id() and origen = 'portal'
              and exists (select 1 from sitios s where s.id = sitio_id and s.cliente_id = auth_cliente_id()));


-- #####################################################################
-- 0007_comercial.sql
-- #####################################################################
-- =====================================================================
-- Jornix · 0007 · Comercial: cotizador (parámetros versionados), cotizaciones, prospectos
-- =====================================================================

create table public.cotizador_parametros (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  version     integer not null,
  valores     jsonb not null,
  creado_por  uuid references public.perfiles(id) default auth.uid(),
  created_at  timestamptz not null default now(),
  unique (empresa_id, version)
);
-- Cambiar parámetros = versión nueva. Las versiones no se editan.
create trigger trg_cot_param_inmutable before update or delete on public.cotizador_parametros
  for each row execute function public.bloquear_modificacion();

create or replace function public.set_version_parametros() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select coalesce(max(version), 0) + 1 into new.version from cotizador_parametros where empresa_id = new.empresa_id;
  return new;
end $$;
create trigger trg_cot_param_version before insert on public.cotizador_parametros
  for each row execute function public.set_version_parametros();

create table public.prospectos (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null references public.empresas(id) on delete cascade,
  nombre           text not null,
  contacto         text,
  email            text,
  telefono         text,
  rubro            text,
  etapa            text not null default 'nuevo'
                   check (etapa in ('nuevo','contactado','visita','propuesta','negociacion','ganado','perdido')),
  valor_estimado   numeric(16,2),
  proxima_accion   text,
  proxima_fecha    date,
  notas            text,
  responsable_id   uuid references public.perfiles(id) default auth.uid(),
  cliente_id       uuid references public.clientes(id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table public.cotizaciones (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null references public.empresas(id) on delete cascade,
  numero            integer,
  prospecto_id      uuid references public.prospectos(id) on delete set null,
  cliente_id        uuid references public.clientes(id) on delete set null,
  destinatario      text not null,
  descripcion       text,
  datos             jsonb not null,      -- entrada del cotizador
  parametros_id     uuid not null references public.cotizador_parametros(id),
  resultado         jsonb not null,      -- desglose calculado
  total_mensual     numeric(16,2) not null,
  validez_dias      integer not null default 15,
  estado            text not null default 'borrador' check (estado in ('borrador','enviada','aceptada','rechazada')),
  creado_por        uuid references public.perfiles(id) default auth.uid(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (empresa_id, numero)
);

create trigger trg_cotizaciones_numero before insert on public.cotizaciones for each row execute function public.set_numero('cotizacion');
create trigger trg_cotizaciones_upd before update on public.cotizaciones for each row execute function public.set_updated_at();
create trigger trg_prospectos_upd before update on public.prospectos for each row execute function public.set_updated_at();
create trigger aud_cotizaciones after insert or update or delete on public.cotizaciones for each row execute function public.auditar('comercial');
create trigger aud_prospectos after insert or update or delete on public.prospectos for each row execute function public.auditar('comercial');
create trigger aud_cot_param after insert on public.cotizador_parametros for each row execute function public.auditar('comercial');

-- El prospecto ganado se convierte en cliente
create or replace function public.convertir_prospecto(p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v prospectos; v_cli uuid;
begin
  perform exigir_permiso('prospectos.gestionar');
  select * into v from prospectos where id = p_id and empresa_id = auth_empresa_id() for update;
  if not found then raise exception 'Prospecto inexistente'; end if;
  if v.cliente_id is not null then return v.cliente_id; end if;
  insert into clientes (empresa_id, nombre, contacto, email, telefono, notas)
  values (v.empresa_id, v.nombre, v.contacto, v.email, v.telefono, v.notas) returning id into v_cli;
  update prospectos set etapa = 'ganado', cliente_id = v_cli where id = p_id;
  update cotizaciones set cliente_id = v_cli where prospecto_id = p_id;
  return v_cli;
end $$;
grant execute on function public.convertir_prospecto(uuid) to authenticated;

select public._policies('cotizador_parametros', array['cotizador.usar','configuracion.gestionar'], array['cotizador.usar']);
select public._policies('cotizaciones', array['cotizador.usar','prospectos.gestionar','reportes.ver'], array['cotizador.usar']);
select public._policies('prospectos', array['prospectos.gestionar','cotizador.usar','reportes.ver'], array['prospectos.gestionar']);


-- #####################################################################
-- 0008_sistema.sql
-- #####################################################################
-- =====================================================================
-- Jornix · 0008 · Sistema: alta de empresa con roles de fábrica, storage, realtime, cron
-- =====================================================================

-- ---------------------------------------------------------------------
-- Roles por defecto (9). Espejo de lib/domain/permisos.ts → ROLES_POR_DEFECTO
-- ---------------------------------------------------------------------
create or replace function public.crear_roles_por_defecto(p_empresa uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  r record;
  v_rol uuid;
begin
  for r in select * from (values
    ('direccion', 'Dirección', 'panel', 'empresa', null::text[]),
    ('operaciones', 'Operaciones', 'panel', 'empresa', array[
      'panel.ver','mapa.ver','asistencia.ver','asistencia.corregir','turnos.ver','turnos.gestionar',
      'ausencias.ver','cobertura.asignar','licencias.aprobar','horas.ver','personal.ver',
      'pedidos.ver','pedidos.aprobar','stock.ver','checklists.gestionar','recorridos.gestionar',
      'reclamos.ver','reclamos.gestionar','reportes.ver']),
    ('administracion', 'Administración / RRHH', 'panel', 'empresa', array[
      'panel.ver','personal.ver','personal.gestionar','asistencia.ver','asistencia.corregir','horas.ver',
      'prenomina.ver','prenomina.generar','prenomina.validar','ausencias.ver','licencias.aprobar',
      'turnos.ver','compras.gestionar','stock.ver','reportes.ver']),
    ('deposito', 'Depósito / Pañol', 'panel', 'empresa', array[
      'panel.ver','catalogo.gestionar','stock.ver','stock.mover','pedidos.ver','pedidos.aprobar',
      'pedidos.entregar','compras.gestionar']),
    ('comercial', 'Comercial', 'panel', 'empresa', array[
      'panel.ver','clientes.gestionar','cotizador.usar','prospectos.gestionar','reportes.ver','reclamos.ver']),
    ('supervisor', 'Supervisor', 'campo', 'zona', array[
      'fichaje.marcar','turnos.ver','ausencias.ver','cobertura.asignar','asistencia.ver',
      'pedidos.crear','pedidos.ver','pedidos.aprobar','recorridos.gestionar','checklists.ejecutar',
      'licencias.solicitar','reclamos.ver']),
    ('encargado', 'Encargado', 'campo', 'propio', array[
      'fichaje.marcar','checklists.ejecutar','pedidos.crear','licencias.solicitar']),
    ('operario', 'Operario', 'campo', 'propio', array[
      'fichaje.marcar','checklists.ejecutar','pedidos.crear','licencias.solicitar']),
    ('cliente', 'Cliente', 'portal', 'propio', array['reclamos.ver'])
  ) as t(clave, nombre, superficie, alcance, perms)
  loop
    insert into roles (empresa_id, clave, nombre, superficie, alcance, sistema)
    values (p_empresa, r.clave, r.nombre, r.superficie, r.alcance, true)
    on conflict (empresa_id, clave) do update set nombre = excluded.nombre
    returning id into v_rol;

    insert into rol_permisos (rol_id, permiso)
    select v_rol, p.clave from permisos p
     where r.perms is null or p.clave = any(r.perms)
    on conflict do nothing;
  end loop;
end $$;
revoke all on function public.crear_roles_por_defecto(uuid) from public, anon, authenticated;

-- Alta de una empresa nueva con su usuario de Dirección (lo usa scripts/bootstrap.mjs con service role)
create or replace function public.crear_empresa(p_nombre text, p_user_id uuid, p_nombre_usuario text, p_email text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_emp uuid; v_rol uuid;
begin
  insert into empresas (nombre) values (p_nombre) returning id into v_emp;
  perform crear_roles_por_defecto(v_emp);
  select id into v_rol from roles where empresa_id = v_emp and clave = 'direccion';
  insert into perfiles (id, empresa_id, rol_id, nombre, email) values (p_user_id, v_emp, v_rol, p_nombre_usuario, p_email);
  insert into zonas (empresa_id, nombre) values (v_emp, 'General');
  insert into depositos (empresa_id, nombre, tipo) values (v_emp, 'Depósito central', 'central');
  insert into cotizador_parametros (empresa_id, valores, creado_por) values (v_emp, '{
    "salario_hora": 4000, "cargas_sociales_pct": 27, "aguinaldo_vacaciones_pct": 13.5,
    "art_seguros_pct": 8, "adicional_nocturno_pct": 20, "adicional_finde_pct": 50,
    "uniforme_persona_mes": 25000, "transporte_dia": 3000, "supervision_pct": 6,
    "estructura_pct": 10, "margen_pct": 20, "iva_pct": 21 }'::jsonb, p_user_id);
  return v_emp;
end $$;
revoke all on function public.crear_empresa(text, uuid, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Avisos de documentación por vencer (30, 7 y 0 días)
-- ---------------------------------------------------------------------
create or replace function public.avisar_documentos() returns integer
language plpgsql security definer set search_path = public as $$
declare d record; n int := 0;
begin
  for d in
    select doc.*, e.nombre || ' ' || e.apellido as persona, (doc.vence_el - current_date) as dias
      from empleado_documentos doc join empleados e on e.id = doc.empleado_id
     where doc.vence_el - current_date in (30, 7, 0) and e.estado <> 'baja'
  loop
    perform notificar(d.empresa_id, 'personal.ver', 'documento',
      case when d.dias = 0 then 'Vence hoy: ' else 'Vence en ' || d.dias || ' días: ' end || d.tipo,
      d.persona, '/panel/personal/' || d.empleado_id);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.avisar_documentos() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Storage: bucket privado por empresa ({empresa_id}/...), URLs firmadas de 1 h
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('evidencias', 'evidencias', false, 10485760)
on conflict (id) do nothing;

create policy evidencias_leer on storage.objects for select to authenticated
  using (bucket_id = 'evidencias' and (storage.foldername(name))[1] = auth_empresa_id()::text);
create policy evidencias_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'evidencias' and (storage.foldername(name))[1] = auth_empresa_id()::text);

-- ---------------------------------------------------------------------
-- Realtime (panel en vivo)
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.fichajes, public.faltas, public.pedidos,
      public.reclamos, public.notificaciones, public.turnos;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Tareas programadas (pg_cron). Requiere habilitar la extensión en el dashboard.
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('jornix-detectar-faltas', '*/5 * * * *', 'select public.detectar_faltas()');
    perform cron.schedule('jornix-avisar-documentos', '0 11 * * *', 'select public.avisar_documentos()');
  end if;
exception when others then
  raise notice 'pg_cron no disponible: %', sqlerrm;
end $$;


-- #####################################################################
-- 0009_permisos.sql
-- #####################################################################
-- =====================================================================
-- Jornix · 0009 · Catálogo de permisos (37). Espejo de lib/domain/permisos.ts
-- Debe ejecutarse antes de crear empresas (crear_roles_por_defecto los asigna).
-- =====================================================================
insert into public.permisos (clave, modulo, descripcion) values
  ('panel.ver', 'panel', 'Ver el panel de dirección'),
  ('mapa.ver', 'panel', 'Ver el mapa en vivo'),
  ('fichaje.marcar', 'asistencia', 'Fichar entrada, salida y pausas'),
  ('asistencia.ver', 'asistencia', 'Ver asistencia y fichajes'),
  ('asistencia.corregir', 'asistencia', 'Corregir fichajes con motivo'),
  ('turnos.ver', 'turnos', 'Ver turnos'),
  ('turnos.gestionar', 'turnos', 'Crear y modificar turnos'),
  ('ausencias.ver', 'ausencias', 'Ver faltas y licencias'),
  ('cobertura.asignar', 'ausencias', 'Asignar cubrefaltas'),
  ('licencias.solicitar', 'ausencias', 'Solicitar licencias'),
  ('licencias.aprobar', 'ausencias', 'Aprobar o rechazar licencias'),
  ('horas.ver', 'horas', 'Ver horas trabajadas'),
  ('prenomina.ver', 'prenomina', 'Ver prenóminas'),
  ('prenomina.generar', 'prenomina', 'Generar y ajustar prenóminas'),
  ('prenomina.validar', 'prenomina', 'Validar (congelar) prenóminas'),
  ('personal.ver', 'personal', 'Ver legajos'),
  ('personal.gestionar', 'personal', 'Alta y edición de personal'),
  ('pedidos.crear', 'pedidos', 'Pedir materiales'),
  ('pedidos.ver', 'pedidos', 'Ver pedidos'),
  ('pedidos.aprobar', 'pedidos', 'Aprobar o rechazar pedidos'),
  ('pedidos.entregar', 'pedidos', 'Entregar pedidos con remito'),
  ('stock.ver', 'stock', 'Ver stock y depósitos'),
  ('stock.mover', 'stock', 'Registrar movimientos de stock'),
  ('catalogo.gestionar', 'stock', 'Gestionar catálogo y depósitos'),
  ('compras.gestionar', 'compras', 'Proveedores, órdenes y recepciones'),
  ('checklists.ejecutar', 'calidad', 'Completar checklists'),
  ('checklists.gestionar', 'calidad', 'Gestionar plantillas de checklist'),
  ('recorridos.gestionar', 'calidad', 'Realizar recorridos de supervisión'),
  ('reclamos.ver', 'calidad', 'Ver reclamos'),
  ('reclamos.gestionar', 'calidad', 'Atender reclamos'),
  ('clientes.gestionar', 'comercial', 'Clientes, sitios y geocercas'),
  ('cotizador.usar', 'comercial', 'Cotizar y emitir propuestas'),
  ('prospectos.gestionar', 'comercial', 'Gestionar prospectos (CRM)'),
  ('reportes.ver', 'administracion', 'Ver y exportar reportes'),
  ('usuarios.gestionar', 'administracion', 'Usuarios, roles y permisos'),
  ('auditoria.ver', 'administracion', 'Ver la auditoría'),
  ('configuracion.gestionar', 'administracion', 'Configuración de la empresa')
on conflict (clave) do update set modulo = excluded.modulo, descripcion = excluded.descripcion;


-- #####################################################################
-- 0010_fix_rls_sitios.sql
-- #####################################################################
-- =====================================================================
-- Jornix · 0010 · Corrige la recursión infinita en la RLS de sitios
-- ---------------------------------------------------------------------
-- El filtro por zona que arma _policies() consultaba public.sitios desde
-- la propia política de sitios ("infinite recursion detected in policy for
-- relation sitios"). Ahora la zona del sitio se lee con una función
-- security definer, que no vuelve a pasar por la RLS.
-- Se recrean las políticas de todas las tablas filtradas por sitio.
-- =====================================================================

create or replace function public.sitio_en_alcance(p_sitio uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case auth_alcance()
    when 'empresa' then true
    when 'zona' then exists (
      select 1 from sitios s join perfil_zonas pz on pz.zona_id = s.zona_id
       where s.id = p_sitio and pz.perfil_id = auth.uid())
    else false end
$$;
revoke all on function public.sitio_en_alcance(uuid) from public, anon;
grant execute on function public.sitio_en_alcance(uuid) to authenticated;

create or replace function public._policies(t text, leer text[], escribir text[], col_sitio text default null)
returns void language plpgsql as $$
declare v_scope text := '';
begin
  if col_sitio is not null then
    v_scope := format(' and (auth_alcance() = ''empresa'' or sitio_en_alcance(%I.%I))', t, col_sitio);
  end if;
  execute format('alter table public.%I enable row level security', t);
  execute format('drop policy if exists %I on public.%I', t || '_leer', t);
  execute format('create policy %I on public.%I for select to authenticated using (empresa_id = auth_empresa_id() and tiene_algun_permiso(%L::text[])%s)',
                 t || '_leer', t, leer, v_scope);
  if escribir is not null then
    execute format('drop policy if exists %I on public.%I', t || '_escribir', t);
    execute format('create policy %I on public.%I for all to authenticated using (empresa_id = auth_empresa_id() and tiene_algun_permiso(%L::text[])%s) with check (empresa_id = auth_empresa_id() and tiene_algun_permiso(%L::text[]))',
                   t || '_escribir', t, escribir, v_scope, escribir);
  end if;
end $$;
revoke all on function public._policies(text, text[], text[], text) from public;

-- Mismos permisos que en 0002–0006; sólo cambia el filtro por zona
select public._policies('sitios',
  array['clientes.gestionar','turnos.ver','asistencia.ver','mapa.ver','reclamos.ver','pedidos.ver','stock.ver','checklists.gestionar','recorridos.gestionar','reportes.ver','panel.ver'],
  array['clientes.gestionar'], 'id');
select public._policies('turnos',
  array['turnos.ver','turnos.gestionar','asistencia.ver','ausencias.ver','mapa.ver','horas.ver','prenomina.ver','panel.ver','reportes.ver'],
  array['turnos.gestionar'], 'sitio_id');
select public._policies('fichajes',
  array['asistencia.ver','mapa.ver','horas.ver','prenomina.ver','panel.ver','reportes.ver'],
  null, 'sitio_id');
select public._policies('faltas',
  array['ausencias.ver','cobertura.asignar','panel.ver','prenomina.ver','reportes.ver'],
  array['cobertura.asignar'], 'sitio_id');
select public._policies('novedades',
  array['asistencia.ver','panel.ver','recorridos.gestionar'],
  array['asistencia.ver'], 'sitio_id');
select public._policies('pedidos', array['pedidos.ver','pedidos.aprobar','pedidos.entregar','panel.ver'], null, 'sitio_id');
select public._policies('checklist_ejecuciones', array['checklists.gestionar','reportes.ver','panel.ver'], null, 'sitio_id');
select public._policies('recorridos', array['recorridos.gestionar','reportes.ver','panel.ver'], array['recorridos.gestionar'], 'sitio_id');
select public._policies('reclamos', array['reclamos.ver','reclamos.gestionar','panel.ver','reportes.ver'], array['reclamos.gestionar'], 'sitio_id');


-- #####################################################################
-- 0011_usuarios.sql
-- #####################################################################
-- =====================================================================
-- 0011 · Alta de usuarios robusta
-- Busca un usuario de Auth por email para que el panel pueda:
--   * recuperar usuarios "huérfanos" (creados en Auth cuando falló el alta del
--     perfil), que antes bloqueaban para siempre ese email o celular;
--   * avisar con un mensaje claro si el email/celular ya está en uso.
-- Sólo la usa el service role (lib/usuarios.ts); nunca un usuario logueado.
-- =====================================================================

create or replace function public.usuario_auth_por_email(p_email text)
returns table (id uuid, perfil_empresa_id uuid, perfil_empleado_id uuid, perfil_nombre text)
language sql stable security definer set search_path = public, auth as $$
  select u.id, p.empresa_id, p.empleado_id, p.nombre
    from auth.users u
    left join public.perfiles p on p.id = u.id
   where lower(u.email) = lower(trim(p_email))
   limit 1
$$;
revoke all on function public.usuario_auth_por_email(text) from public, anon, authenticated;
grant execute on function public.usuario_auth_por_email(text) to service_role;


-- #####################################################################
-- 0012_fichaje_qr.sql
-- #####################################################################
-- =====================================================================
-- 0012 · Fichaje con QR del sitio, selfie por momento, sin señal a revisión
--
--   Entrada : QR del sitio + GPS + selfie
--   Salida  : QR del sitio + GPS (sin selfie)
--   Pausas  : un botón (sin QR, sin selfie, sin geocerca)
--   Sin señal: se acepta, queda OBSERVADO y suma horas hasta que la oficina
--              lo valide o lo rechace (revisar_fichaje).
--
-- Configuración nueva en empresas.config:
--   exigir_qr   boolean  entrada/salida sin QR quedan observadas ("sin_qr")
--   selfie_modo text     'entrada' | 'todos' | 'nunca'
-- =====================================================================

-- Valores por defecto para empresas nuevas
alter table public.empresas alter column config set default '{
    "tolerancia_min": 5,
    "jornada_normal_min": 480,
    "nocturna_inicio": "21:00",
    "nocturna_fin": "06:00",
    "ventana_sin_senal_h": 72,
    "ventana_cobertura_min": 60,
    "exigir_geocerca": true,
    "exigir_selfie": true,
    "selfie_modo": "entrada",
    "exigir_qr": false,
    "permitir_fuera_geocerca": false,
    "precision_max_m": 100,
    "stock_permite_negativo": false,
    "periodo_liquidacion": "quincenal",
    "recargo_extra_pct": 50,
    "recargo_nocturno_pct": 20,
    "recargo_feriado_pct": 100,
    "reclamos_limite_hora": 10
  }'::jsonb;

-- Empresas existentes: selfie sólo en la entrada (si exigían selfie) y QR apagado
-- hasta que peguen los QR en los sitios.
update public.empresas
   set config = config
     || jsonb_build_object('selfie_modo', case when coalesce((config->>'exigir_selfie')::boolean, true) then 'entrada' else 'nunca' end)
     || jsonb_build_object('exigir_qr', coalesce((config->>'exigir_qr')::boolean, false))
 where not (config ? 'selfie_modo');

alter table public.fichajes add column if not exists con_qr boolean not null default false;

-- ---------------------------------------------------------------------
-- registrar_fichaje (nueva firma: + p_qr_token)
-- ---------------------------------------------------------------------
drop function if exists public.registrar_fichaje(text, double precision, double precision, double precision, text, timestamptz, boolean, text);

create or replace function public.registrar_fichaje(
  p_tipo              text,
  p_lat               double precision,
  p_lng               double precision,
  p_precision         double precision,
  p_selfie_path       text,
  p_hora_dispositivo  timestamptz default null,
  p_sin_senal         boolean default false,
  p_id_local          text default null,
  p_qr_token          text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_perfil     perfiles;
  v_cfg        jsonb;
  v_emp        empleados;
  v_hora       timestamptz := now();
  v_turno      turnos;
  v_sitio      sitios;
  v_sitio_qr   sitios;
  v_dist       double precision;
  v_dentro     boolean;
  v_estado     text := 'valido';
  v_motivos    text[] := '{}';
  v_ultimo     text;
  v_ultimo_sit uuid;
  v_id         uuid;
  v_es_pausa   boolean := p_tipo in ('pausa_inicio','pausa_fin');
  v_sin_senal  boolean := coalesce(p_sin_senal, false);
  v_selfie     text := nullif(trim(p_selfie_path), '');
  v_modo       text;
  v_pide_selfie boolean;
begin
  if p_tipo not in ('entrada','salida','pausa_inicio','pausa_fin') then
    raise exception 'Tipo de fichaje inválido';
  end if;

  select * into v_perfil from perfiles where id = auth.uid() and activo;
  if not found then
    return jsonb_build_object('estado','rechazado','motivos',array['sin_usuario']);
  end if;
  if not tiene_permiso('fichaje.marcar') then
    return jsonb_build_object('estado','rechazado','motivos',array['sin_permiso']);
  end if;
  if v_perfil.empleado_id is null then
    return jsonb_build_object('estado','rechazado','motivos',array['sin_legajo']);
  end if;

  -- Idempotencia: la cola sin conexión puede reenviar
  if p_id_local is not null then
    select id into v_id from fichajes where empresa_id = v_perfil.empresa_id and id_local = p_id_local;
    if found then
      return jsonb_build_object('id', v_id, 'estado', 'duplicado', 'motivos', '{}'::text[]);
    end if;
  end if;

  select config into v_cfg from empresas where id = v_perfil.empresa_id;
  select * into v_emp from empleados where id = v_perfil.empleado_id and estado <> 'baja';
  if not found then
    return jsonb_build_object('estado','rechazado','motivos',array['sin_legajo']);
  end if;

  -- Hora: la pone el servidor salvo fichaje sin señal dentro de la ventana
  if v_sin_senal then
    v_motivos := v_motivos || 'sin_senal'::text;
    if p_hora_dispositivo is not null then
      if p_hora_dispositivo < now() - make_interval(hours => coalesce((v_cfg->>'ventana_sin_senal_h')::int, 72))
         or p_hora_dispositivo > now() + interval '5 minutes' then
        v_estado := 'rechazado';
        v_motivos := v_motivos || 'sin_senal_fuera_de_ventana'::text;
      end if;
      v_hora := least(p_hora_dispositivo, now());
    end if;
  end if;

  -- QR del sitio
  if p_qr_token is not null and not v_es_pausa then
    select * into v_sitio_qr from sitios
     where qr_token = p_qr_token and empresa_id = v_emp.empresa_id and activo;
    if not found then
      v_estado := 'rechazado';
      v_motivos := v_motivos || 'qr_invalido'::text;
    end if;
  end if;

  -- Último fichaje vigente de las últimas 18 h (secuencia y sitio de las pausas)
  select f.tipo, f.sitio_id into v_ultimo, v_ultimo_sit from fichajes f
   where f.empleado_id = v_emp.id and f.estado <> 'rechazado'
     and f.hora > v_hora - interval '18 hours' and f.hora <= v_hora
     and not exists (select 1 from fichajes c where c.corrige_id = f.id)
   order by f.hora desc limit 1;

  -- Turno del momento: desde 2 h antes del inicio hasta 4 h después del fin
  if v_sitio_qr.id is not null then
    -- Con QR: el sitio es el del QR; se busca el turno en ese sitio
    v_sitio := v_sitio_qr;
    select * into v_turno from turnos
     where empleado_id = v_emp.id and sitio_id = v_sitio_qr.id and estado not in ('cancelado','licencia')
       and v_hora between inicio - interval '2 hours' and fin + interval '4 hours'
     order by abs(extract(epoch from (inicio - v_hora))) limit 1;
    if v_turno.id is null and exists (
      select 1 from turnos where empleado_id = v_emp.id and estado not in ('cancelado','licencia')
         and v_hora between inicio - interval '2 hours' and fin + interval '4 hours') then
      if v_estado = 'valido' then v_estado := 'observado'; end if;
      v_motivos := v_motivos || 'qr_otro_sitio'::text;
    end if;
  else
    select * into v_turno from turnos
     where empleado_id = v_emp.id and estado not in ('cancelado','licencia')
       and v_hora between inicio - interval '2 hours' and fin + interval '4 hours'
     order by abs(extract(epoch from (inicio - v_hora))) limit 1;
    if v_turno.id is not null then
      select * into v_sitio from sitios where id = v_turno.sitio_id;
    elsif v_es_pausa and v_ultimo_sit is not null then
      select * into v_sitio from sitios where id = v_ultimo_sit;
    elsif p_lat is not null then
      -- Sin turno: sitio habilitado más cercano (o el más cercano de la empresa)
      select s.* into v_sitio from sitios s
       where s.empresa_id = v_emp.empresa_id and s.activo
         and (not exists (select 1 from empleado_sitios es where es.empleado_id = v_emp.id)
              or exists (select 1 from empleado_sitios es where es.empleado_id = v_emp.id and es.sitio_id = s.id))
       order by distancia_m(p_lat, p_lng, s.lat, s.lng) limit 1;
    end if;
    -- Entrada/salida sin QR cuando la empresa lo pide: queda para revisión
    if not v_es_pausa and coalesce((v_cfg->>'exigir_qr')::boolean, false) then
      if v_estado = 'valido' then v_estado := 'observado'; end if;
      v_motivos := v_motivos || 'sin_qr'::text;
    end if;
  end if;

  -- Geocerca (las pausas no la exigen: sólo se registra la ubicación si la hay)
  if p_lat is not null and p_lng is not null and v_sitio.id is not null then
    v_dist := distancia_m(p_lat, p_lng, v_sitio.lat, v_sitio.lng);
  end if;
  if not v_es_pausa then
    if v_sitio.id is null then
      v_estado := 'rechazado';
      v_motivos := v_motivos || 'sin_sitio'::text;
    elsif p_lat is null or p_lng is null then
      if coalesce((v_cfg->>'exigir_geocerca')::boolean, true) then
        -- Sin señal se acepta para revisión; con señal se rechaza
        if v_sin_senal then
          if v_estado = 'valido' then v_estado := 'observado'; end if;
        else
          v_estado := 'rechazado';
        end if;
        v_motivos := v_motivos || 'sin_ubicacion'::text;
      end if;
    else
      if v_sitio.poligono is not null and jsonb_array_length(v_sitio.poligono) >= 3 then
        v_dentro := punto_en_poligono(p_lat, p_lng, v_sitio.poligono);
      else
        v_dentro := v_dist <= v_sitio.radio_m;
      end if;
      if not v_dentro and coalesce((v_cfg->>'exigir_geocerca')::boolean, true) then
        if v_sin_senal or coalesce((v_cfg->>'permitir_fuera_geocerca')::boolean, false) then
          if v_estado = 'valido' then v_estado := 'observado'; end if;
        else
          v_estado := 'rechazado';
        end if;
        v_motivos := v_motivos || 'fuera_geocerca'::text;
      end if;
      if p_precision is not null and p_precision > coalesce((v_cfg->>'precision_max_m')::numeric, 100) then
        if v_estado = 'valido' then v_estado := 'observado'; end if;
        v_motivos := v_motivos || 'gps_impreciso'::text;
      end if;
    end if;
  end if;

  -- Selfie: sólo se acepta una foto realmente subida a la carpeta de la empresa
  if v_selfie is not null and (
       v_selfie not like v_emp.empresa_id::text || '/selfies/%'
       or not exists (select 1 from storage.objects o where o.bucket_id = 'evidencias' and o.name = v_selfie)) then
    v_selfie := null;
    v_motivos := v_motivos || 'selfie_invalida'::text;
  end if;
  v_modo := coalesce(v_cfg->>'selfie_modo',
                     case when coalesce((v_cfg->>'exigir_selfie')::boolean, true) then 'entrada' else 'nunca' end);
  v_pide_selfie := v_modo = 'todos' and not v_es_pausa or v_modo = 'entrada' and p_tipo = 'entrada';
  if v_selfie is null and v_pide_selfie then
    v_estado := 'rechazado';
    v_motivos := v_motivos || 'sin_selfie'::text;
  end if;

  -- Secuencia lógica
  if v_estado <> 'rechazado' then
    if (p_tipo = 'entrada' and v_ultimo in ('entrada','pausa_inicio','pausa_fin')) then
      v_estado := 'observado'; v_motivos := v_motivos || 'entrada_sobre_entrada'::text;
    elsif (p_tipo = 'salida' and (v_ultimo is null or v_ultimo = 'salida')) then
      v_estado := 'observado'; v_motivos := v_motivos || 'salida_sin_entrada'::text;
    elsif (p_tipo = 'pausa_inicio' and (v_ultimo is null or v_ultimo in ('salida','pausa_inicio'))) then
      v_estado := 'observado'; v_motivos := v_motivos || 'secuencia_invalida'::text;
    elsif (p_tipo = 'pausa_fin' and v_ultimo is distinct from 'pausa_inicio') then
      v_estado := 'observado'; v_motivos := v_motivos || 'secuencia_invalida'::text;
    end if;
  end if;

  -- Sin señal nunca queda "válido" de entrada: lo revisa la oficina
  if v_sin_senal and v_estado = 'valido' then v_estado := 'observado'; end if;

  insert into fichajes (empresa_id, empleado_id, turno_id, sitio_id, tipo, hora, hora_dispositivo,
                        sin_senal, lat, lng, precision_m, distancia_m, selfie_path, estado, motivos,
                        autor_id, id_local, con_qr)
  values (v_emp.empresa_id, v_emp.id, v_turno.id, v_sitio.id, p_tipo, v_hora, p_hora_dispositivo,
          v_sin_senal, p_lat, p_lng, p_precision, round(v_dist::numeric, 1), v_selfie,
          v_estado, v_motivos, v_perfil.id, p_id_local, v_sitio_qr.id is not null)
  returning id into v_id;

  -- Estado del turno
  if v_estado <> 'rechazado' and v_turno.id is not null then
    if p_tipo = 'entrada' and v_turno.estado in ('planificado','ausente') then
      update turnos set estado = 'en_curso' where id = v_turno.id;
      update faltas set estado = 'justificada', resuelta_en = now()
       where turno_id = v_turno.id and estado = 'abierta' and motivo = 'sin_entrada';
    elsif p_tipo = 'salida' then
      update turnos set estado = 'completado' where id = v_turno.id;
    end if;
  end if;

  return jsonb_build_object(
    'id', v_id, 'estado', v_estado, 'motivos', v_motivos,
    'distancia_m', round(v_dist::numeric, 0), 'radio_m', v_sitio.radio_m,
    'sitio', v_sitio.nombre, 'hora', v_hora, 'turno_id', v_turno.id, 'con_qr', v_sitio_qr.id is not null);
end $$;
grant execute on function public.registrar_fichaje(text, double precision, double precision, double precision, text, timestamptz, boolean, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- revisar_fichaje: la oficina valida o rechaza un fichaje observado.
-- El original no se toca (es inmutable): se agrega un registro que lo
-- reemplaza, con la misma hora, sitio, ubicación y selfie.
--   validar  → registro 'valido'    (sigue sumando horas)
--   rechazar → registro 'rechazado' (deja de sumar horas)
-- ---------------------------------------------------------------------
create or replace function public.revisar_fichaje(p_fichaje uuid, p_validar boolean, p_nota text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_f fichajes; v_id uuid; v_nota text := nullif(trim(p_nota), '');
begin
  perform exigir_permiso('asistencia.corregir');
  select * into v_f from fichajes where id = p_fichaje and empresa_id = auth_empresa_id();
  if not found then raise exception 'Fichaje inexistente'; end if;
  if v_f.estado <> 'observado' then raise exception 'Sólo se revisan fichajes observados'; end if;
  if exists (select 1 from fichajes c where c.corrige_id = v_f.id) then
    raise exception 'Ese fichaje ya fue revisado o corregido';
  end if;
  if not p_validar and v_nota is null then raise exception 'Indicá el motivo del rechazo'; end if;

  insert into fichajes (empresa_id, empleado_id, turno_id, sitio_id, tipo, hora, hora_dispositivo, sin_senal,
                        lat, lng, precision_m, distancia_m, selfie_path, estado, motivos,
                        corrige_id, motivo_correccion, autor_id, con_qr)
  values (v_f.empresa_id, v_f.empleado_id, v_f.turno_id, v_f.sitio_id, v_f.tipo, v_f.hora, v_f.hora_dispositivo, v_f.sin_senal,
          v_f.lat, v_f.lng, v_f.precision_m, v_f.distancia_m, v_f.selfie_path,
          case when p_validar then 'valido' else 'rechazado' end,
          array[case when p_validar then 'revision_aprobada' else 'revision_rechazada' end],
          v_f.id,
          case when p_validar then 'Validado por la oficina' else 'Rechazado por la oficina' end
            || coalesce(': ' || v_nota, ''),
          auth.uid(), v_f.con_qr)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.revisar_fichaje(uuid, boolean, text) from public, anon;
grant execute on function public.revisar_fichaje(uuid, boolean, text) to authenticated;


-- #####################################################################
-- 0013_codigo_sitio.sql
-- #####################################################################
-- =====================================================================
-- 0013 · Código corto por sitio para identificar cada QR impreso
-- Formato automático: 3 letras de la zona (sin la palabra "Zona") + número correlativo de la empresa
--   (ej.: CEN-001, SUR-004; sin zona: SIT-002). Se puede editar a mano.
-- =====================================================================

alter table public.sitios add column if not exists codigo text;

create or replace function public.set_codigo_sitio() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_pref text;
begin
  if new.codigo is null or trim(new.codigo) = '' then
    select upper(left(regexp_replace(translate(regexp_replace(z.nombre, '^\s*zona\s+', '', 'i'), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun'), '[^A-Za-z]', '', 'g'), 3))
      into v_pref from zonas z where z.id = new.zona_id;
    new.codigo := coalesce(nullif(v_pref, ''), 'SIT') || '-' || lpad(siguiente_numero(new.empresa_id, 'sitio')::text, 3, '0');
  else
    new.codigo := upper(regexp_replace(trim(new.codigo), '\s+', '-', 'g'));
  end if;
  return new;
end $$;

drop trigger if exists trg_sitios_codigo on public.sitios;
create trigger trg_sitios_codigo before insert or update of codigo on public.sitios
  for each row execute function public.set_codigo_sitio();

-- Sitios existentes: en orden de alta
do $$
declare r record;
begin
  for r in select id from public.sitios where codigo is null order by empresa_id, created_at, nombre loop
    update public.sitios set codigo = null where id = r.id;
  end loop;
end $$;

alter table public.sitios alter column codigo set not null;
create unique index if not exists sitios_empresa_codigo on public.sitios (empresa_id, codigo);

-- El formulario público del QR muestra también el código
drop function if exists public.sitio_por_qr(text);
create function public.sitio_por_qr(p_token text)
returns table (sitio text, empresa text, codigo text)
language sql stable security definer set search_path = public as $$
  select s.nombre, e.nombre, s.codigo from sitios s join empresas e on e.id = s.empresa_id
   where s.qr_token = p_token and s.activo and e.activa
$$;
grant execute on function public.sitio_por_qr(text) to anon, authenticated;


-- #####################################################################
-- 0014_seguridad.sql
-- #####################################################################
-- =====================================================================
-- 0014 · Endurecimiento de seguridad (auditoría)
--  1. Funciones: nadie sin login ejecuta nada salvo el QR público;
--     notificar() y siguiente_numero() pasan a ser internas.
--  2. Tablas: sin TRUNCATE/TRIGGER/REFERENCES para anon y authenticated.
--  3. Referencias entre empresas: toda clave foránea debe apuntar a la
--     misma empresa (evita "tomar prestado" un empleado, rol o cliente ajeno).
--  4. Notificaciones: el usuario sólo puede marcarlas como leídas.
--  5. Storage: cada usuario ve sus archivos; el resto sólo personal de oficina
--     con un permiso que los muestra (los clientes del portal, nunca).
--  6. Reclamo público por QR: la foto debe estar en la carpeta de reclamos
--     de esa empresa y los textos tienen largo máximo.
--  7. Tabla de intentos de ingreso para limitar la fuerza bruta.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Permisos de ejecución de funciones
-- ---------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;

-- Internas: sólo las usan otras funciones/triggers (que corren como dueño)
revoke execute on function public.notificar(uuid, text, text, text, text, text, uuid) from authenticated;
revoke execute on function public.siguiente_numero(uuid, text) from authenticated;
revoke execute on function public.crear_empresa(text, uuid, text, text) from authenticated;
revoke execute on function public.crear_roles_por_defecto(uuid) from authenticated;
revoke execute on function public.detectar_faltas() from authenticated;
revoke execute on function public.avisar_documentos() from authenticated;
revoke execute on function public.usuario_auth_por_email(text) from authenticated;
revoke execute on function public._policies(text, text[], text[], text) from authenticated, service_role;

-- Únicas funciones públicas (formulario del QR pegado en el sitio)
grant execute on function public.sitio_por_qr(text) to anon;
grant execute on function public.crear_reclamo_publico(text, text, text, text, text, text, text) to anon;

-- Funciones que se creen en el futuro: no quedan abiertas a anon
alter default privileges in schema public revoke execute on functions from public, anon;

-- ---------------------------------------------------------------------
-- 2. Privilegios de tabla innecesarios (TRUNCATE saltea RLS)
-- ---------------------------------------------------------------------
revoke truncate, trigger, references on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke truncate, trigger, references on tables from anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. Referencias siempre dentro de la misma empresa
-- ---------------------------------------------------------------------
create or replace function public._fk_misma_empresa() returns trigger
language plpgsql security definer set search_path = public as $$
declare i int; v_col text; v_tabla text; v_id uuid; v_ok boolean;
begin
  for i in 0 .. (tg_nargs / 2) - 1 loop
    v_col := tg_argv[i * 2];
    v_tabla := tg_argv[i * 2 + 1];
    execute format('select ($1).%I::uuid', v_col) using new into v_id;
    if v_id is not null then
      execute format('select exists (select 1 from public.%I where id = $1 and empresa_id = $2)', v_tabla)
        using v_id, new.empresa_id into v_ok;
      if not v_ok then
        raise exception 'Referencia inválida: % no pertenece a esta empresa', v_col using errcode = '42501';
      end if;
    end if;
  end loop;
  return new;
end $$;
revoke execute on function public._fk_misma_empresa() from public, anon, authenticated;

-- Un trigger por tabla con todas sus claves foráneas hacia tablas con empresa_id
do $$
declare t record; v_args text;
begin
  for t in
    select c.conrelid::regclass as tabla, c.conrelid as oid_tabla,
           string_agg(format('%L, %L', a.attname, rt.relname), ', ' order by a.attname) as args
      from pg_constraint c
      join pg_class ct on ct.oid = c.conrelid
      join pg_namespace n on n.oid = ct.relnamespace and n.nspname = 'public'
      join pg_class rt on rt.oid = c.confrelid
      join pg_namespace rn on rn.oid = rt.relnamespace and rn.nspname = 'public'
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      join pg_attribute ra on ra.attrelid = c.confrelid and ra.attnum = c.confkey[1] and ra.attname = 'id'
     where c.contype = 'f' and array_length(c.conkey, 1) = 1
       and exists (select 1 from pg_attribute x where x.attrelid = c.conrelid and x.attname = 'empresa_id' and not x.attisdropped)
       and exists (select 1 from pg_attribute x where x.attrelid = c.confrelid and x.attname = 'empresa_id' and not x.attisdropped)
       and a.attname <> 'empresa_id'
     group by c.conrelid
  loop
    v_args := t.args;
    -- perfiles: empleado_id y cliente_id no son FK pero definen la identidad del usuario
    if t.tabla = 'public.perfiles'::regclass then
      v_args := v_args || ', ''empleado_id'', ''empleados'', ''cliente_id'', ''clientes''';
    end if;
    execute format('drop trigger if exists trg_fk_misma_empresa on %s', t.tabla);
    execute format('create trigger trg_fk_misma_empresa before insert or update on %s
                    for each row execute function public._fk_misma_empresa(%s)', t.tabla, v_args);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 4. Notificaciones: sólo se puede cambiar "leida"
-- ---------------------------------------------------------------------
revoke insert, update, delete on public.notificaciones from anon, authenticated;
grant update (leida) on public.notificaciones to authenticated;

-- ---------------------------------------------------------------------
-- 5. Storage: lectura de evidencias
-- ---------------------------------------------------------------------
drop policy if exists evidencias_leer on storage.objects;
create policy evidencias_leer on storage.objects for select to authenticated
  using (
    bucket_id = 'evidencias'
    and (storage.foldername(name))[1] = auth_empresa_id()::text
    and (
      owner = auth.uid()
      or auth_cliente_id() is null and tiene_algun_permiso(array[
        'asistencia.ver', 'ausencias.ver', 'licencias.aprobar', 'personal.ver',
        'checklists.gestionar', 'reportes.ver', 'pedidos.ver', 'pedidos.entregar',
        'reclamos.ver', 'reclamos.gestionar', 'recorridos.gestionar', 'mapa.ver'])
    )
  );

-- ---------------------------------------------------------------------
-- 6. Reclamo público por QR
-- ---------------------------------------------------------------------
create or replace function public.crear_reclamo_publico(p_token text, p_descripcion text, p_ubicacion text,
  p_urgencia text, p_foto_path text default null, p_contacto_nombre text default null,
  p_contacto_telefono text default null) returns integer
language plpgsql security definer set search_path = public as $$
declare s sitios; v_num integer; v_recientes int;
begin
  select * into s from sitios where qr_token = p_token and activo;
  if not found then raise exception 'Código QR inválido'; end if;
  if coalesce(length(trim(p_descripcion)),0) < 5 then raise exception 'Describa qué pasó'; end if;
  if length(p_descripcion) > 2000 then raise exception 'Descripción demasiado larga'; end if;
  if length(coalesce(p_ubicacion, '')) > 200 or length(coalesce(p_contacto_nombre, '')) > 120
     or length(coalesce(p_contacto_telefono, '')) > 40 then
    raise exception 'Datos demasiado largos';
  end if;
  if p_foto_path is not null and (p_foto_path !~ ('^' || s.empresa_id::text || '/reclamos/[0-9a-f-]{36}\.[a-z0-9]{2,5}$')) then
    raise exception 'Foto inválida';
  end if;

  select count(*) into v_recientes from reclamos
   where sitio_id = s.id and origen = 'qr' and created_at > now() - interval '1 hour';
  if v_recientes >= s.reclamos_limite_hora then
    raise exception 'Se alcanzó el límite de reclamos de este sitio. Intente más tarde.';
  end if;

  insert into reclamos (empresa_id, sitio_id, cliente_id, origen, descripcion, ubicacion, urgencia,
                        foto_path, contacto_nombre, contacto_telefono)
  values (s.empresa_id, s.id, s.cliente_id, 'qr', trim(p_descripcion), nullif(trim(p_ubicacion), ''),
          case when p_urgencia in ('baja','media','alta') then p_urgencia else 'media' end,
          p_foto_path, nullif(trim(p_contacto_nombre), ''), nullif(trim(p_contacto_telefono), ''))
  returning numero into v_num;
  return v_num;
end $$;
revoke execute on function public.crear_reclamo_publico(text, text, text, text, text, text, text) from public;
grant execute on function public.crear_reclamo_publico(text, text, text, text, text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 7. Intentos de ingreso (sólo el servidor, con service role)
-- ---------------------------------------------------------------------
create table if not exists public.intentos_acceso (
  id      bigint generated always as identity primary key,
  clave   text not null,              -- 'cel:<número>' o 'ip:<dirección>' o 'mail:<email>'
  creado  timestamptz not null default now()
);
create index if not exists intentos_acceso_clave on public.intentos_acceso (clave, creado desc);
alter table public.intentos_acceso enable row level security;
revoke all on public.intentos_acceso from anon, authenticated;

-- Limpieza diaria de intentos viejos (si pg_cron está disponible)
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('jornix-limpiar-intentos', '17 4 * * *',
      $q$delete from public.intentos_acceso where creado < now() - interval '2 days'$q$);
  end if;
exception when others then null;
end $$;


-- #####################################################################
-- 0015_recibos.sql
-- #####################################################################
-- =====================================================================
-- Jornix · 0015 · Recibos con firma del empleado y aprobación de RRHH
--
-- Circuito: prenómina validada → RRHH prepara los recibos (foto inmutable de la
-- liquidación), adjunta el PDF del recibo legal → publica → el empleado lo ve y lo
-- firma conforme o en disconformidad (firma + PIN) → RRHH aprueba o reemite.
-- Ninguna escritura directa: todo pasa por funciones que verifican permiso y dueño.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Permisos (37 → 39)
-- ---------------------------------------------------------------------
insert into public.permisos (clave, modulo, descripcion) values
  ('recibos.firmar', 'prenomina', 'Ver y firmar sus propios recibos'),
  ('recibos.gestionar', 'prenomina', 'Publicar recibos y aprobar firmas')
on conflict (clave) do update set modulo = excluded.modulo, descripcion = excluded.descripcion;

-- Roles de sistema que ya existen (empresas creadas antes de esta migración)
insert into public.rol_permisos (rol_id, permiso)
select r.id, x.permiso
  from public.roles r
  join (values ('direccion', 'recibos.gestionar'), ('direccion', 'recibos.firmar'),
               ('administracion', 'recibos.gestionar'),
               ('supervisor', 'recibos.firmar'), ('encargado', 'recibos.firmar'), ('operario', 'recibos.firmar')
       ) as x(rol, permiso) on x.rol = r.clave
 where r.sistema
on conflict do nothing;

-- Empresas nuevas
create or replace function public.crear_roles_por_defecto(p_empresa uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  r record;
  v_rol uuid;
begin
  for r in select * from (values
    ('direccion', 'Dirección', 'panel', 'empresa', null::text[]),
    ('operaciones', 'Operaciones', 'panel', 'empresa', array[
      'panel.ver','mapa.ver','asistencia.ver','asistencia.corregir','turnos.ver','turnos.gestionar',
      'ausencias.ver','cobertura.asignar','licencias.aprobar','horas.ver','personal.ver',
      'pedidos.ver','pedidos.aprobar','stock.ver','checklists.gestionar','recorridos.gestionar',
      'reclamos.ver','reclamos.gestionar','reportes.ver']),
    ('administracion', 'Administración / RRHH', 'panel', 'empresa', array[
      'panel.ver','personal.ver','personal.gestionar','asistencia.ver','asistencia.corregir','horas.ver',
      'prenomina.ver','prenomina.generar','prenomina.validar','recibos.gestionar','ausencias.ver','licencias.aprobar',
      'turnos.ver','compras.gestionar','stock.ver','reportes.ver']),
    ('deposito', 'Depósito / Pañol', 'panel', 'empresa', array[
      'panel.ver','catalogo.gestionar','stock.ver','stock.mover','pedidos.ver','pedidos.aprobar',
      'pedidos.entregar','compras.gestionar']),
    ('comercial', 'Comercial', 'panel', 'empresa', array[
      'panel.ver','clientes.gestionar','cotizador.usar','prospectos.gestionar','reportes.ver','reclamos.ver']),
    ('supervisor', 'Supervisor', 'campo', 'zona', array[
      'fichaje.marcar','turnos.ver','ausencias.ver','cobertura.asignar','asistencia.ver',
      'pedidos.crear','pedidos.ver','pedidos.aprobar','recorridos.gestionar','checklists.ejecutar',
      'licencias.solicitar','reclamos.ver','recibos.firmar']),
    ('encargado', 'Encargado', 'campo', 'propio', array[
      'fichaje.marcar','checklists.ejecutar','pedidos.crear','licencias.solicitar','recibos.firmar']),
    ('operario', 'Operario', 'campo', 'propio', array[
      'fichaje.marcar','checklists.ejecutar','pedidos.crear','licencias.solicitar','recibos.firmar']),
    ('cliente', 'Cliente', 'portal', 'propio', array['reclamos.ver'])
  ) as t(clave, nombre, superficie, alcance, perms)
  loop
    insert into roles (empresa_id, clave, nombre, superficie, alcance, sistema)
    values (p_empresa, r.clave, r.nombre, r.superficie, r.alcance, true)
    on conflict (empresa_id, clave) do update set nombre = excluded.nombre
    returning id into v_rol;

    insert into rol_permisos (rol_id, permiso)
    select v_rol, p.clave from permisos p
     where r.perms is null or p.clave = any(r.perms)
    on conflict do nothing;
  end loop;
end $$;
revoke all on function public.crear_roles_por_defecto(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. Tabla
-- ---------------------------------------------------------------------
create table public.recibos (
  id                 uuid primary key default gen_random_uuid(),
  empresa_id         uuid not null references public.empresas(id) on delete cascade,
  prenomina_id       uuid not null references public.prenominas(id) on delete restrict,
  item_id            uuid not null references public.prenomina_items(id) on delete restrict,
  empleado_id        uuid not null references public.empleados(id) on delete restrict,
  version            integer not null default 1,
  estado             text not null default 'borrador'
                     check (estado in ('borrador','publicado','firmado','observado','aprobado','anulado')),
  contenido          jsonb not null,          -- foto de la liquidación al preparar el recibo
  nota               text,                    -- motivo de la reemisión
  pdf_path           text,                    -- recibo legal (liquidador de sueldos)
  pdf_hash           text,                    -- SHA-256 del PDF
  preparado_por      uuid references public.perfiles(id),
  publicado_por      uuid references public.perfiles(id),
  publicado_en       timestamptz,
  recordado_en       timestamptz,
  visto_en           timestamptz,
  -- firma (constancia)
  firmado_por        uuid references public.perfiles(id),
  firmado_en         timestamptz,
  conformidad        text check (conformidad in ('conforme','disconforme')),
  comentario         text,
  firma_path         text,
  firma_ip           text,
  firma_dispositivo  text,
  hash               text,                    -- SHA-256 de contenido + PDF al momento de firmar
  -- revisión de RRHH
  respuesta          text,
  aprobado_por       uuid references public.perfiles(id),
  aprobado_en        timestamptz,
  anulado_por        uuid references public.perfiles(id),
  anulado_en         timestamptz,
  created_at         timestamptz not null default now(),
  unique (item_id, version),
  check (estado not in ('firmado','observado','aprobado') or firmado_en is not null),
  check (conformidad is distinct from 'disconforme' or length(trim(comentario)) >= 5)
);
create index on public.recibos (empresa_id, prenomina_id);
create index on public.recibos (empleado_id, created_at desc);
-- Un solo recibo vigente por ítem de prenómina
create unique index recibos_vigente on public.recibos (item_id) where estado <> 'anulado';

alter table public.recibos enable row level security;
create policy recibos_leer on public.recibos for select to authenticated
  using (empresa_id = auth_empresa_id() and (
    tiene_permiso('recibos.gestionar')
    or (estado <> 'borrador' and empleado_id = auth_empleado_id() and tiene_permiso('recibos.firmar'))
  ));
revoke insert, update, delete, truncate on public.recibos from anon, authenticated;

-- La constancia de firma no se toca; el recibo no se borra
create or replace function public.proteger_recibo() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Los recibos no se borran: se anulan y se reemiten' using errcode = '42501';
  end if;
  if old.firmado_en is not null and (
       new.contenido is distinct from old.contenido or new.pdf_path is distinct from old.pdf_path
    or new.pdf_hash is distinct from old.pdf_hash or new.firmado_en is distinct from old.firmado_en
    or new.firmado_por is distinct from old.firmado_por or new.conformidad is distinct from old.conformidad
    or new.comentario is distinct from old.comentario or new.firma_path is distinct from old.firma_path
    or new.firma_ip is distinct from old.firma_ip or new.firma_dispositivo is distinct from old.firma_dispositivo
    or new.hash is distinct from old.hash) then
    raise exception 'Recibo firmado: la constancia no se modifica' using errcode = '42501';
  end if;
  if old.estado <> 'borrador' and new.contenido is distinct from old.contenido then
    raise exception 'Recibo publicado: el contenido no se modifica' using errcode = '42501';
  end if;
  if old.estado in ('aprobado','anulado') and new.estado is distinct from old.estado then
    raise exception 'El recibo ya está cerrado' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;
create trigger trg_proteger_recibo before update or delete on public.recibos
  for each row execute function public.proteger_recibo();

create trigger trg_fk_misma_empresa before insert or update on public.recibos
  for each row execute function public._fk_misma_empresa(
    'prenomina_id', 'prenominas', 'item_id', 'prenomina_items', 'empleado_id', 'empleados',
    'preparado_por', 'perfiles', 'publicado_por', 'perfiles', 'firmado_por', 'perfiles',
    'aprobado_por', 'perfiles', 'anulado_por', 'perfiles');

create trigger aud_recibos after insert or update or delete on public.recibos
  for each row execute function public.auditar('prenomina');

-- ---------------------------------------------------------------------
-- 3. Funciones
-- ---------------------------------------------------------------------

-- Huella de lo que se firma: liquidación + PDF
create or replace function public._hash_recibo(r public.recibos) returns text
language sql immutable as $$
  select encode(sha256(convert_to(r.contenido::text || '|' || coalesce(r.pdf_hash, ''), 'UTF8')), 'hex')
$$;

-- Prepara (en borrador) un recibo por persona de una prenómina validada
create or replace function public.preparar_recibos(p_prenomina uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare pn prenominas; em empresas; n integer;
begin
  perform exigir_permiso('recibos.gestionar');
  select * into pn from prenominas where id = p_prenomina and empresa_id = auth_empresa_id();
  if not found then raise exception 'Prenómina inexistente'; end if;
  if pn.estado <> 'validada' then raise exception 'Primero validá la prenómina: los recibos salen de una liquidación congelada'; end if;
  select * into em from empresas where id = pn.empresa_id;

  insert into recibos (empresa_id, prenomina_id, item_id, empleado_id, contenido, preparado_por)
  select pn.empresa_id, pn.id, it.id, it.empleado_id,
         jsonb_build_object(
           'empresa', em.nombre, 'moneda', em.moneda,
           'periodo', jsonb_build_object('nombre', pn.nombre, 'tipo', pn.tipo_periodo, 'desde', pn.desde, 'hasta', pn.hasta),
           'empleado', jsonb_build_object('legajo', e.legajo, 'nombre', e.nombre, 'apellido', e.apellido,
                                          'cuil', e.cuil, 'dni', e.dni, 'puesto', e.puesto),
           'liquidacion', to_jsonb(it) - 'id' - 'empresa_id' - 'prenomina_id' - 'empleado_id'),
         auth.uid()
    from prenomina_items it
    join empleados e on e.id = it.empleado_id
   where it.prenomina_id = pn.id
     and not exists (select 1 from recibos r where r.item_id = it.id and r.estado <> 'anulado');
  get diagnostics n = row_count;
  return n;
end $$;

-- Adjunta (o reemplaza) el PDF del recibo legal mientras no esté firmado
create or replace function public.adjuntar_pdf_recibo(p_id uuid, p_path text, p_hash text) returns void
language plpgsql security definer set search_path = public as $$
declare r recibos;
begin
  perform exigir_permiso('recibos.gestionar');
  select * into r from recibos where id = p_id and empresa_id = auth_empresa_id() for update;
  if not found then raise exception 'Recibo inexistente'; end if;
  if r.estado not in ('borrador','publicado') then raise exception 'El recibo ya fue firmado: para cambiar el PDF hay que reemitirlo'; end if;
  if p_path !~ ('^' || r.empresa_id::text || '/recibos/[0-9a-f-]{36}\.pdf$') then raise exception 'Archivo inválido'; end if;
  if p_hash !~ '^[0-9a-f]{64}$' then raise exception 'Huella del archivo inválida'; end if;
  -- si ya estaba publicado, el empleado tiene que volver a verlo
  update recibos set pdf_path = p_path, pdf_hash = p_hash, visto_en = null where id = p_id;
end $$;

-- Publica los recibos en borrador: el empleado los ve y recibe el aviso
create or replace function public.publicar_recibos(p_prenomina uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare v record; n integer := 0;
begin
  perform exigir_permiso('recibos.gestionar');
  for v in
    update recibos set estado = 'publicado', publicado_por = auth.uid(), publicado_en = now()
     where prenomina_id = p_prenomina and empresa_id = auth_empresa_id() and estado = 'borrador'
    returning id, empresa_id, empleado_id, contenido
  loop
    n := n + 1;
    perform notificar(v.empresa_id, null, 'recibo', 'Tenés un recibo para firmar',
                      v.contenido->'periodo'->>'nombre', '/campo/recibos/' || v.id, p.id)
       from perfiles p where p.empleado_id = v.empleado_id and p.activo;
  end loop;
  if n = 0 then raise exception 'No hay recibos preparados para publicar'; end if;
  return n;
end $$;

-- El empleado abrió su recibo
create or replace function public.marcar_recibo_visto(p_id uuid) returns void
language sql security definer set search_path = public as $$
  update recibos set visto_en = now()
   where id = p_id and empresa_id = auth_empresa_id() and empleado_id = auth_empleado_id()
     and estado = 'publicado' and visto_en is null
$$;

-- Firma del empleado. Sólo la llama el servidor (service role) después de verificar
-- el PIN, para que la IP y el dispositivo de la constancia no vengan del cliente.
create or replace function public.firmar_recibo(p_id uuid, p_perfil uuid, p_conforme boolean, p_comentario text,
  p_firma_path text, p_ip text, p_dispositivo text) returns text
language plpgsql security definer set search_path = public as $$
declare r recibos; pf perfiles; v_hash text;
begin
  select * into pf from perfiles where id = p_perfil and activo;
  if not found then raise exception 'Usuario inexistente'; end if;
  if not exists (select 1 from rol_permisos where rol_id = pf.rol_id and permiso = 'recibos.firmar') then
    raise exception 'Permiso denegado: recibos.firmar' using errcode = '42501';
  end if;
  select * into r from recibos where id = p_id and empresa_id = pf.empresa_id for update;
  if not found or r.empleado_id is distinct from pf.empleado_id then raise exception 'Recibo inexistente'; end if;
  if r.estado <> 'publicado' then raise exception 'Este recibo ya fue firmado o no está disponible'; end if;
  if not p_conforme and length(trim(coalesce(p_comentario, ''))) < 5 then
    raise exception 'Contá el motivo de la disconformidad';
  end if;
  if length(coalesce(p_comentario, '')) > 1000 then raise exception 'El comentario es demasiado largo'; end if;
  if p_firma_path !~ ('^' || r.empresa_id::text || '/firmas/[0-9a-f-]{36}\.png$') then raise exception 'Firma inválida'; end if;

  v_hash := _hash_recibo(r);
  update recibos
     set estado = case when p_conforme then 'firmado' else 'observado' end,
         firmado_por = pf.id, firmado_en = now(), visto_en = coalesce(visto_en, now()),
         conformidad = case when p_conforme then 'conforme' else 'disconforme' end,
         comentario = nullif(trim(p_comentario), ''), firma_path = p_firma_path,
         firma_ip = left(p_ip, 64), firma_dispositivo = left(p_dispositivo, 300), hash = v_hash
   where id = p_id;

  perform notificar(r.empresa_id, 'recibos.gestionar', 'recibo',
    case when p_conforme then 'Recibo firmado' else 'Recibo firmado en disconformidad' end,
    (r.contenido->'empleado'->>'apellido') || ', ' || (r.contenido->'empleado'->>'nombre') || ' · ' || (r.contenido->'periodo'->>'nombre'),
    '/panel/prenomina/' || r.prenomina_id || '/recibos');
  return v_hash;
end $$;

-- RRHH da el OK (con respuesta opcional; obligatoria si hubo disconformidad)
create or replace function public.aprobar_recibo(p_id uuid, p_respuesta text) returns void
language plpgsql security definer set search_path = public as $$
declare r recibos;
begin
  perform exigir_permiso('recibos.gestionar');
  select * into r from recibos where id = p_id and empresa_id = auth_empresa_id() for update;
  if not found then raise exception 'Recibo inexistente'; end if;
  if r.estado not in ('firmado','observado') then raise exception 'Sólo se aprueban recibos firmados'; end if;
  if r.estado = 'observado' and length(trim(coalesce(p_respuesta, ''))) < 5 then
    raise exception 'Respondé la disconformidad antes de aprobar';
  end if;
  update recibos set estado = 'aprobado', aprobado_por = auth.uid(), aprobado_en = now(),
                     respuesta = nullif(trim(p_respuesta), '')
   where id = p_id;
  perform notificar(r.empresa_id, null, 'recibo', 'RRHH aprobó tu recibo', r.contenido->'periodo'->>'nombre',
                    '/campo/recibos/' || r.id, p.id)
     from perfiles p where p.empleado_id = r.empleado_id and p.activo;
end $$;

-- Anula el recibo y crea una versión nueva en borrador (p. ej. PDF corregido)
create or replace function public.reemitir_recibo(p_id uuid, p_motivo text) returns uuid
language plpgsql security definer set search_path = public as $$
declare r recibos; v_nuevo uuid;
begin
  perform exigir_permiso('recibos.gestionar');
  if length(trim(coalesce(p_motivo, ''))) < 5 then raise exception 'Indicá el motivo de la reemisión'; end if;
  select * into r from recibos where id = p_id and empresa_id = auth_empresa_id() for update;
  if not found then raise exception 'Recibo inexistente'; end if;
  if r.estado in ('anulado','aprobado','borrador') then raise exception 'Este recibo no se puede reemitir'; end if;
  update recibos set estado = 'anulado', anulado_por = auth.uid(), anulado_en = now(),
                     respuesta = coalesce(respuesta, trim(p_motivo))
   where id = p_id;
  insert into recibos (empresa_id, prenomina_id, item_id, empleado_id, version, contenido, nota, preparado_por)
  values (r.empresa_id, r.prenomina_id, r.item_id, r.empleado_id,
          (select max(version) + 1 from recibos where item_id = r.item_id), r.contenido, trim(p_motivo), auth.uid())
  returning id into v_nuevo;
  return v_nuevo;
end $$;

-- Recordatorio diario: recibos publicados hace 3 días o más sin firmar
create or replace function public.recordar_recibos() returns integer
language plpgsql security definer set search_path = public as $$
declare v record; n integer := 0;
begin
  for v in
    update recibos set recordado_en = now()
     where estado = 'publicado' and publicado_en < now() - interval '3 days'
       and (recordado_en is null or recordado_en < now() - interval '3 days')
    returning id, empresa_id, empleado_id, contenido
  loop
    n := n + 1;
    perform notificar(v.empresa_id, null, 'recibo', 'Recordatorio: tenés un recibo sin firmar',
                      v.contenido->'periodo'->>'nombre', '/campo/recibos/' || v.id, p.id)
       from perfiles p where p.empleado_id = v.empleado_id and p.activo;
  end loop;
  return n;
end $$;

-- Permisos de ejecución (0014: nada para anon; lo interno, tampoco para authenticated)
revoke execute on function public._hash_recibo(public.recibos) from public, anon, authenticated;
revoke execute on function public.proteger_recibo() from public, anon, authenticated;
revoke execute on function public.preparar_recibos(uuid) from public, anon;
revoke execute on function public.adjuntar_pdf_recibo(uuid, text, text) from public, anon;
revoke execute on function public.publicar_recibos(uuid) from public, anon;
revoke execute on function public.marcar_recibo_visto(uuid) from public, anon;
revoke execute on function public.aprobar_recibo(uuid, text) from public, anon;
revoke execute on function public.reemitir_recibo(uuid, text) from public, anon;
revoke execute on function public.firmar_recibo(uuid, uuid, boolean, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.recordar_recibos() from public, anon, authenticated;
grant execute on function public.preparar_recibos(uuid), public.adjuntar_pdf_recibo(uuid, text, text),
  public.publicar_recibos(uuid), public.marcar_recibo_visto(uuid), public.aprobar_recibo(uuid, text),
  public.reemitir_recibo(uuid, text) to authenticated;
grant execute on function public.firmar_recibo(uuid, uuid, boolean, text, text, text, text),
  public.recordar_recibos() to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('jornix-recordar-recibos', '0 12 * * *', 'select public.recordar_recibos()');
  end if;
exception when others then null;
end $$;

notify pgrst, 'reload schema';


-- #####################################################################
-- 0016_multiempresa.sql
-- #####################################################################
-- =====================================================================
-- Jornix · 0016 · Multi-empresa comercial (fase 1)
-- ---------------------------------------------------------------------
-- 1. Suspensión de empresas: una empresa con activa = false queda sin acceso
--    (los helpers de seguridad devuelven null/false) y no puede reactivarse sola.
-- 2. Código corto de empresa (ej. LIMSUR): identifica a la empresa en el login de
--    campo, así el mismo celular puede trabajar para dos empresas distintas.
-- 3. Administradores de la plataforma (backoffice /admin): ven todas las empresas,
--    las suspenden o reactivan. No pertenecen a ninguna empresa.
-- 4. La auditoría de cambios en `empresas` queda asociada a la propia empresa.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Columnas nuevas en empresas
-- ---------------------------------------------------------------------
alter table public.empresas
  add column if not exists codigo            text,
  add column if not exists suspendida_motivo text,
  add column if not exists suspendida_en     timestamptz;

-- Código a partir del nombre: letras y números, hasta 6, sin repetir (LIMSUR, LIMSUR2…)
create or replace function public.generar_codigo_empresa(p_nombre text) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  v_base text := left(regexp_replace(upper(translate(coalesce(p_nombre, ''),
                   'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunAEIOUUN')), '[^A-Z0-9]', '', 'g'), 6);
  v_cod  text;
  n      int := 1;
begin
  if length(v_base) < 3 then v_base := rpad(v_base, 3, 'X'); end if;
  v_cod := v_base;
  while exists (select 1 from empresas where codigo = v_cod) loop
    n := n + 1;
    v_cod := v_base || n;
  end loop;
  return v_cod;
end $$;
revoke all on function public.generar_codigo_empresa(text) from public, anon, authenticated;

do $$
declare e record;
begin
  for e in select id, nombre from public.empresas where codigo is null order by created_at loop
    update public.empresas set codigo = public.generar_codigo_empresa(e.nombre) where id = e.id;
  end loop;
end $$;

alter table public.empresas alter column codigo set not null;
alter table public.empresas drop constraint if exists empresas_codigo_formato;
alter table public.empresas add constraint empresas_codigo_formato check (codigo ~ '^[A-Z0-9]{3,10}$');
create unique index if not exists empresas_codigo_key on public.empresas (codigo);

create or replace function public.codigo_empresa_por_defecto() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.codigo is null or new.codigo = '' then
    new.codigo := generar_codigo_empresa(new.nombre);
  else
    new.codigo := upper(new.codigo);
  end if;
  return new;
end $$;
drop trigger if exists trg_empresas_codigo on public.empresas;
create trigger trg_empresas_codigo before insert on public.empresas
  for each row execute function public.codigo_empresa_por_defecto();

-- ---------------------------------------------------------------------
-- Administradores de la plataforma
-- ---------------------------------------------------------------------
create table if not exists public.plataforma_admins (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  nombre      text not null,
  created_at  timestamptz not null default now()
);
alter table public.plataforma_admins enable row level security;
-- Sin políticas: sólo se lee a través de funciones security definer.
revoke all on public.plataforma_admins from anon, authenticated;

create or replace function public.es_plataforma_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from plataforma_admins where user_id = auth.uid())
$$;

-- ---------------------------------------------------------------------
-- Helpers de seguridad: la empresa tiene que estar activa
-- ---------------------------------------------------------------------
create or replace function public.auth_empresa_id() returns uuid
language sql stable security definer set search_path = public as $$
  select p.empresa_id from perfiles p join empresas e on e.id = p.empresa_id
   where p.id = auth.uid() and p.activo and e.activa
$$;

create or replace function public.auth_empleado_id() returns uuid
language sql stable security definer set search_path = public as $$
  select p.empleado_id from perfiles p join empresas e on e.id = p.empresa_id
   where p.id = auth.uid() and p.activo and e.activa
$$;

create or replace function public.auth_cliente_id() returns uuid
language sql stable security definer set search_path = public as $$
  select p.cliente_id from perfiles p join empresas e on e.id = p.empresa_id
   where p.id = auth.uid() and p.activo and e.activa
$$;

create or replace function public.auth_alcance() returns text
language sql stable security definer set search_path = public as $$
  select r.alcance from perfiles p join roles r on r.id = p.rol_id join empresas e on e.id = p.empresa_id
   where p.id = auth.uid() and p.activo and e.activa
$$;

create or replace function public.tiene_permiso(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from perfiles pf
      join rol_permisos rp on rp.rol_id = pf.rol_id
      join empresas e on e.id = pf.empresa_id
     where pf.id = auth.uid() and pf.activo and e.activa and rp.permiso = p
  )
$$;

create or replace function public.tiene_algun_permiso(ps text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from perfiles pf
      join rol_permisos rp on rp.rol_id = pf.rol_id
      join empresas e on e.id = pf.empresa_id
     where pf.id = auth.uid() and pf.activo and e.activa and rp.permiso = any(ps)
  )
$$;

-- Para el login: por qué un usuario con sesión no tiene acceso (empresa suspendida)
create or replace function public.estado_mi_empresa()
returns table (nombre text, activa boolean, motivo text)
language sql stable security definer set search_path = public as $$
  select e.nombre, e.activa, e.suspendida_motivo
    from perfiles p join empresas e on e.id = p.empresa_id
   where p.id = auth.uid()
$$;

-- ---------------------------------------------------------------------
-- La empresa no puede cambiar su propio estado ni su código
-- ---------------------------------------------------------------------
create or replace function public.proteger_empresa() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') and not es_plataforma_admin() and (
       new.activa is distinct from old.activa
    or new.codigo is distinct from old.codigo
    or new.suspendida_motivo is distinct from old.suspendida_motivo
    or new.suspendida_en is distinct from old.suspendida_en) then
    raise exception 'El estado y el código de la empresa sólo los cambia la administración de Jornix'
      using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists trg_empresas_proteger on public.empresas;
create trigger trg_empresas_proteger before update on public.empresas
  for each row execute function public.proteger_empresa();

-- ---------------------------------------------------------------------
-- Auditoría: los cambios en `empresas` se registran en la propia empresa
-- ---------------------------------------------------------------------
create or replace function public.auditar() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end;
  v_emp uuid := coalesce((v_new->>'empresa_id')::uuid, (v_old->>'empresa_id')::uuid,
                         case when tg_table_name = 'empresas' then coalesce((v_new->>'id')::uuid, (v_old->>'id')::uuid) end);
begin
  if tg_op = 'UPDATE' and v_old = v_new then return new; end if;
  insert into auditoria (empresa_id, modulo, tabla, registro_id, accion, antes, despues, usuario_id)
  values (v_emp, coalesce(tg_argv[0], tg_table_name), tg_table_name,
          coalesce(v_new->>'id', v_old->>'id'), tg_op, v_old, v_new, auth.uid());
  return coalesce(new, old);
end $$;

-- ---------------------------------------------------------------------
-- Alta de empresa con código (reemplaza la versión de 0008)
-- ---------------------------------------------------------------------
drop function if exists public.crear_empresa(text, uuid, text, text);
create or replace function public.crear_empresa(p_nombre text, p_user_id uuid, p_nombre_usuario text, p_email text,
                                                p_codigo text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_emp uuid; v_rol uuid;
begin
  if p_codigo is not null and p_codigo <> '' and exists (select 1 from empresas where codigo = upper(p_codigo)) then
    raise exception 'El código % ya lo usa otra empresa', upper(p_codigo) using errcode = '23505';
  end if;
  insert into empresas (nombre, codigo) values (p_nombre, nullif(upper(p_codigo), '')) returning id into v_emp;
  perform crear_roles_por_defecto(v_emp);
  select id into v_rol from roles where empresa_id = v_emp and clave = 'direccion';
  insert into perfiles (id, empresa_id, rol_id, nombre, email) values (p_user_id, v_emp, v_rol, p_nombre_usuario, p_email);
  insert into zonas (empresa_id, nombre) values (v_emp, 'General');
  insert into depositos (empresa_id, nombre, tipo) values (v_emp, 'Depósito central', 'central');
  insert into cotizador_parametros (empresa_id, valores, creado_por) values (v_emp, '{
    "salario_hora": 4000, "cargas_sociales_pct": 27, "aguinaldo_vacaciones_pct": 13.5,
    "art_seguros_pct": 8, "adicional_nocturno_pct": 20, "adicional_finde_pct": 50,
    "uniforme_persona_mes": 25000, "transporte_dia": 3000, "supervision_pct": 6,
    "estructura_pct": 10, "margen_pct": 20, "iva_pct": 21 }'::jsonb, p_user_id);
  return v_emp;
end $$;
revoke all on function public.crear_empresa(text, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.crear_empresa(text, uuid, text, text, text) to service_role;

-- ---------------------------------------------------------------------
-- Backoffice de la plataforma
-- ---------------------------------------------------------------------
create or replace function public.plataforma_empresas()
returns table (id uuid, nombre text, codigo text, activa boolean, suspendida_motivo text, suspendida_en timestamptz,
               created_at timestamptz, usuarios int, empleados_activos int, sitios int,
               fichajes_30d int, ultimo_fichaje timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not es_plataforma_admin() then
    raise exception 'Sólo para la administración de la plataforma' using errcode = '42501';
  end if;
  return query
  select e.id, e.nombre, e.codigo, e.activa, e.suspendida_motivo, e.suspendida_en, e.created_at,
         (select count(*)::int from perfiles p where p.empresa_id = e.id and p.activo),
         (select count(*)::int from empleados x where x.empresa_id = e.id and x.estado <> 'baja'),
         (select count(*)::int from sitios s where s.empresa_id = e.id and s.activo),
         (select count(*)::int from fichajes f where f.empresa_id = e.id and f.hora > now() - interval '30 days'),
         (select max(f.hora) from fichajes f where f.empresa_id = e.id)
    from empresas e
   order by e.created_at;
end $$;

create or replace function public.plataforma_cambiar_estado(p_empresa uuid, p_activa boolean, p_motivo text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not es_plataforma_admin() then
    raise exception 'Sólo para la administración de la plataforma' using errcode = '42501';
  end if;
  if not p_activa and coalesce(trim(p_motivo), '') = '' then
    raise exception 'Indicá el motivo de la suspensión';
  end if;
  update empresas
     set activa = p_activa,
         suspendida_motivo = case when p_activa then null else trim(p_motivo) end,
         suspendida_en = case when p_activa then null else now() end
   where id = p_empresa;
  if not found then raise exception 'Empresa inexistente'; end if;
end $$;

-- Funciones nuevas: cerradas a anon; las de la plataforma verifican el rol adentro.
revoke all on function public.es_plataforma_admin() from public, anon;
revoke all on function public.estado_mi_empresa() from public, anon;
revoke all on function public.plataforma_empresas() from public, anon;
revoke all on function public.plataforma_cambiar_estado(uuid, boolean, text) from public, anon;
grant execute on function public.es_plataforma_admin(), public.estado_mi_empresa(), public.plataforma_empresas(),
  public.plataforma_cambiar_estado(uuid, boolean, text) to authenticated;
revoke all on function public.proteger_empresa() from public, anon, authenticated;
revoke all on function public.codigo_empresa_por_defecto() from public, anon, authenticated;


-- #####################################################################
-- 0017_planes.sql
-- #####################################################################
-- =====================================================================
-- Jornix · 0017 · Multi-empresa comercial (fase 2)
-- ---------------------------------------------------------------------
-- 1. Planes con límites (empleados activos, sitios activos, usuarios de oficina).
--    Los límites se controlan en la base: ningún camino (panel, service role,
--    importaciones) puede superarlos.
-- 2. Cuenta de cada empresa: plan, vencimiento (fin de la prueba o del período
--    pagado) y pagos registrados por la administración de la plataforma.
--    Una tarea diaria avisa antes del vencimiento y suspende pasada la gracia;
--    registrar un pago reactiva a las empresas suspendidas automáticamente.
-- 3. Logo por empresa en un bucket público (`logos`) y datos públicos mínimos
--    (nombre y logo) por código, para el login en {codigo}.dominio.
--
-- Las empresas existentes pasan al plan "Empresa" (sin límites) y sin vencimiento:
-- esta migración no cambia nada para quien ya usa el sistema.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Catálogo de planes (global, editable desde /admin)
-- ---------------------------------------------------------------------
create table if not exists public.planes (
  clave          text primary key check (clave ~ '^[a-z0-9_]{2,30}$'),
  nombre         text not null,
  descripcion    text,
  precio_mensual numeric(14,2),
  moneda         text not null default 'USD',
  max_empleados  int check (max_empleados is null or max_empleados >= 0),
  max_sitios     int check (max_sitios is null or max_sitios >= 0),
  max_usuarios   int check (max_usuarios is null or max_usuarios >= 1),
  dias_prueba    int check (dias_prueba is null or dias_prueba > 0),
  dias_gracia    int not null default 7 check (dias_gracia >= 0),
  orden          int not null default 0,
  activo         boolean not null default true,
  created_at     timestamptz not null default now()
);
comment on column public.planes.max_usuarios is 'Usuarios de oficina (panel) activos. null = sin límite';
comment on column public.planes.dias_prueba is 'Si no es null, es un plan de prueba: vence a los N días del alta';

insert into public.planes (clave, nombre, descripcion, precio_mensual, max_empleados, max_sitios, max_usuarios, dias_prueba, dias_gracia, orden) values
  ('prueba',      'Prueba',      'Todos los módulos durante 14 días',            0,    25,  10,  5,   14,   0, 0),
  ('basico',      'Básico',      'Para equipos chicos',                          null, 30,  10,  3,   null, 7, 1),
  ('profesional', 'Profesional', 'Para empresas con varias zonas',               null, 150, 60,  15,  null, 7, 2),
  ('empresa',     'Empresa',     'Sin límites de personal, sitios ni usuarios',  null, null, null, null, null, 7, 3)
on conflict (clave) do nothing;

alter table public.planes enable row level security;
drop policy if exists planes_leer on public.planes;
create policy planes_leer on public.planes for select to authenticated using (true);
revoke insert, update, delete on public.planes from anon, authenticated;

-- ---------------------------------------------------------------------
-- Cuenta de la empresa
-- ---------------------------------------------------------------------
alter table public.empresas
  add column if not exists plan            text references public.planes(clave),
  add column if not exists vence_el        date,
  add column if not exists suspendida_auto boolean not null default false;
comment on column public.empresas.vence_el is 'Fin de la prueba o del período pagado. null = sin vencimiento';
comment on column public.empresas.suspendida_auto is 'Suspendida por la tarea de vencimientos (un pago la reactiva)';

update public.empresas set plan = 'empresa' where plan is null;
alter table public.empresas alter column plan set default 'empresa';
alter table public.empresas alter column plan set not null;

-- El plan, el vencimiento y el logo pasan a estar protegidos/validados
create or replace function public.proteger_empresa() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') and not es_plataforma_admin() and (
       new.activa is distinct from old.activa
    or new.codigo is distinct from old.codigo
    or new.suspendida_motivo is distinct from old.suspendida_motivo
    or new.suspendida_en is distinct from old.suspendida_en
    or new.suspendida_auto is distinct from old.suspendida_auto
    or new.plan is distinct from old.plan
    or new.vence_el is distinct from old.vence_el) then
    raise exception 'El estado, el código y el plan de la empresa sólo los cambia la administración de Jornix'
      using errcode = '42501';
  end if;
  -- El logo sólo puede apuntar a la carpeta de la propia empresa
  if new.logo_path is distinct from old.logo_path and new.logo_path is not null
     and split_part(new.logo_path, '/', 1) <> new.id::text then
    raise exception 'Logo inválido' using errcode = '22023';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Pagos registrados (facturación manual: transferencia, link de pago, etc.)
-- ---------------------------------------------------------------------
create table if not exists public.pagos_empresa (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresas(id) on delete cascade,
  fecha          date not null default current_date,
  monto          numeric(14,2) not null check (monto >= 0),
  moneda         text not null default 'USD' check (moneda ~ '^[A-Z]{3}$'),
  plan           text references public.planes(clave),
  cubre_hasta    date not null,
  medio          text,
  nota           text,
  registrado_por uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now()
);
create index if not exists pagos_empresa_empresa on public.pagos_empresa (empresa_id, fecha desc);
alter table public.pagos_empresa enable row level security;
drop policy if exists pagos_empresa_leer on public.pagos_empresa;
create policy pagos_empresa_leer on public.pagos_empresa for select to authenticated
  using (empresa_id = auth_empresa_id() and tiene_permiso('configuracion.gestionar'));
revoke insert, update, delete on public.pagos_empresa from anon, authenticated;
drop trigger if exists trg_auditar_pagos_empresa on public.pagos_empresa;
create trigger trg_auditar_pagos_empresa after insert or update or delete on public.pagos_empresa
  for each row execute function public.auditar('plan');

-- ---------------------------------------------------------------------
-- Límites del plan (se controlan en la base, para cualquier rol)
-- ---------------------------------------------------------------------
create or replace function public.controlar_limite_plan(p_empresa uuid, p_recurso text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_plan planes;
  v_max  int;
  v_uso  int;
  v_que  text;
begin
  -- Serializa altas concurrentes de la misma empresa para que no se pase del límite
  perform pg_advisory_xact_lock(hashtext('jornix-limite-' || p_empresa::text));
  select pl.* into v_plan from empresas e join planes pl on pl.clave = e.plan where e.id = p_empresa;
  if not found then return; end if;

  if p_recurso = 'empleados' then
    v_max := v_plan.max_empleados; v_que := 'empleados activos';
    select count(*) into v_uso from empleados where empresa_id = p_empresa and estado <> 'baja';
  elsif p_recurso = 'sitios' then
    v_max := v_plan.max_sitios; v_que := 'sitios activos';
    select count(*) into v_uso from sitios where empresa_id = p_empresa and activo;
  else
    v_max := v_plan.max_usuarios; v_que := 'usuarios de oficina';
    select count(*) into v_uso from perfiles p join roles r on r.id = p.rol_id
     where p.empresa_id = p_empresa and p.activo and r.superficie = 'panel';
  end if;

  -- El trigger corre AFTER: v_uso ya incluye la fila nueva
  if v_max is not null and v_uso > v_max then
    raise exception 'Tu plan % permite hasta % %. Para sumar más, pedí un cambio de plan.', v_plan.nombre, v_max, v_que
      using errcode = 'P0001', hint = 'limite_plan';
  end if;
end $$;
revoke all on function public.controlar_limite_plan(uuid, text) from public, anon, authenticated;

create or replace function public.limite_plan_empleados() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.estado <> 'baja' and (tg_op = 'INSERT' or old.estado = 'baja' or old.empresa_id <> new.empresa_id) then
    perform controlar_limite_plan(new.empresa_id, 'empleados');
  end if;
  return null;
end $$;

create or replace function public.limite_plan_sitios() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.activo and (tg_op = 'INSERT' or not old.activo or old.empresa_id <> new.empresa_id) then
    perform controlar_limite_plan(new.empresa_id, 'sitios');
  end if;
  return null;
end $$;

create or replace function public.limite_plan_perfiles() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.activo and (select superficie from roles where id = new.rol_id) = 'panel'
     and (tg_op = 'INSERT' or not old.activo or old.rol_id <> new.rol_id or old.empresa_id <> new.empresa_id) then
    perform controlar_limite_plan(new.empresa_id, 'usuarios');
  end if;
  return null;
end $$;

drop trigger if exists trg_limite_plan on public.empleados;
create constraint trigger trg_limite_plan after insert or update on public.empleados
  for each row execute function public.limite_plan_empleados();
drop trigger if exists trg_limite_plan on public.sitios;
create constraint trigger trg_limite_plan after insert or update on public.sitios
  for each row execute function public.limite_plan_sitios();
drop trigger if exists trg_limite_plan on public.perfiles;
create constraint trigger trg_limite_plan after insert or update on public.perfiles
  for each row execute function public.limite_plan_perfiles();
revoke all on function public.limite_plan_empleados(), public.limite_plan_sitios(), public.limite_plan_perfiles()
  from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Plan y uso de la propia empresa (Configuración, avisos del panel)
-- ---------------------------------------------------------------------
create or replace function public.mi_plan()
returns table (plan text, nombre text, precio_mensual numeric, moneda text, es_prueba boolean, vence_el date,
               max_empleados int, max_sitios int, max_usuarios int,
               uso_empleados int, uso_sitios int, uso_usuarios int)
language sql stable security definer set search_path = public as $$
  select pl.clave, pl.nombre, pl.precio_mensual, pl.moneda, pl.dias_prueba is not null, e.vence_el,
         pl.max_empleados, pl.max_sitios, pl.max_usuarios,
         (select count(*)::int from empleados x where x.empresa_id = e.id and x.estado <> 'baja'),
         (select count(*)::int from sitios s where s.empresa_id = e.id and s.activo),
         (select count(*)::int from perfiles p join roles r on r.id = p.rol_id
           where p.empresa_id = e.id and p.activo and r.superficie = 'panel')
    from empresas e join planes pl on pl.clave = e.plan
   where e.id = auth_empresa_id()
$$;

-- ---------------------------------------------------------------------
-- Datos públicos para el login por subdominio ({codigo}.dominio)
-- ---------------------------------------------------------------------
create or replace function public.empresa_publica(p_codigo text)
returns table (nombre text, codigo text, logo_path text)
language sql stable security definer set search_path = public as $$
  select e.nombre, e.codigo, e.logo_path from empresas e
   where e.codigo = upper(trim(p_codigo)) and e.activa
$$;

-- ---------------------------------------------------------------------
-- Alta de empresa con plan (reemplaza la versión de 0016)
-- Sin plan explícito: "empresa" (sin límites ni vencimiento), como en una
-- instalación propia con npm run bootstrap / instalar_todo.sql.
-- ---------------------------------------------------------------------
drop function if exists public.crear_empresa(text, uuid, text, text, text);
create or replace function public.crear_empresa(p_nombre text, p_user_id uuid, p_nombre_usuario text, p_email text,
                                                p_codigo text default null, p_plan text default 'empresa')
returns uuid language plpgsql security definer set search_path = public as $$
declare v_emp uuid; v_rol uuid; v_plan planes;
begin
  select * into v_plan from planes where clave = coalesce(p_plan, 'empresa');
  if not found then raise exception 'Plan inexistente: %', p_plan; end if;
  if p_codigo is not null and p_codigo <> '' and exists (select 1 from empresas where codigo = upper(p_codigo)) then
    raise exception 'El código % ya lo usa otra empresa', upper(p_codigo) using errcode = '23505';
  end if;
  insert into empresas (nombre, codigo, plan, vence_el)
  values (p_nombre, nullif(upper(p_codigo), ''), v_plan.clave,
          case when v_plan.dias_prueba is not null then current_date + v_plan.dias_prueba end)
  returning id into v_emp;
  perform crear_roles_por_defecto(v_emp);
  select id into v_rol from roles where empresa_id = v_emp and clave = 'direccion';
  insert into perfiles (id, empresa_id, rol_id, nombre, email) values (p_user_id, v_emp, v_rol, p_nombre_usuario, p_email);
  insert into zonas (empresa_id, nombre) values (v_emp, 'General');
  insert into depositos (empresa_id, nombre, tipo) values (v_emp, 'Depósito central', 'central');
  insert into cotizador_parametros (empresa_id, valores, creado_por) values (v_emp, '{
    "salario_hora": 4000, "cargas_sociales_pct": 27, "aguinaldo_vacaciones_pct": 13.5,
    "art_seguros_pct": 8, "adicional_nocturno_pct": 20, "adicional_finde_pct": 50,
    "uniforme_persona_mes": 25000, "transporte_dia": 3000, "supervision_pct": 6,
    "estructura_pct": 10, "margen_pct": 20, "iva_pct": 21 }'::jsonb, p_user_id);
  return v_emp;
end $$;
revoke all on function public.crear_empresa(text, uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.crear_empresa(text, uuid, text, text, text, text) to service_role;

-- ---------------------------------------------------------------------
-- Backoffice: listado con plan y vencimiento (cambia el tipo de retorno)
-- ---------------------------------------------------------------------
drop function if exists public.plataforma_empresas();
create or replace function public.plataforma_empresas()
returns table (id uuid, nombre text, codigo text, activa boolean, suspendida_motivo text, suspendida_en timestamptz,
               created_at timestamptz, plan text, plan_nombre text, es_prueba boolean, vence_el date,
               usuarios int, empleados_activos int, sitios int, fichajes_30d int, ultimo_fichaje timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not es_plataforma_admin() then
    raise exception 'Sólo para la administración de la plataforma' using errcode = '42501';
  end if;
  return query
  select e.id, e.nombre, e.codigo, e.activa, e.suspendida_motivo, e.suspendida_en, e.created_at,
         e.plan, pl.nombre, pl.dias_prueba is not null, e.vence_el,
         (select count(*)::int from perfiles p join roles r on r.id = p.rol_id
           where p.empresa_id = e.id and p.activo and r.superficie = 'panel'),
         (select count(*)::int from empleados x where x.empresa_id = e.id and x.estado <> 'baja'),
         (select count(*)::int from sitios s where s.empresa_id = e.id and s.activo),
         (select count(*)::int from fichajes f where f.empresa_id = e.id and f.hora > now() - interval '30 days'),
         (select max(f.hora) from fichajes f where f.empresa_id = e.id)
    from empresas e join planes pl on pl.clave = e.plan
   order by e.created_at;
end $$;

create or replace function public.plataforma_pagos(p_empresa uuid)
returns setof public.pagos_empresa
language plpgsql stable security definer set search_path = public as $$
begin
  if not es_plataforma_admin() then
    raise exception 'Sólo para la administración de la plataforma' using errcode = '42501';
  end if;
  return query select * from pagos_empresa where empresa_id = p_empresa order by fecha desc, created_at desc;
end $$;

-- Suspensión manual: ya no es automática (un pago no la levanta)
create or replace function public.plataforma_cambiar_estado(p_empresa uuid, p_activa boolean, p_motivo text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not es_plataforma_admin() then
    raise exception 'Sólo para la administración de la plataforma' using errcode = '42501';
  end if;
  if not p_activa and coalesce(trim(p_motivo), '') = '' then
    raise exception 'Indicá el motivo de la suspensión';
  end if;
  update empresas
     set activa = p_activa,
         suspendida_motivo = case when p_activa then null else trim(p_motivo) end,
         suspendida_en = case when p_activa then null else now() end,
         suspendida_auto = false
   where id = p_empresa;
  if not found then raise exception 'Empresa inexistente'; end if;
end $$;

create or replace function public.plataforma_cambiar_plan(p_empresa uuid, p_plan text, p_vence_el date default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not es_plataforma_admin() then
    raise exception 'Sólo para la administración de la plataforma' using errcode = '42501';
  end if;
  if not exists (select 1 from planes where clave = p_plan) then
    raise exception 'Plan inexistente: %', p_plan;
  end if;
  -- Bajar de plan no borra nada: sólo impide nuevas altas por encima del límite
  update empresas set plan = p_plan, vence_el = p_vence_el where id = p_empresa;
  if not found then raise exception 'Empresa inexistente'; end if;
end $$;

create or replace function public.plataforma_registrar_pago(p_empresa uuid, p_monto numeric, p_moneda text, p_cubre_hasta date,
                                                            p_medio text default null, p_nota text default null,
                                                            p_fecha date default current_date)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_emp empresas;
begin
  if not es_plataforma_admin() then
    raise exception 'Sólo para la administración de la plataforma' using errcode = '42501';
  end if;
  select * into v_emp from empresas where id = p_empresa for update;
  if not found then raise exception 'Empresa inexistente'; end if;
  if p_cubre_hasta is null or p_cubre_hasta < coalesce(p_fecha, current_date) then
    raise exception 'El pago tiene que cubrir hasta una fecha posterior a la del pago';
  end if;
  insert into pagos_empresa (empresa_id, fecha, monto, moneda, plan, cubre_hasta, medio, nota, registrado_por)
  values (p_empresa, coalesce(p_fecha, current_date), p_monto, upper(p_moneda), v_emp.plan, p_cubre_hasta,
          nullif(trim(p_medio), ''), nullif(trim(p_nota), ''), auth.uid())
  returning id into v_id;
  update empresas
     set vence_el = greatest(coalesce(vence_el, p_cubre_hasta), p_cubre_hasta),
         activa = case when suspendida_auto then true else activa end,
         suspendida_motivo = case when suspendida_auto then null else suspendida_motivo end,
         suspendida_en = case when suspendida_auto then null else suspendida_en end,
         suspendida_auto = false
   where id = p_empresa;
  return v_id;
end $$;

create or replace function public.plataforma_guardar_plan(p_clave text, p_nombre text, p_descripcion text, p_precio numeric,
                                                          p_moneda text, p_max_empleados int, p_max_sitios int,
                                                          p_max_usuarios int, p_dias_prueba int, p_dias_gracia int,
                                                          p_orden int, p_activo boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not es_plataforma_admin() then
    raise exception 'Sólo para la administración de la plataforma' using errcode = '42501';
  end if;
  insert into planes (clave, nombre, descripcion, precio_mensual, moneda, max_empleados, max_sitios, max_usuarios,
                      dias_prueba, dias_gracia, orden, activo)
  values (lower(p_clave), p_nombre, p_descripcion, p_precio, upper(coalesce(p_moneda, 'USD')), p_max_empleados, p_max_sitios,
          p_max_usuarios, p_dias_prueba, coalesce(p_dias_gracia, 7), coalesce(p_orden, 0), coalesce(p_activo, true))
  on conflict (clave) do update set
    nombre = excluded.nombre, descripcion = excluded.descripcion, precio_mensual = excluded.precio_mensual,
    moneda = excluded.moneda, max_empleados = excluded.max_empleados, max_sitios = excluded.max_sitios,
    max_usuarios = excluded.max_usuarios, dias_prueba = excluded.dias_prueba, dias_gracia = excluded.dias_gracia,
    orden = excluded.orden, activo = excluded.activo;
end $$;

-- ---------------------------------------------------------------------
-- Vencimientos (diario): avisa a 7, 3 y 1 día y suspende pasada la gracia
-- ---------------------------------------------------------------------
create or replace function public.revisar_vencimientos(p_hoy date default current_date)
returns int language plpgsql security definer set search_path = public as $$
declare r record; v_dias int; n int := 0;
begin
  for r in
    select e.id, e.vence_el, pl.nombre as plan_nombre, pl.dias_prueba is not null as prueba, pl.dias_gracia
      from empresas e join planes pl on pl.clave = e.plan
     where e.activa and e.vence_el is not null
  loop
    v_dias := r.vence_el - p_hoy;
    if v_dias in (7, 3, 1) then
      perform notificar(r.id, 'configuracion.gestionar', 'plan',
        case when r.prueba then 'La prueba de Jornix termina en ' else 'El plan ' || r.plan_nombre || ' vence en ' end
          || v_dias || case when v_dias = 1 then ' día' else ' días' end,
        'Para seguir usando el sistema sin cortes, comunicate con Jornix para renovar.', '/panel/configuracion#plan');
    elsif p_hoy > r.vence_el + r.dias_gracia then
      update empresas
         set activa = false, suspendida_auto = true, suspendida_en = now(),
             suspendida_motivo = case when r.prueba then 'Terminó el período de prueba' else 'Venció el plan sin registrar el pago' end
       where id = r.id;
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
revoke all on function public.revisar_vencimientos(date) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('jornix-revisar-vencimientos', '30 9 * * *', 'select public.revisar_vencimientos()');
  end if;
exception when others then
  raise notice 'pg_cron no disponible: %', sqlerrm;
end $$;

-- ---------------------------------------------------------------------
-- Logos: bucket público, cada empresa escribe sólo en su carpeta
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('logos', 'logos', true, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists logos_leer on storage.objects;
create policy logos_leer on storage.objects for select to authenticated
  using (bucket_id = 'logos' and (storage.foldername(name))[1] = auth_empresa_id()::text);
drop policy if exists logos_subir on storage.objects;
create policy logos_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'logos' and (storage.foldername(name))[1] = auth_empresa_id()::text
              and tiene_permiso('configuracion.gestionar'));
drop policy if exists logos_editar on storage.objects;
create policy logos_editar on storage.objects for update to authenticated
  using (bucket_id = 'logos' and (storage.foldername(name))[1] = auth_empresa_id()::text
         and tiene_permiso('configuracion.gestionar'));
drop policy if exists logos_borrar on storage.objects;
create policy logos_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'logos' and (storage.foldername(name))[1] = auth_empresa_id()::text
         and tiene_permiso('configuracion.gestionar'));

-- ---------------------------------------------------------------------
-- Permisos de ejecución
-- ---------------------------------------------------------------------
revoke all on function public.mi_plan() from public, anon;
revoke all on function public.plataforma_empresas() from public, anon;
revoke all on function public.plataforma_pagos(uuid) from public, anon;
revoke all on function public.plataforma_cambiar_estado(uuid, boolean, text) from public, anon;
revoke all on function public.plataforma_cambiar_plan(uuid, text, date) from public, anon;
revoke all on function public.plataforma_registrar_pago(uuid, numeric, text, date, text, text, date) from public, anon;
revoke all on function public.plataforma_guardar_plan(text, text, text, numeric, text, int, int, int, int, int, int, boolean) from public, anon;
grant execute on function public.mi_plan(), public.plataforma_empresas(), public.plataforma_pagos(uuid),
  public.plataforma_cambiar_estado(uuid, boolean, text), public.plataforma_cambiar_plan(uuid, text, date),
  public.plataforma_registrar_pago(uuid, numeric, text, date, text, text, date),
  public.plataforma_guardar_plan(text, text, text, numeric, text, int, int, int, int, int, int, boolean) to authenticated;
-- El login por subdominio lo consulta sin sesión: sólo nombre, código y logo de empresas activas
grant execute on function public.empresa_publica(text) to anon, authenticated;


-- #####################################################################
-- 0018_cobertura_turno_terminado.sql
-- #####################################################################
-- =====================================================================
-- Jornix · 0018 · Cobertura de turnos que ya terminaron
-- ---------------------------------------------------------------------
-- El turno de cobertura empieza en max(inicio del turno, ahora) y termina con el
-- original. Si el turno ya terminó (o le queda menos de 1 hora, la duración mínima
-- de un turno), el insert rompía las restricciones de `turnos` con un error técnico
-- ("violates check constraint turnos_check"). Ahora se avisa con un mensaje claro:
-- esas faltas no se cubren, se justifican.
-- =====================================================================

create or replace function public.asignar_cubrefaltas(p_falta uuid, p_empleado uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_falta faltas; v_turno turnos; v_inicio timestamptz; v_nuevo uuid;
begin
  perform exigir_permiso('cobertura.asignar');
  select * into v_falta from faltas where id = p_falta and empresa_id = auth_empresa_id() for update;
  if not found then raise exception 'Falta inexistente'; end if;
  if v_falta.estado not in ('abierta','sin_cubrir') then raise exception 'La falta ya fue resuelta'; end if;
  if not exists (select 1 from empleados where id = p_empleado and empresa_id = v_falta.empresa_id and estado = 'activo') then
    raise exception 'Cubrefaltas inválido';
  end if;
  select * into v_turno from turnos where id = v_falta.turno_id;

  v_inicio := greatest(v_turno.inicio, date_trunc('minute', now()));
  if v_turno.fin - v_inicio < interval '1 hour' then
    raise exception using message = case when v_turno.fin <= v_inicio
      then 'El turno ya terminó: no se puede cubrir. Si corresponde, justificá la falta.'
      else 'Al turno le queda menos de una hora: no se puede cubrir. Si corresponde, justificá la falta.' end;
  end if;

  insert into turnos (empresa_id, sitio_id, empleado_id, inicio, fin, pausa_min, estado, es_cobertura, turno_original_id, notas)
  values (v_turno.empresa_id, v_turno.sitio_id, p_empleado, v_inicio, v_turno.fin, v_turno.pausa_min,
          'planificado', true, v_turno.id, 'Cobertura de falta')
  returning id into v_nuevo;

  update faltas set estado = 'cubierta', cubrefaltas_id = p_empleado, turno_cobertura_id = v_nuevo,
                    resuelta_por = auth.uid(), resuelta_en = now()
   where id = p_falta;
  return v_nuevo;
end $$;
grant execute on function public.asignar_cubrefaltas(uuid, uuid) to authenticated;


-- #####################################################################
-- 0019_pedidos_reparto.sql
-- #####################################################################
-- =====================================================================
-- Jornix · 0019 · Pedidos con reparto, recepción firmada y control de consumo
-- ---------------------------------------------------------------------
-- Circuito:
--   1. El personal pide materiales (desde el QR del sitio o la app) → «pendiente».
--      Avisa a la oficina (quién pidió y qué) y, como copia, al repartidor.
--   2. La oficina modifica, rechaza o aprueba con fecha estimada de entrega
--      (48 hs, 72 hs… o una fecha) → «aprobado». Avisa al repartidor y a quien pidió.
--   3. El repartidor despacha (sale del depósito, se descuenta el stock y se arma
--      el remito) → «en_camino». Avisa a quien pidió.
--   4. El personal del sitio controla lo que le dejan contra lo pedido, marca lo
--      recibido y firma → «entregado» (o «parcial» si falta despachar). Queda la
--      fecha y la firma. Si recibe menos de lo despachado, avisa a la oficina.
--   5. Cada pedido se compara con lo entregado al sitio en los 3 meses anteriores:
--      si con este pedido el mes supera el promedio (más una tolerancia), el pedido
--      queda «observado» y se avisa a la oficina para revisar el motivo.
-- Rol nuevo «repartidor» (app de campo): ve los pedidos y los entrega.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Columnas y estados
-- ---------------------------------------------------------------------
alter table public.pedidos drop constraint if exists pedidos_estado_check;
alter table public.pedidos add constraint pedidos_estado_check
  check (estado in ('pendiente','aprobado','en_camino','parcial','entregado','rechazado','cancelado'));

alter table public.pedidos
  add column if not exists solicitante_nombre    text,
  add column if not exists entrega_estimada      date,
  add column if not exists plazo_horas           integer check (plazo_horas is null or plazo_horas between 1 and 2160),
  add column if not exists modificado            boolean not null default false,
  add column if not exists despachado_en         timestamptz,
  add column if not exists recibido_en           timestamptz,
  add column if not exists observado             boolean not null default false,
  add column if not exists observado_motivo      text,
  add column if not exists observado_revisado_por uuid references public.perfiles(id),
  add column if not exists observado_revisado_en timestamptz,
  add column if not exists observado_nota        text;

create index if not exists pedidos_observado_idx on public.pedidos (empresa_id) where observado and observado_revisado_en is null;
create index if not exists pedidos_empleado_idx on public.pedidos (empresa_id, empleado_id, created_at desc);
create index if not exists pedidos_sitio_idx on public.pedidos (empresa_id, sitio_id, created_at desc);

-- Quién pidió, como foto (el repartidor no ve legajos)
update public.pedidos p
   set solicitante_nombre = coalesce(
         (select trim(e.nombre || ' ' || coalesce(e.apellido, '')) from public.empleados e where e.id = p.empleado_id),
         (select pf.nombre from public.perfiles pf where pf.id = p.creado_por))
 where p.solicitante_nombre is null;

-- La entrega (remito) ahora puede salir «en camino» y la recibe el personal del sitio
alter table public.entregas alter column recibe_nombre drop not null;
alter table public.entregas
  add column if not exists estado                 text not null default 'recibida' check (estado in ('en_camino','recibida')),
  add column if not exists recibido_en            timestamptz,
  add column if not exists recibido_por           uuid references public.perfiles(id),
  add column if not exists firma_recepcion_path   text,
  add column if not exists recepcion_conforme     boolean,
  add column if not exists recepcion_observaciones text;
update public.entregas set recibido_en = created_at where recibido_en is null and estado = 'recibida';

alter table public.entrega_items add column if not exists cantidad_recibida numeric(14,3);

-- La oficina puede agregar materiales que no se pidieron (cantidad pedida 0)
alter table public.pedido_items drop constraint if exists pedido_items_cantidad_check;
alter table public.pedido_items add constraint pedido_items_cantidad_check check (cantidad >= 0);
alter table public.pedido_items add column if not exists agregado boolean not null default false;

-- Todo cambio pasa por las funciones: el personal sólo puede cancelar su pedido pendiente
revoke update on public.pedidos from authenticated;
grant update (estado) on public.pedidos to authenticated;

-- ---------------------------------------------------------------------
-- 2. Permisos del rol «repartidor»
-- ---------------------------------------------------------------------
create or replace function public.crear_roles_por_defecto(p_empresa uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  r record;
  v_rol uuid;
begin
  for r in select * from (values
    ('direccion', 'Dirección', 'panel', 'empresa', null::text[]),
    ('operaciones', 'Operaciones', 'panel', 'empresa', array[
      'panel.ver','mapa.ver','asistencia.ver','asistencia.corregir','turnos.ver','turnos.gestionar',
      'ausencias.ver','cobertura.asignar','licencias.aprobar','horas.ver','personal.ver',
      'pedidos.ver','pedidos.aprobar','stock.ver','checklists.gestionar','recorridos.gestionar',
      'reclamos.ver','reclamos.gestionar','reportes.ver']),
    ('administracion', 'Administración / RRHH', 'panel', 'empresa', array[
      'panel.ver','personal.ver','personal.gestionar','asistencia.ver','asistencia.corregir','horas.ver',
      'prenomina.ver','prenomina.generar','prenomina.validar','recibos.gestionar','ausencias.ver','licencias.aprobar',
      'turnos.ver','compras.gestionar','stock.ver','reportes.ver']),
    ('deposito', 'Depósito / Pañol', 'panel', 'empresa', array[
      'panel.ver','catalogo.gestionar','stock.ver','stock.mover','pedidos.ver','pedidos.aprobar',
      'pedidos.entregar','compras.gestionar']),
    ('comercial', 'Comercial', 'panel', 'empresa', array[
      'panel.ver','clientes.gestionar','cotizador.usar','prospectos.gestionar','reportes.ver','reclamos.ver']),
    ('supervisor', 'Supervisor', 'campo', 'zona', array[
      'fichaje.marcar','turnos.ver','ausencias.ver','cobertura.asignar','asistencia.ver',
      'pedidos.crear','pedidos.ver','pedidos.aprobar','recorridos.gestionar','checklists.ejecutar',
      'licencias.solicitar','reclamos.ver','recibos.firmar']),
    ('encargado', 'Encargado', 'campo', 'propio', array[
      'fichaje.marcar','checklists.ejecutar','pedidos.crear','licencias.solicitar','recibos.firmar']),
    ('operario', 'Operario', 'campo', 'propio', array[
      'fichaje.marcar','checklists.ejecutar','pedidos.crear','licencias.solicitar','recibos.firmar']),
    ('repartidor', 'Repartidor', 'campo', 'empresa', array[
      'pedidos.ver','pedidos.entregar','fichaje.marcar','recibos.firmar']),
    ('cliente', 'Cliente', 'portal', 'propio', array['reclamos.ver'])
  ) as t(clave, nombre, superficie, alcance, perms)
  loop
    insert into roles (empresa_id, clave, nombre, superficie, alcance, sistema)
    values (p_empresa, r.clave, r.nombre, r.superficie, r.alcance, true)
    on conflict (empresa_id, clave) do update set nombre = excluded.nombre
    returning id into v_rol;

    insert into rol_permisos (rol_id, permiso)
    select v_rol, p.clave from permisos p
     where r.perms is null or p.clave = any(r.perms)
    on conflict do nothing;
  end loop;
end $$;
revoke all on function public.crear_roles_por_defecto(uuid) from public, anon, authenticated;

-- Empresas existentes: se agrega el rol (no toca los demás roles ya personalizados)
do $$
declare e record; v_rol uuid;
begin
  for e in select id from public.empresas loop
    if not exists (select 1 from public.roles where empresa_id = e.id and clave = 'repartidor') then
      insert into public.roles (empresa_id, clave, nombre, superficie, alcance, sistema)
      values (e.id, 'repartidor', 'Repartidor', 'campo', 'empresa', true) returning id into v_rol;
      insert into public.rol_permisos (rol_id, permiso)
      select v_rol, p.clave from public.permisos p
       where p.clave in ('pedidos.ver','pedidos.entregar','fichaje.marcar','recibos.firmar')
      on conflict do nothing;
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 3. Control de consumo: este pedido contra los 3 meses anteriores
-- ---------------------------------------------------------------------
-- Por material: lo entregado al sitio en el mes en curso + este pedido, contra el
-- promedio mensual de los 3 meses calendario anteriores (se promedia sobre los
-- meses en que el sitio recibió materiales, así un sitio nuevo no queda observado).
-- También compara el gasto valorizado del mes contra el promedio de gasto.
create or replace function public._consumo_pedido(p_pedido uuid)
returns table (material_id uuid, material text, unidad text, pedido numeric, mes_actual numeric,
               promedio_3m numeric, costo_unitario numeric, meses_con_datos integer, tolerancia_pct numeric, excede boolean)
language sql stable security definer set search_path = public as $$
  with p as (
    select pe.*, e.zona_horaria as tz,
           greatest(coalesce((e.config->>'pedidos_tolerancia_pct')::numeric, 20), 0) as tol
      from pedidos pe join empresas e on e.id = pe.empresa_id
     where pe.id = p_pedido
  ), r as (
    select p.*, date_trunc('month', p.created_at at time zone p.tz) as mes0 from p
  ), lim as (
    select r.*, (r.mes0 at time zone r.tz) as desde_mes, ((r.mes0 - interval '3 months') at time zone r.tz) as desde_3m from r
  ), propias as (
    select en.id from entregas en, lim where en.pedido_id = lim.id
  ), cons as (
    select sm.material_id, sm.cantidad, sm.created_at, lim.desde_mes, lim.desde_3m, lim.tz
      from stock_movimientos sm, lim
     where sm.empresa_id = lim.empresa_id and sm.sitio_id = lim.sitio_id and sm.tipo = 'consumo'
       and sm.created_at >= lim.desde_3m
       and not (sm.referencia_tipo = 'entrega' and sm.referencia_id in (select id from propias))
  ), meses as (
    select count(distinct date_trunc('month', c.created_at at time zone c.tz))::int as n
      from cons c where c.created_at < c.desde_mes
  ), items as (
    select pi.material_id, sum(coalesce(pi.cantidad_aprobada, pi.cantidad)) as cant
      from pedido_items pi where pi.pedido_id = p_pedido group by pi.material_id
  )
  select i.material_id, m.nombre, m.unidad, i.cant,
         coalesce((select sum(c.cantidad) from cons c where c.material_id = i.material_id and c.created_at >= c.desde_mes), 0),
         round(coalesce((select sum(c.cantidad) from cons c where c.material_id = i.material_id and c.created_at < c.desde_mes), 0)
               / greatest((select n from meses), 1), 3),
         coalesce(m.costo_unitario, 0),
         (select n from meses),
         (select tol from lim),
         false
    from items i join materiales m on m.id = i.material_id
$$;
revoke all on function public._consumo_pedido(uuid) from public, anon, authenticated;

-- Cantidad para los avisos: 2,5 / 10 (sin ceros de más)
create or replace function public._num(x numeric) returns text
language sql immutable as $$ select replace(trim_scale(round(x, 3))::text, '.', ',') $$;
revoke all on function public._num(numeric) from public, anon, authenticated;

-- Regla (igual que evaluarConsumo() en lib/domain/pedidos.ts)
create or replace function public._excede(p_mes numeric, p_pedido numeric, p_promedio numeric, p_tol numeric)
returns boolean language sql immutable as $$
  select coalesce(p_promedio, 0) > 0 and coalesce(p_mes, 0) + coalesce(p_pedido, 0) > p_promedio * (1 + coalesce(p_tol, 0) / 100.0)
$$;
revoke all on function public._excede(numeric, numeric, numeric, numeric) from public, anon, authenticated;

-- Para la oficina, el repartidor y quien pidió
create or replace function public.analisis_consumo_pedido(p_pedido uuid)
returns table (material_id uuid, material text, unidad text, pedido numeric, mes_actual numeric,
               promedio_3m numeric, costo_unitario numeric, meses_con_datos integer, tolerancia_pct numeric, excede boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from pedidos where id = p_pedido and empresa_id = auth_empresa_id()
                   and (creado_por = auth.uid() or tiene_algun_permiso(array['pedidos.ver','pedidos.aprobar','pedidos.entregar','reportes.ver']))) then
    raise exception 'Pedido inexistente';
  end if;
  return query
    select c.material_id, c.material, c.unidad, c.pedido, c.mes_actual, c.promedio_3m, c.costo_unitario,
           c.meses_con_datos, c.tolerancia_pct, _excede(c.mes_actual, c.pedido, c.promedio_3m, c.tolerancia_pct)
      from _consumo_pedido(p_pedido) c order by c.material;
end $$;
revoke all on function public.analisis_consumo_pedido(uuid) from public, anon;
grant execute on function public.analisis_consumo_pedido(uuid) to authenticated;

-- Marca u observa el pedido; avisa a la oficina cuando pasa a observado
create or replace function public._evaluar_pedido(p_pedido uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v pedidos; v_motivo text; v_gasto_mes numeric; v_gasto_prom numeric; v_gasto_ped numeric; v_tol numeric;
begin
  select * into v from pedidos where id = p_pedido;
  if not found then return; end if;

  select string_agg(format('%s: %s %s en el mes con este pedido, promedio %s', c.material,
                           _num(c.mes_actual + c.pedido), c.unidad,
                           _num(c.promedio_3m)), '; ' order by c.material),
         sum(c.mes_actual * c.costo_unitario), sum(c.promedio_3m * c.costo_unitario), sum(c.pedido * c.costo_unitario),
         max(c.tolerancia_pct)
    into v_motivo, v_gasto_mes, v_gasto_prom, v_gasto_ped, v_tol
    from _consumo_pedido(p_pedido) c
   where _excede(c.mes_actual, c.pedido, c.promedio_3m, c.tolerancia_pct);

  if v_motivo is null then
    update pedidos set observado = false, observado_motivo = null where id = p_pedido and observado and observado_revisado_en is null;
    return;
  end if;

  update pedidos set observado = true, observado_motivo = 'Por encima de los últimos 3 meses — ' || v_motivo where id = p_pedido;
  if not v.observado then
    perform notificar(v.empresa_id, 'pedidos.aprobar', 'pedido',
      'Pedido #' || v.numero || ' observado: se está pidiendo más que los últimos 3 meses',
      (select nombre from sitios where id = v.sitio_id) || ' · ' || coalesce(v.solicitante_nombre, '') || ' · ' || v_motivo,
      '/pedido/' || v.id);
  end if;
end $$;
revoke all on function public._evaluar_pedido(uuid) from public, anon, authenticated;

-- Resumen «3 × Lavandina, 2 × Trapos…» para los avisos
create or replace function public._resumen_items(p_pedido uuid) returns text
language sql stable security definer set search_path = public as $$
  select string_agg(_num(coalesce(pi.cantidad_aprobada, pi.cantidad)) || ' × ' || m.nombre, ', ' order by m.nombre)
    from pedido_items pi join materiales m on m.id = pi.material_id
   where pi.pedido_id = p_pedido and coalesce(pi.cantidad_aprobada, pi.cantidad) > 0
$$;
revoke all on function public._resumen_items(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Crear: el aviso sale con los materiales (antes salía sin ellos)
-- ---------------------------------------------------------------------
drop trigger if exists trg_notificar_pedido on public.pedidos;

create or replace function public.crear_pedido(p_sitio uuid, p_prioridad text, p_fecha date,
  p_observaciones text, p_items jsonb, p_id_local text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_emp uuid := auth_empresa_id(); it jsonb; v pedidos; v_sitio text; v_quien text; v_cant numeric;
begin
  perform exigir_permiso('pedidos.crear');
  if p_id_local is not null then
    select id into v_id from pedidos where empresa_id = v_emp and id_local = p_id_local;
    if found then return v_id; end if;
  end if;
  if jsonb_array_length(coalesce(p_items,'[]')) = 0 then raise exception 'El pedido no tiene materiales'; end if;
  select nombre into v_sitio from sitios where id = p_sitio and empresa_id = v_emp;
  if not found then raise exception 'Sitio inválido'; end if;

  v_quien := coalesce((select trim(e.nombre || ' ' || coalesce(e.apellido, '')) from empleados e where e.id = auth_empleado_id()),
                      (select nombre from perfiles where id = auth.uid()));

  insert into pedidos (empresa_id, sitio_id, empleado_id, prioridad, fecha_necesaria, observaciones, id_local, solicitante_nombre)
  values (v_emp, p_sitio, auth_empleado_id(), coalesce(p_prioridad,'normal'), p_fecha, p_observaciones, p_id_local, v_quien)
  returning * into v;
  v_id := v.id;

  for it in select * from jsonb_array_elements(p_items) loop
    v_cant := (it->>'cantidad')::numeric;
    continue when v_cant is null or v_cant <= 0;
    if not exists (select 1 from materiales where id = (it->>'material_id')::uuid and empresa_id = v_emp) then
      raise exception 'Material inválido';
    end if;
    insert into pedido_items (empresa_id, pedido_id, material_id, cantidad)
    values (v_emp, v_id, (it->>'material_id')::uuid, v_cant);
  end loop;
  if not exists (select 1 from pedido_items where pedido_id = v_id) then raise exception 'El pedido no tiene materiales'; end if;

  -- Original a la oficina; copia al repartidor
  perform notificar(v_emp, 'pedidos.aprobar', 'pedido', 'Pedido #' || v.numero || ' por aprobar · ' || v_sitio,
    coalesce(v_quien, 'Sin nombre') || ' pidió: ' || _resumen_items(v_id) || ' · prioridad ' || v.prioridad, '/pedido/' || v_id);
  perform notificar(v_emp, 'pedidos.entregar', 'pedido', 'Nuevo pedido #' || v.numero || ' de ' || v_sitio || ' (en revisión)',
    coalesce(v_quien, 'Sin nombre') || ' pidió: ' || _resumen_items(v_id), '/pedido/' || v_id);

  perform _evaluar_pedido(v_id);
  return v_id;
end $$;
grant execute on function public.crear_pedido(uuid, text, date, text, jsonb, text) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Aprobar (con cambios y fecha estimada) / rechazar
-- ---------------------------------------------------------------------
-- p_items: [{"id": pedido_item_id, "cantidad_aprobada": n}] y para agregar
--          [{"material_id": uuid, "cantidad_aprobada": n}]
create or replace function public.aprobar_pedido(p_pedido uuid, p_items jsonb default null,
  p_plazo_horas integer default null, p_entrega date default null, p_nota text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v pedidos; it jsonb; v_cant numeric; v_mod boolean := false; v_tz text; v_fecha date; v_sitio text; v_cuando text;
begin
  perform exigir_permiso('pedidos.aprobar');
  select * into v from pedidos where id = p_pedido and empresa_id = auth_empresa_id() for update;
  if not found then raise exception 'Pedido inexistente'; end if;
  if v.estado <> 'pendiente' then raise exception 'El pedido ya fue resuelto'; end if;
  if not (auth_alcance() = 'empresa' or sitio_en_alcance(v.sitio_id)) then raise exception 'El sitio no está en tu zona'; end if;

  update pedido_items set cantidad_aprobada = cantidad where pedido_id = p_pedido;
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]')) loop
    v_cant := greatest(coalesce((it->>'cantidad_aprobada')::numeric, 0), 0);
    if it ? 'id' and nullif(it->>'id', '') is not null then
      update pedido_items set cantidad_aprobada = v_cant
       where id = (it->>'id')::uuid and pedido_id = p_pedido and cantidad <> v_cant;
      if found then v_mod := true; end if;
    elsif v_cant > 0 then
      if not exists (select 1 from materiales where id = (it->>'material_id')::uuid and empresa_id = v.empresa_id) then
        raise exception 'Material inválido';
      end if;
      insert into pedido_items (empresa_id, pedido_id, material_id, cantidad, cantidad_aprobada, agregado)
      values (v.empresa_id, p_pedido, (it->>'material_id')::uuid, 0, v_cant, true);
      v_mod := true;
    end if;
  end loop;
  if not exists (select 1 from pedido_items where pedido_id = p_pedido and cantidad_aprobada > 0) then
    raise exception 'No quedó nada para entregar: rechazá el pedido';
  end if;

  select zona_horaria into v_tz from empresas where id = v.empresa_id;
  v_fecha := case when p_plazo_horas is not null then ((now() + make_interval(hours => p_plazo_horas)) at time zone v_tz)::date
                  else p_entrega end;
  if v_fecha is not null and v_fecha < (now() at time zone v_tz)::date then raise exception 'La fecha de entrega ya pasó'; end if;

  update pedidos set estado = 'aprobado', aprobado_por = auth.uid(), aprobado_en = now(), modificado = v_mod,
         entrega_estimada = v_fecha, plazo_horas = p_plazo_horas,
         observado_nota = coalesce(nullif(trim(p_nota), ''), observado_nota)
   where id = p_pedido;
  perform _evaluar_pedido(p_pedido);
  -- Si sigue observado y la oficina dejó el motivo al aprobar, queda revisado
  if nullif(trim(p_nota), '') is not null then
    update pedidos set observado_revisado_por = auth.uid(), observado_revisado_en = now()
     where id = p_pedido and observado and observado_revisado_en is null;
  end if;

  v_sitio := (select nombre from sitios where id = v.sitio_id);
  v_cuando := case when p_plazo_horas is not null then 'en ' || p_plazo_horas || ' hs (' || to_char(v_fecha, 'DD/MM') || ')'
                   when v_fecha is not null then 'el ' || to_char(v_fecha, 'DD/MM') else 'sin fecha estimada' end;
  perform notificar(v.empresa_id, 'pedidos.entregar', 'pedido',
    'Pedido #' || v.numero || ' aprobado: listo para entregar en ' || v_sitio,
    'Pidió ' || coalesce(v.solicitante_nombre, '—') || ' · entrega ' || v_cuando || ' · ' || _resumen_items(p_pedido), '/pedido/' || v.id);
  if v.creado_por is not null then
    perform notificar(v.empresa_id, null, 'pedido', 'Tu pedido #' || v.numero || ' fue aprobado' || case when v_mod then ' con cambios' else '' end,
      'Entrega ' || v_cuando || ' · ' || _resumen_items(p_pedido), '/campo/pedidos', v.creado_por);
  end if;
end $$;
revoke all on function public.aprobar_pedido(uuid, jsonb, integer, date, text) from public, anon;
grant execute on function public.aprobar_pedido(uuid, jsonb, integer, date, text) to authenticated;

-- La función anterior queda para compatibilidad; ahora aprueba por la nueva y avisa al rechazar
create or replace function public.resolver_pedido(p_pedido uuid, p_aprobar boolean, p_items jsonb default null,
  p_motivo text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v pedidos;
begin
  perform exigir_permiso('pedidos.aprobar');
  if p_aprobar then
    perform aprobar_pedido(p_pedido, p_items);
    return;
  end if;
  select * into v from pedidos where id = p_pedido and empresa_id = auth_empresa_id() for update;
  if not found then raise exception 'Pedido inexistente'; end if;
  if v.estado <> 'pendiente' then raise exception 'El pedido ya fue resuelto'; end if;
  if not (auth_alcance() = 'empresa' or sitio_en_alcance(v.sitio_id)) then raise exception 'El sitio no está en tu zona'; end if;
  if coalesce(trim(p_motivo),'') = '' then raise exception 'Indique el motivo del rechazo'; end if;
  update pedidos set estado = 'rechazado', motivo_rechazo = p_motivo, aprobado_por = auth.uid(), aprobado_en = now()
   where id = p_pedido;
  if v.creado_por is not null then
    perform notificar(v.empresa_id, null, 'pedido', 'Tu pedido #' || v.numero || ' fue rechazado', p_motivo, '/campo/pedidos', v.creado_por);
  end if;
end $$;
grant execute on function public.resolver_pedido(uuid, boolean, jsonb, text) to authenticated;

-- La oficina deja constancia de por qué se aceptó un pedido observado
create or replace function public.revisar_observado(p_pedido uuid, p_nota text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform exigir_permiso('pedidos.aprobar');
  if coalesce(trim(p_nota), '') = '' then raise exception 'Escribí el motivo'; end if;
  update pedidos set observado_revisado_por = auth.uid(), observado_revisado_en = now(), observado_nota = trim(p_nota)
   where id = p_pedido and empresa_id = auth_empresa_id() and observado;
  if not found then raise exception 'El pedido no está observado'; end if;
end $$;
revoke all on function public.revisar_observado(uuid, text) from public, anon;
grant execute on function public.revisar_observado(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Despachar (repartidor): sale del depósito → «en_camino»
-- ---------------------------------------------------------------------
-- p_items: [{"id": pedido_item_id, "cantidad": n}]
create or replace function public._despachar(p_pedido uuid, p_deposito uuid, p_items jsonb, p_avisar boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare v pedidos; v_entrega uuid; it jsonb; pi pedido_items; v_cant numeric; v_costo numeric; v_num integer;
begin
  select * into v from pedidos where id = p_pedido and empresa_id = auth_empresa_id() for update;
  if not found then raise exception 'Pedido inexistente'; end if;
  if v.estado not in ('aprobado','parcial') then raise exception 'El pedido no está aprobado'; end if;
  if not exists (select 1 from depositos where id = p_deposito and empresa_id = v.empresa_id) then
    raise exception 'Depósito inválido';
  end if;

  insert into entregas (empresa_id, pedido_id, deposito_id, estado)
  values (v.empresa_id, p_pedido, p_deposito, 'en_camino')
  returning id, numero into v_entrega, v_num;

  for it in select * from jsonb_array_elements(coalesce(p_items, '[]')) loop
    v_cant := (it->>'cantidad')::numeric;
    continue when v_cant is null or v_cant <= 0;
    select * into pi from pedido_items where id = (it->>'id')::uuid and pedido_id = p_pedido for update;
    if not found then raise exception 'Ítem inválido'; end if;
    if pi.cantidad_entregada + v_cant > coalesce(pi.cantidad_aprobada, pi.cantidad) then
      raise exception 'Se intenta entregar más de lo aprobado';
    end if;
    select costo_unitario into v_costo from materiales where id = pi.material_id;
    insert into entrega_items (empresa_id, entrega_id, pedido_item_id, material_id, cantidad)
    values (v.empresa_id, v_entrega, pi.id, pi.material_id, v_cant);
    insert into stock_movimientos (empresa_id, tipo, material_id, deposito_id, cantidad, costo_unitario,
                                   sitio_id, referencia_tipo, referencia_id)
    values (v.empresa_id, 'consumo', pi.material_id, p_deposito, v_cant, v_costo, v.sitio_id, 'entrega', v_entrega);
    update pedido_items set cantidad_entregada = cantidad_entregada + v_cant where id = pi.id;
  end loop;
  if not exists (select 1 from entrega_items where entrega_id = v_entrega) then
    raise exception 'La entrega no tiene cantidades';
  end if;

  update pedidos set estado = 'en_camino', despachado_en = now() where id = p_pedido;
  if p_avisar and v.creado_por is not null then
    perform notificar(v.empresa_id, null, 'pedido', 'Tu pedido #' || v.numero || ' está en camino',
      'Cuando llegue, controlalo y firmá la recepción · remito #' || v_num, '/campo/pedidos', v.creado_por);
  end if;
  return v_entrega;
end $$;
revoke all on function public._despachar(uuid, uuid, jsonb, boolean) from public, anon, authenticated;

create or replace function public.despachar_pedido(p_pedido uuid, p_deposito uuid, p_items jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
begin
  perform exigir_permiso('pedidos.entregar');
  return _despachar(p_pedido, p_deposito, p_items, true);
end $$;
revoke all on function public.despachar_pedido(uuid, uuid, jsonb) from public, anon;
grant execute on function public.despachar_pedido(uuid, uuid, jsonb) to authenticated;

-- Entrega en mano desde el panel (con firma en el momento): queda recibida
create or replace function public.entregar_pedido(p_pedido uuid, p_deposito uuid, p_items jsonb,
  p_recibe_nombre text, p_firma_path text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_entrega uuid; v pedidos; v_pend numeric;
begin
  perform exigir_permiso('pedidos.entregar');
  if coalesce(trim(p_recibe_nombre),'') = '' then raise exception 'Indique quién recibe'; end if;
  v_entrega := _despachar(p_pedido, p_deposito, p_items, false);
  update entregas set estado = 'recibida', recibe_nombre = p_recibe_nombre, firma_path = p_firma_path,
         firma_recepcion_path = p_firma_path, recibido_en = now(), recepcion_conforme = true
   where id = v_entrega;
  update entrega_items set cantidad_recibida = cantidad where entrega_id = v_entrega;
  select coalesce(sum(coalesce(cantidad_aprobada, cantidad) - cantidad_entregada), 0) into v_pend
    from pedido_items where pedido_id = p_pedido;
  update pedidos set estado = case when v_pend <= 0 then 'entregado' else 'parcial' end, recibido_en = now()
   where id = p_pedido;
  return v_entrega;
end $$;
grant execute on function public.entregar_pedido(uuid, uuid, jsonb, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 7. Recepción en el sitio: controla, firma y queda la fecha
-- ---------------------------------------------------------------------
create or replace function public._puede_recibir(v pedidos) returns boolean
language sql stable security definer set search_path = public as $$
  select v.empresa_id = auth_empresa_id() and (
    v.creado_por = auth.uid()
    or exists (select 1 from empleado_sitios es where es.empleado_id = auth_empleado_id() and es.sitio_id = v.sitio_id)
    or (tiene_permiso('pedidos.aprobar') and (auth_alcance() = 'empresa' or sitio_en_alcance(v.sitio_id))))
$$;
revoke all on function public._puede_recibir(pedidos) from public, anon, authenticated;

-- Remitos en camino que me toca recibir (los que pedí o de los sitios donde trabajo)
create or replace function public.pedidos_por_recibir() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x->>'despachado_en'), '[]'::jsonb) from (
    select jsonb_build_object(
      'entrega_id', en.id, 'remito', en.numero, 'despachado_en', en.created_at,
      'pedido_id', p.id, 'numero', p.numero, 'sitio', s.nombre, 'solicitante', p.solicitante_nombre,
      'pedido_en', p.created_at, 'entrega_estimada', p.entrega_estimada,
      'repartidor', (select nombre from perfiles where id = en.entregado_por),
      'items', (select jsonb_agg(jsonb_build_object('id', ei.id, 'material', m.nombre, 'unidad', m.unidad,
                       'despachado', ei.cantidad, 'pedido', pi.cantidad, 'aprobado', pi.cantidad_aprobada) order by m.nombre)
                  from entrega_items ei join pedido_items pi on pi.id = ei.pedido_item_id join materiales m on m.id = ei.material_id
                 where ei.entrega_id = en.id)) as x
      from entregas en join pedidos p on p.id = en.pedido_id join sitios s on s.id = p.sitio_id
     where en.estado = 'en_camino' and p.empresa_id = auth_empresa_id() and _puede_recibir(p)
  ) t
$$;
revoke all on function public.pedidos_por_recibir() from public, anon;
grant execute on function public.pedidos_por_recibir() to authenticated;

-- p_items: [{"id": entrega_item_id, "cantidad": n recibida}]
create or replace function public.confirmar_recepcion(p_entrega uuid, p_items jsonb, p_firma_path text,
  p_observaciones text default null) returns void
language plpgsql security definer set search_path = public as $$
declare en entregas; v pedidos; it jsonb; ei entrega_items; v_cant numeric; v_conforme boolean := true;
        v_pend numeric; v_faltan text; v_quien text;
begin
  select * into en from entregas where id = p_entrega and empresa_id = auth_empresa_id() for update;
  if not found then raise exception 'Remito inexistente'; end if;
  select * into v from pedidos where id = en.pedido_id for update;
  if not _puede_recibir(v) then raise exception 'No podés recibir este pedido'; end if;
  if en.estado <> 'en_camino' then raise exception 'Este remito ya fue recibido'; end if;
  if coalesce(p_firma_path, '') = '' then raise exception 'Falta tu firma'; end if;

  update entrega_items set cantidad_recibida = cantidad where entrega_id = p_entrega;
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]')) loop
    v_cant := (it->>'cantidad')::numeric;
    continue when v_cant is null;
    select * into ei from entrega_items where id = (it->>'id')::uuid and entrega_id = p_entrega;
    if not found then raise exception 'Ítem inválido'; end if;
    if v_cant < 0 or v_cant > ei.cantidad then raise exception 'La cantidad recibida no puede superar la despachada'; end if;
    update entrega_items set cantidad_recibida = v_cant where id = ei.id;
  end loop;

  select string_agg(_num(ei2.cantidad - ei2.cantidad_recibida) || ' × ' || m.nombre, ', ')
    into v_faltan
    from entrega_items ei2 join materiales m on m.id = ei2.material_id
   where ei2.entrega_id = p_entrega and ei2.cantidad_recibida < ei2.cantidad;
  v_conforme := v_faltan is null;
  if not v_conforme and coalesce(trim(p_observaciones), '') = '' then
    raise exception 'Contá qué pasó con lo que falta';
  end if;

  v_quien := coalesce((select trim(e.nombre || ' ' || coalesce(e.apellido, '')) from empleados e where e.id = auth_empleado_id()),
                      (select nombre from perfiles where id = auth.uid()));
  update entregas set estado = 'recibida', recibido_en = now(), recibido_por = auth.uid(), recibe_nombre = v_quien,
         firma_recepcion_path = p_firma_path, firma_path = coalesce(firma_path, p_firma_path),
         recepcion_conforme = v_conforme, recepcion_observaciones = nullif(trim(p_observaciones), '')
   where id = p_entrega;

  select coalesce(sum(coalesce(cantidad_aprobada, cantidad) - cantidad_entregada), 0) into v_pend
    from pedido_items where pedido_id = v.id;
  update pedidos set recibido_en = now(),
         estado = case when exists (select 1 from entregas where pedido_id = v.id and estado = 'en_camino') then 'en_camino'
                       when v_pend <= 0 then 'entregado' else 'parcial' end
   where id = v.id;

  if v_conforme then
    perform notificar(v.empresa_id, 'pedidos.entregar', 'pedido', 'Pedido #' || v.numero || ' recibido conforme',
      coalesce(v_quien, '') || ' firmó la recepción del remito #' || en.numero, '/pedido/' || v.id);
  else
    perform notificar(v.empresa_id, 'pedidos.aprobar', 'pedido', 'Pedido #' || v.numero || ' recibido con diferencias',
      coalesce(v_quien, '') || ' no recibió: ' || v_faltan || ' · ' || coalesce(p_observaciones, ''), '/pedido/' || v.id);
  end if;
end $$;
revoke all on function public.confirmar_recepcion(uuid, jsonb, text, text) from public, anon;
grant execute on function public.confirmar_recepcion(uuid, jsonb, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 8. Lecturas del personal: sus pedidos con remitos e ítems recibidos
-- ---------------------------------------------------------------------
create policy entregas_propias on public.entregas for select to authenticated
  using (exists (select 1 from pedidos p where p.id = pedido_id and p.creado_por = auth.uid()));
create policy entrega_items_propios on public.entrega_items for select to authenticated
  using (exists (select 1 from entregas en join pedidos p on p.id = en.pedido_id
                  where en.id = entrega_id and p.creado_por = auth.uid()));

notify pgrst, 'reload schema';


-- #####################################################################
-- 0020_plazo_reparto.sql
-- #####################################################################
-- =====================================================================
-- Jornix · 0020 · Plazo máximo de reparto y alertas de urgencia
-- ---------------------------------------------------------------------
-- Cuando la oficina aprueba (o modifica y aprueba) un pedido, queda «en proceso»
-- y corre un plazo máximo para entregarlo (7 días por defecto, configurable con
-- `pedidos_dias_reparto`). El repartidor elige cuándo lo lleva (24/48/72 hs… o una
-- fecha) dentro de ese plazo. Un día antes del vencimiento se avisa al repartidor y
-- a la oficina; vencido, el pedido pasa a «urgente de reparto» y se vuelve a avisar.
-- =====================================================================

alter table public.pedidos
  add column if not exists limite_entrega    timestamptz,
  add column if not exists plazo_fijado_por  uuid references public.perfiles(id),
  add column if not exists alerta_previa_en  timestamptz,
  add column if not exists vencido_en        timestamptz;

create index if not exists pedidos_reparto_abierto_idx on public.pedidos (limite_entrega)
  where estado in ('aprobado','parcial','en_camino');

create or replace function public._dias_reparto(p_empresa uuid) returns integer
language sql stable security definer set search_path = public as $$
  select greatest(1, least(60, coalesce((config->>'pedidos_dias_reparto')::int, 7))) from empresas where id = p_empresa
$$;
revoke all on function public._dias_reparto(uuid) from public, anon, authenticated;

-- Pedidos ya aprobados: el plazo corre desde su aprobación
update public.pedidos set limite_entrega = aprobado_en + make_interval(days => public._dias_reparto(empresa_id))
 where limite_entrega is null and aprobado_en is not null and estado in ('aprobado','parcial','en_camino');

-- Al pasar a «en proceso» arranca el plazo; la fecha estimada no puede pasarse de él
create or replace function public._pedido_plazo_reparto() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_tz text; v_lim date;
begin
  if new.estado = 'aprobado' and old.estado = 'pendiente' then
    new.limite_entrega := now() + make_interval(days => _dias_reparto(new.empresa_id));
  end if;
  if new.entrega_estimada is not null and new.limite_entrega is not null
     and new.entrega_estimada is distinct from old.entrega_estimada then
    select zona_horaria into v_tz from empresas where id = new.empresa_id;
    v_lim := (new.limite_entrega at time zone v_tz)::date;
    if new.entrega_estimada > v_lim then
      raise exception 'La entrega no puede pasar el plazo máximo de reparto (%)', to_char(v_lim, 'DD/MM');
    end if;
  end if;
  return new;
end $$;
revoke all on function public._pedido_plazo_reparto() from public, anon, authenticated;
drop trigger if exists trg_pedido_plazo_reparto on public.pedidos;
create trigger trg_pedido_plazo_reparto before update on public.pedidos
  for each row execute function public._pedido_plazo_reparto();

-- El repartidor elige cuándo lo lleva (dentro del plazo máximo)
create or replace function public.fijar_plazo_reparto(p_pedido uuid, p_plazo_horas integer default null, p_fecha date default null)
returns date language plpgsql security definer set search_path = public as $$
declare v pedidos; v_tz text; v_fecha date; v_cuando text;
begin
  perform exigir_permiso('pedidos.entregar');
  select * into v from pedidos where id = p_pedido and empresa_id = auth_empresa_id() for update;
  if not found then raise exception 'Pedido inexistente'; end if;
  if v.estado not in ('aprobado','parcial','en_camino') then raise exception 'El pedido no está en proceso'; end if;
  if p_plazo_horas is null and p_fecha is null then raise exception 'Elegí cuándo lo llevás'; end if;
  if p_plazo_horas is not null and p_plazo_horas not between 1 and 1440 then raise exception 'Plazo inválido'; end if;
  select zona_horaria into v_tz from empresas where id = v.empresa_id;
  v_fecha := coalesce(((now() + make_interval(hours => p_plazo_horas)) at time zone v_tz)::date, p_fecha);
  if v_fecha < (now() at time zone v_tz)::date then raise exception 'La fecha ya pasó'; end if;

  update pedidos set entrega_estimada = v_fecha, plazo_horas = p_plazo_horas, plazo_fijado_por = auth.uid()
   where id = p_pedido;

  v_cuando := case when p_plazo_horas is not null then 'en ' || p_plazo_horas || ' hs (' || to_char(v_fecha, 'DD/MM') || ')'
                   else 'el ' || to_char(v_fecha, 'DD/MM') end;
  if v.creado_por is not null then
    perform notificar(v.empresa_id, null, 'pedido', 'Tu pedido #' || v.numero || ' llega ' || v_cuando,
      'El repartidor fijó la fecha de entrega', '/campo/pedidos', v.creado_por);
  end if;
  perform notificar(v.empresa_id, 'pedidos.aprobar', 'pedido', 'Pedido #' || v.numero || ': el repartidor lo lleva ' || v_cuando,
    (select nombre from sitios where id = v.sitio_id), '/pedido/' || v.id);
  return v_fecha;
end $$;
revoke all on function public.fijar_plazo_reparto(uuid, integer, date) from public, anon;
grant execute on function public.fijar_plazo_reparto(uuid, integer, date) to authenticated;

-- Avisos de plazo (pg_cron cada hora; también se puede llamar a mano)
create or replace function public.revisar_repartos() returns integer
language plpgsql security definer set search_path = public as $$
declare p record; n integer := 0; v_sitio text; v_tz text;
begin
  -- Falta 1 día
  for p in select * from pedidos
            where estado in ('aprobado','parcial','en_camino') and alerta_previa_en is null
              and limite_entrega > now() and limite_entrega <= now() + interval '24 hours'
  loop
    select nombre into v_sitio from sitios where id = p.sitio_id;
    select zona_horaria into v_tz from empresas where id = p.empresa_id;
    update pedidos set alerta_previa_en = now() where id = p.id;
    perform notificar(p.empresa_id, 'pedidos.entregar', 'pedido',
      'Pedido #' || p.numero || ': queda 1 día para entregarlo en ' || v_sitio,
      'Vence el ' || to_char(p.limite_entrega at time zone v_tz, 'DD/MM HH24:MI') || ' · pidió ' || coalesce(p.solicitante_nombre, '—'), '/pedido/' || p.id);
    perform notificar(p.empresa_id, 'pedidos.aprobar', 'pedido',
      'Pedido #' || p.numero || ' de ' || v_sitio || ' vence mañana sin entregar',
      'Plazo máximo de reparto: ' || to_char(p.limite_entrega at time zone v_tz, 'DD/MM HH24:MI'), '/pedido/' || p.id);
    n := n + 1;
  end loop;

  -- Vencido: urgente de reparto
  for p in select * from pedidos
            where estado in ('aprobado','parcial','en_camino') and vencido_en is null and limite_entrega <= now()
  loop
    select nombre into v_sitio from sitios where id = p.sitio_id;
    update pedidos set vencido_en = now(), prioridad = 'urgente', alerta_previa_en = coalesce(alerta_previa_en, now()) where id = p.id;
    perform notificar(p.empresa_id, 'pedidos.entregar', 'pedido',
      'URGENTE: pedido #' || p.numero || ' de ' || v_sitio || ' pasó el plazo de ' || _dias_reparto(p.empresa_id) || ' días',
      'Pidió ' || coalesce(p.solicitante_nombre, '—') || ' · ' || _resumen_items(p.id), '/pedido/' || p.id);
    perform notificar(p.empresa_id, 'pedidos.aprobar', 'pedido',
      'URGENTE: pedido #' || p.numero || ' de ' || v_sitio || ' sin entregar hace más de ' || _dias_reparto(p.empresa_id) || ' días',
      'Quedó como urgente de reparto · pidió ' || coalesce(p.solicitante_nombre, '—'), '/pedido/' || p.id);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.revisar_repartos() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('jornix-revisar-repartos', '23 * * * *', 'select public.revisar_repartos()');
  end if;
exception when others then
  raise notice 'pg_cron no disponible: %', sqlerrm;
end $$;

notify pgrst, 'reload schema';


-- #####################################################################
-- 0021_avisos_push_whatsapp.sql
-- #####################################################################
-- =====================================================================
-- Jornix · 0021 · Avisos por notificación push y WhatsApp
-- ---------------------------------------------------------------------
-- Cada aviso que genera notificar() (campana del panel y de campo) también
-- puede llegar al celular o al navegador:
--  * push: el usuario lo activa en cada dispositivo (suscripciones_push).
--  * WhatsApp: la Dirección lo habilita para la empresa (config.whatsapp_activo)
--    y cada usuario lo activa con su número (preferencias_aviso).
-- Al crearse un aviso se arma la cola avisos_envios (una fila por persona y canal)
-- y se llama a la app (/api/avisos/despachar) con pg_net; la app envía y anota
-- el resultado. Un cron reintenta lo que quedó pendiente.
-- La URL y el secreto de la app se cargan en sistema_parametros (ver README).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Parámetros de la plataforma (no son de ninguna empresa; nadie los lee por API)
-- ---------------------------------------------------------------------
create table if not exists public.sistema_parametros (
  clave  text primary key,
  valor  text not null
);
alter table public.sistema_parametros enable row level security;
revoke all on public.sistema_parametros from anon, authenticated;

-- ---------------------------------------------------------------------
-- Suscripciones push (una por navegador/dispositivo)
-- ---------------------------------------------------------------------
create table public.suscripciones_push (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid not null references public.empresas(id) on delete cascade,
  perfil_id    uuid not null references public.perfiles(id) on delete cascade,
  endpoint     text not null unique check (endpoint ~ '^https://' and length(endpoint) <= 1000),
  p256dh       text not null check (length(p256dh) between 80 and 100),
  auth         text not null check (length(auth) between 16 and 30),
  dispositivo  text check (length(dispositivo) <= 200),
  created_at   timestamptz not null default now(),
  ultimo_envio timestamptz
);
create index on public.suscripciones_push (perfil_id);
alter table public.suscripciones_push enable row level security;
create policy suscripciones_push_leer on public.suscripciones_push for select to authenticated
  using (empresa_id = auth_empresa_id() and perfil_id = auth.uid());
-- Alta y baja sólo por funciones (el mismo navegador puede pasar de un usuario a otro)

create or replace function public.registrar_suscripcion_push(p_endpoint text, p_p256dh text, p_auth text, p_dispositivo text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_emp uuid := auth_empresa_id();
begin
  if v_emp is null then raise exception 'Sin acceso' using errcode = '42501'; end if;
  delete from suscripciones_push where endpoint = p_endpoint;
  insert into suscripciones_push (empresa_id, perfil_id, endpoint, p256dh, auth, dispositivo)
  values (v_emp, auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_dispositivo, 200));
end $$;

create or replace function public.quitar_suscripcion_push(p_endpoint text)
returns void language sql security definer set search_path = public as $$
  delete from suscripciones_push where endpoint = p_endpoint and perfil_id = auth.uid()
$$;

-- ---------------------------------------------------------------------
-- Preferencias de cada usuario
-- ---------------------------------------------------------------------
create table public.preferencias_aviso (
  perfil_id        uuid primary key references public.perfiles(id) on delete cascade,
  empresa_id       uuid not null references public.empresas(id) on delete cascade,
  push             boolean not null default true,
  whatsapp         boolean not null default false,
  whatsapp_numero  text check (whatsapp_numero ~ '^[0-9]{8,15}$'),
  updated_at       timestamptz not null default now(),
  check (not whatsapp or whatsapp_numero is not null)
);
alter table public.preferencias_aviso enable row level security;
create policy preferencias_aviso_leer on public.preferencias_aviso for select to authenticated
  using (empresa_id = auth_empresa_id() and perfil_id = auth.uid());
create policy preferencias_aviso_alta on public.preferencias_aviso for insert to authenticated
  with check (empresa_id = auth_empresa_id() and perfil_id = auth.uid());
create policy preferencias_aviso_editar on public.preferencias_aviso for update to authenticated
  using (empresa_id = auth_empresa_id() and perfil_id = auth.uid())
  with check (empresa_id = auth_empresa_id() and perfil_id = auth.uid());
create trigger aud_preferencias_aviso after insert or update or delete on public.preferencias_aviso
  for each row execute function public.auditar('sistema');

-- ---------------------------------------------------------------------
-- Cola y registro de envíos
-- ---------------------------------------------------------------------
create table public.avisos_envios (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null references public.empresas(id) on delete cascade,
  notificacion_id  uuid not null references public.notificaciones(id) on delete cascade,
  perfil_id        uuid not null references public.perfiles(id) on delete cascade,
  canal            text not null check (canal in ('push','whatsapp')),
  estado           text not null default 'pendiente'
                   check (estado in ('pendiente','enviando','enviado','entregado','leido','error','descartado')),
  intentos         integer not null default 0,
  error            text,
  externo_id       text,           -- id del mensaje de WhatsApp (wamid) para seguir la entrega
  created_at       timestamptz not null default now(),
  actualizado_en   timestamptz not null default now()
);
create index on public.avisos_envios (estado, created_at) where estado in ('pendiente','enviando');
create index on public.avisos_envios (empresa_id, created_at desc);
create index on public.avisos_envios (externo_id) where externo_id is not null;
alter table public.avisos_envios enable row level security;
-- La Dirección ve cómo salen los avisos (Configuración); nadie los escribe por API
create policy avisos_envios_leer on public.avisos_envios for select to authenticated
  using (empresa_id = auth_empresa_id() and tiene_permiso('configuracion.gestionar'));

create trigger trg_fk_misma_empresa before insert or update on public.suscripciones_push
  for each row execute function public._fk_misma_empresa('perfil_id', 'perfiles');
create trigger trg_fk_misma_empresa before insert or update on public.preferencias_aviso
  for each row execute function public._fk_misma_empresa('perfil_id', 'perfiles');
create trigger trg_fk_misma_empresa before insert or update on public.avisos_envios
  for each row execute function public._fk_misma_empresa('perfil_id', 'perfiles', 'notificacion_id', 'notificaciones');

-- ---------------------------------------------------------------------
-- Al crear un aviso: a quién le llega y por qué canal (mismas reglas que la campana)
-- ---------------------------------------------------------------------
create or replace function public._avisos_encolar() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_wa boolean;
begin
  select coalesce((config->>'whatsapp_activo')::boolean, false) into v_wa
    from empresas where id = new.empresa_id and activa;
  if not found then return null; end if;

  insert into avisos_envios (empresa_id, notificacion_id, perfil_id, canal)
  select new.empresa_id, new.id, p.id, c.canal
    from perfiles p
    cross join (values ('push'), ('whatsapp')) as c(canal)
    left join preferencias_aviso pa on pa.perfil_id = p.id
   where p.empresa_id = new.empresa_id and p.activo
     and (new.perfil_id = p.id
          or (new.perfil_id is null and (new.permiso is null
              or exists (select 1 from rol_permisos rp where rp.rol_id = p.rol_id and rp.permiso = new.permiso))))
     and case c.canal
           when 'push' then coalesce(pa.push, true) and exists (select 1 from suscripciones_push s where s.perfil_id = p.id)
           else v_wa and coalesce(pa.whatsapp, false) and pa.whatsapp_numero is not null
         end;
  return null;
end $$;
create trigger trg_avisos_encolar after insert on public.notificaciones
  for each row execute function public._avisos_encolar();

-- Llama a la app para que envíe (pg_net). Sin pg_net o sin configurar, no hace nada:
-- los avisos quedan en la campana como siempre.
create or replace function public._disparar_avisos() returns void
language plpgsql security definer set search_path = public as $$
declare v_url text; v_secreto text;
begin
  select valor into v_url from sistema_parametros where clave = 'avisos_url';
  select valor into v_secreto from sistema_parametros where clave = 'avisos_secreto';
  if v_url is null or v_secreto is null then return; end if;
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'net' and p.proname = 'http_post') then return; end if;
  execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 20000)'
    using v_url, '{}'::jsonb, jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secreto);
exception when others then
  raise warning 'No se pudo llamar al despacho de avisos: %', sqlerrm;
end $$;

create or replace function public._avisos_disparar_tras_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from avisos_envios e join nuevas n on n.id = e.notificacion_id where e.estado = 'pendiente') then
    perform _disparar_avisos();
  end if;
  return null;
end $$;
create trigger trg_avisos_disparar after insert on public.notificaciones
  referencing new table as nuevas
  for each statement execute function public._avisos_disparar_tras_insert();

-- Reintento periódico: lo que quedó pendiente (la app no respondió, error transitorio)
create or replace function public.reintentar_avisos() returns void
language plpgsql security definer set search_path = public as $$
begin
  update avisos_envios set estado = 'descartado', error = coalesce(error, 'Venció sin poder enviarse'), actualizado_en = now()
   where estado in ('pendiente','enviando') and created_at < now() - interval '1 day';
  if exists (select 1 from avisos_envios where estado = 'pendiente'
              or (estado = 'enviando' and actualizado_en < now() - interval '10 minutes')) then
    perform _disparar_avisos();
  end if;
end $$;

-- La app toma un lote para enviar (sólo service role)
create or replace function public.tomar_avisos_pendientes(p_limite integer default 50)
returns setof public.avisos_envios language sql security definer set search_path = public as $$
  update avisos_envios e set estado = 'enviando', intentos = e.intentos + 1, actualizado_en = now()
   where e.id in (
     select id from avisos_envios
      where (estado = 'pendiente' or (estado = 'enviando' and actualizado_en < now() - interval '10 minutes'))
        and created_at > now() - interval '1 day'
      order by created_at
      limit greatest(1, least(p_limite, 200))
      for update skip locked)
  returning e.*
$$;

-- Aviso de prueba para uno mismo (Mi cuenta): recorre todo el circuito push/WhatsApp.
-- Máximo 3 por hora para no generar costo de WhatsApp por error.
create or replace function public.aviso_de_prueba() returns void
language plpgsql security definer set search_path = public as $$
declare v_emp uuid := auth_empresa_id();
begin
  if v_emp is null then raise exception 'Sin acceso' using errcode = '42501'; end if;
  if (select count(*) from notificaciones where perfil_id = auth.uid() and tipo = 'prueba'
       and created_at > now() - interval '1 hour') >= 3 then
    raise exception 'Ya enviaste 3 avisos de prueba en la última hora. Esperá un rato.';
  end if;
  perform notificar(v_emp, null, 'prueba', 'Aviso de prueba',
    'Si ves esto, los avisos te llegan bien.', '/', auth.uid());
end $$;

-- Backoffice: cómo están saliendo los avisos en toda la plataforma (últimos 7 días)
create or replace function public.plataforma_estado_avisos()
returns table (canal text, estado text, cantidad bigint, ultimo timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not es_plataforma_admin() then raise exception 'Sólo administración de la plataforma' using errcode = '42501'; end if;
  return query select e.canal, e.estado, count(*), max(e.actualizado_en)
    from avisos_envios e where e.created_at > now() - interval '7 days'
   group by e.canal, e.estado order by 1, 2;
end $$;

-- Backoffice: ¿está armado el circuito base → app? (no devuelve el secreto, sólo su md5)
create or replace function public.plataforma_estado_despacho()
returns table (url text, secreto_md5 text, pg_net boolean, pg_cron boolean, pendientes bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not es_plataforma_admin() then raise exception 'Sólo administración de la plataforma' using errcode = '42501'; end if;
  return query select
    (select valor from sistema_parametros where clave = 'avisos_url'),
    (select md5(valor) from sistema_parametros where clave = 'avisos_secreto'),
    exists (select 1 from pg_extension where extname = 'pg_net'),
    exists (select 1 from pg_extension where extname = 'pg_cron'),
    (select count(*) from avisos_envios where estado = 'pendiente');
end $$;
revoke all on function public.plataforma_estado_despacho() from public, anon;
grant execute on function public.plataforma_estado_despacho() to authenticated;

revoke all on function public._avisos_encolar() from public, anon, authenticated;
revoke all on function public._disparar_avisos() from public, anon, authenticated;
revoke all on function public._avisos_disparar_tras_insert() from public, anon, authenticated;
revoke all on function public.reintentar_avisos() from public, anon, authenticated;
revoke all on function public.tomar_avisos_pendientes(integer) from public, anon, authenticated;
grant execute on function public.tomar_avisos_pendientes(integer) to service_role;
revoke all on function public.registrar_suscripcion_push(text, text, text, text) from public, anon;
revoke all on function public.quitar_suscripcion_push(text) from public, anon;
revoke all on function public.plataforma_estado_avisos() from public, anon;
revoke all on function public.aviso_de_prueba() from public, anon;
grant execute on function public.registrar_suscripcion_push(text, text, text, text), public.quitar_suscripcion_push(text),
  public.plataforma_estado_avisos(), public.aviso_de_prueba() to authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
  end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('jornix-reintentar-avisos', '*/2 * * * *', 'select public.reintentar_avisos()');
  end if;
exception when others then
  raise notice 'pg_net/pg_cron no disponibles: %', sqlerrm;
end $$;


-- #####################################################################
-- 0022_doble_factor.sql
-- #####################################################################
-- =====================================================================
-- Jornix · 0022 · Autenticación de doble factor (TOTP, Supabase MFA)
-- ---------------------------------------------------------------------
-- Los usuarios del panel y de /admin pueden activar un segundo factor con una
-- app de códigos (Google Authenticator, Authy, 1Password…). La Dirección puede
-- exigirlo a todo el personal de oficina (config.exigir_2fa; lo controla la app).
--
-- Quien tiene un factor verificado y todavía no ingresó el código en esta sesión
-- (nivel aal1) NO accede a ningún dato: los helpers de seguridad devuelven null/false
-- hasta que la sesión llega a aal2. Así no alcanza con robar la contraseña, aunque
-- se use la API de Supabase directamente.
-- =====================================================================

create or replace function public.mfa_ok() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f
                      where f.user_id = auth.uid() and f.status::text = 'verified')
$$;
revoke all on function public.mfa_ok() from public, anon;
grant execute on function public.mfa_ok() to authenticated, service_role;

create or replace function public.auth_empresa_id() returns uuid
language sql stable security definer set search_path = public as $$
  select p.empresa_id from perfiles p join empresas e on e.id = p.empresa_id
   where p.id = auth.uid() and p.activo and e.activa and mfa_ok()
$$;

create or replace function public.auth_empleado_id() returns uuid
language sql stable security definer set search_path = public as $$
  select p.empleado_id from perfiles p join empresas e on e.id = p.empresa_id
   where p.id = auth.uid() and p.activo and e.activa and mfa_ok()
$$;

create or replace function public.auth_cliente_id() returns uuid
language sql stable security definer set search_path = public as $$
  select p.cliente_id from perfiles p join empresas e on e.id = p.empresa_id
   where p.id = auth.uid() and p.activo and e.activa and mfa_ok()
$$;

create or replace function public.auth_alcance() returns text
language sql stable security definer set search_path = public as $$
  select r.alcance from perfiles p join roles r on r.id = p.rol_id join empresas e on e.id = p.empresa_id
   where p.id = auth.uid() and p.activo and e.activa and mfa_ok()
$$;

create or replace function public.tiene_permiso(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select mfa_ok() and exists (
    select 1 from perfiles pf
      join rol_permisos rp on rp.rol_id = pf.rol_id
      join empresas e on e.id = pf.empresa_id
     where pf.id = auth.uid() and pf.activo and e.activa and rp.permiso = p
  )
$$;

create or replace function public.tiene_algun_permiso(ps text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select mfa_ok() and exists (
    select 1 from perfiles pf
      join rol_permisos rp on rp.rol_id = pf.rol_id
      join empresas e on e.id = pf.empresa_id
     where pf.id = auth.uid() and pf.activo and e.activa and rp.permiso = any(ps)
  )
$$;

create or replace function public.es_plataforma_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select mfa_ok() and exists (select 1 from plataforma_admins where user_id = auth.uid())
$$;

-- Usuarios de la empresa que tienen el doble factor activo (Usuarios del panel).
create or replace function public.usuarios_con_2fa()
returns table (perfil_id uuid) language sql stable security definer set search_path = public as $$
  select p.id from perfiles p
   where p.empresa_id = auth_empresa_id() and tiene_permiso('usuarios.gestionar')
     and exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status::text = 'verified')
$$;
revoke all on function public.usuarios_con_2fa() from public, anon;
grant execute on function public.usuarios_con_2fa() to authenticated;


-- #####################################################################
-- 0023_soporte_ia.sql
-- #####################################################################
-- =====================================================================
-- Jornix · 0023 · Asistente de soporte con IA
-- ---------------------------------------------------------------------
-- Registro de consultas al asistente (para limitar el uso y mejorar la ayuda).
-- Cada usuario ve sólo las suyas; la app las graba con la sesión del usuario.
-- =====================================================================

create table public.soporte_consultas (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null references public.empresas(id) on delete cascade,
  perfil_id        uuid not null references public.perfiles(id) on delete cascade,
  pregunta         text not null check (length(pregunta) <= 4000),
  respuesta        text check (length(respuesta) <= 40000),
  ruta             text check (length(ruta) <= 300),
  modelo           text,
  tokens_entrada   integer,
  tokens_salida    integer,
  tokens_cache     integer,
  error            text,
  created_at       timestamptz not null default now()
);
create index on public.soporte_consultas (perfil_id, created_at desc);
create index on public.soporte_consultas (empresa_id, created_at desc);
alter table public.soporte_consultas enable row level security;
create policy soporte_consultas_leer on public.soporte_consultas for select to authenticated
  using (empresa_id = auth_empresa_id() and perfil_id = auth.uid());
create policy soporte_consultas_alta on public.soporte_consultas for insert to authenticated
  with check (empresa_id = auth_empresa_id() and perfil_id = auth.uid());
create trigger trg_fk_misma_empresa before insert or update on public.soporte_consultas
  for each row execute function public._fk_misma_empresa('perfil_id', 'perfiles');

-- Cupo: 20 consultas por hora por usuario y 300 por día por empresa
create or replace function public.soporte_cupo_disponible() returns boolean
language sql stable security definer set search_path = public as $$
  select auth_empresa_id() is not null
     and (select count(*) from soporte_consultas where perfil_id = auth.uid() and created_at > now() - interval '1 hour') < 20
     and (select count(*) from soporte_consultas where empresa_id = auth_empresa_id() and created_at > now() - interval '1 day') < 300
$$;
revoke all on function public.soporte_cupo_disponible() from public, anon;
grant execute on function public.soporte_cupo_disponible() to authenticated;


-- =====================================================================
-- Alta de la empresa y del usuario de Dirección (equivale a npm run bootstrap)
-- Sólo si todavía no hay ninguna empresa.
-- =====================================================================
do $$
declare
  v_empresa text := current_setting('jornix.empresa');
  v_nombre  text := current_setting('jornix.admin_nombre');
  v_email   text := lower(trim(current_setting('jornix.admin_email')));
  v_pass    text := current_setting('jornix.admin_password');
  v_uid     uuid;
begin
  if exists (select 1 from public.empresas) then
    raise notice 'Ya existe una empresa: no se crea otra ni otro usuario.';
    return;
  end if;
  if v_pass = 'CAMBIAR-ESTA-CLAVE' or length(v_pass) < 8 then
    raise exception 'Configurá jornix.admin_password (8 caracteres o más) al principio del archivo. No se aplicó nada.';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or v_email = 'admin@miempresa.com' then
    raise exception 'Configurá jornix.admin_email con tu email real al principio del archivo. No se aplicó nada.';
  end if;

  select id into v_uid from auth.users where email = v_email;
  if v_uid is null then
    v_uid := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                            raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                            confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated', v_email,
            extensions.crypt(v_pass, extensions.gen_salt('bf')), now(),
            '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('nombre', v_nombre),
            now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), v_uid, v_uid::text,
            jsonb_build_object('sub', v_uid::text, 'email', v_email, 'email_verified', true),
            'email', now(), now(), now());
  end if;

  perform public.crear_empresa(v_empresa, v_uid, v_nombre, v_email);
  raise notice 'Empresa "%" creada. Ingresá en /login con %.', v_empresa, v_email;
end $$;


-- #####################################################################
-- seed.sql (datos de demostración)
-- #####################################################################
-- =====================================================================
-- Jornix · Datos de demostración
-- ---------------------------------------------------------------------
-- Requisitos: migraciones 0001–0009 aplicadas y la empresa creada con
--   npm run bootstrap -- --empresa "..." --email ... --password ...
--
-- Uso: pegar este archivo completo en Supabase → SQL Editor → Run.
--
-- Carga los datos en la empresa más antigua. Para elegir otra, completar
-- v_empresa_nombre más abajo. Si la empresa ya tiene los datos de demo
-- (legajo D001), no hace nada: se puede correr más de una vez sin duplicar.
--
-- Todas las fechas son relativas al momento en que se ejecuta: turnos y
-- fichajes de las últimas 2 semanas, turnos de la próxima semana, faltas,
-- licencias, pedidos, stock, compras, checklists, recorridos, reclamos,
-- prospectos y cotizaciones.
--
-- Los empleados NO tienen usuario de la app de campo: para probarla, en
-- Panel → Personal → (empleado) → "Acceso a la app", asignar celular y PIN.
-- Los clientes tampoco tienen usuario de portal: Panel → Clientes → (cliente).
-- =====================================================================


-- ---------------------------------------------------------------------
-- Helpers temporales (pg_temp: desaparecen al cerrar la sesión)
-- ---------------------------------------------------------------------

-- Pseudoaleatorio determinístico 0..999 a partir de un texto
create or replace function pg_temp.h(p text) returns int
language sql immutable as $$ select (abs(hashtext(p)::bigint) % 1000)::int $$;

create or replace function pg_temp.mat(p_emp uuid, p_codigo text) returns uuid
language sql stable as $$ select id from public.materiales where empresa_id = p_emp and codigo = p_codigo $$;

-- Fichaje con coordenadas cercanas al sitio (o a ~450 m si p_fuera)
create or replace function pg_temp.fichar(p_emp uuid, p_empleado uuid, p_turno uuid, p_sitio uuid,
  p_tipo text, p_hora timestamptz, p_fuera boolean default false) returns void
language plpgsql as $$
declare s record; v_h int := pg_temp.h(p_turno::text || p_tipo); v_lat double precision; v_lng double precision;
begin
  select lat, lng into s from public.sitios where id = p_sitio;
  v_lat := s.lat + ((v_h % 21) - 10) * 0.00002;
  v_lng := s.lng + (((v_h / 21) % 21) - 10) * 0.00002;
  if p_fuera then v_lat := s.lat + 0.004; end if;
  insert into public.fichajes (empresa_id, empleado_id, turno_id, sitio_id, tipo, hora, hora_servidor,
                               lat, lng, precision_m, distancia_m, estado, motivos, created_at)
  values (p_emp, p_empleado, p_turno, p_sitio, p_tipo, p_hora, p_hora, v_lat, v_lng, 6 + v_h % 20,
          round(public.distancia_m(v_lat, v_lng, s.lat, s.lng)::numeric, 1),
          case when p_fuera then 'observado' else 'valido' end,
          case when p_fuera then array['fuera_geocerca'] else '{}'::text[] end, p_hora);
end $$;

create or replace function pg_temp.empleado(p_emp uuid, p_legajo text, p_nombre text, p_apellido text,
  p_puesto text, p_zona uuid, p_modalidad text, p_valor_hora numeric, p_valor_jornal numeric,
  p_sueldo numeric, p_cubrefaltas boolean, p_ingreso date) returns uuid
language plpgsql as $$
declare v_id uuid; v_dni text := (20000000 + pg_temp.h(p_legajo) * 23456)::text;
begin
  insert into public.empleados (empresa_id, legajo, nombre, apellido, dni, cuil, puesto, fecha_ingreso, zona_id,
    telefono, email, modalidad, valor_hora, valor_jornal, sueldo_mensual, es_cubrefaltas)
  values (p_emp, p_legajo, p_nombre, p_apellido, v_dni, '27-' || v_dni || '-4', p_puesto, p_ingreso, p_zona,
    '11 5' || lpad((pg_temp.h(p_nombre) * 7919 % 10000000)::text, 7, '0'),
    lower(translate(p_nombre, 'áéíóúñ', 'aeioun')) || '.' || lower(translate(p_apellido, 'áéíóúñ', 'aeioun')) || '@example.com',
    p_modalidad, p_valor_hora, p_valor_jornal, p_sueldo, p_cubrefaltas)
  returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Carga
-- ---------------------------------------------------------------------
do $$
declare
  v_empresa_nombre text := null;   -- ← opcional: nombre exacto de la empresa destino
  v_emp uuid; v_tz text; v_dir uuid; v_hoy date; v_param uuid;
  z_gen uuid; z_centro uuid; z_norte uuid; z_gba uuid; z_sur uuid;
  c1 uuid; c2 uuid; c3 uuid; c4 uuid;
  s1 uuid; s2 uuid; s3 uuid; s4 uuid; s5 uuid; s6 uuid;
  e01 uuid; e02 uuid; e03 uuid; e04 uuid; e05 uuid; e06 uuid; e07 uuid;
  e08 uuid; e09 uuid; e10 uuid; e11 uuid; e12 uuid; e13 uuid;
  dep_central uuid; dep_panol uuid;
  pl_oficinas uuid; pl_clinica uuid; pl_recorrido uuid;
  p record; d date; v_ini timestamptz; v_fin timestamptz; v_h int; v_t uuid; v_t2 uuid; v_ej uuid;
  v_ent timestamptz; v_sal timestamptz; v_cubierta_pasada boolean := false; v_cubierta_futura boolean := false;
  v_ped uuid; v_entrega uuid; v_oc uuid; v_rec uuid; v_rr uuid; v_pr1 uuid; v_pr2 uuid; v_pr6 uuid;
  it record; n_turnos int; n_fichajes int;
begin
  if current_setting('jornix.cargar_demo', true) is distinct from 'si' then
    raise notice 'Datos de demostración omitidos (jornix.cargar_demo <> si).';
    return;
  end if;
  select id, zona_horaria into v_emp, v_tz from empresas
   where v_empresa_nombre is null or nombre = v_empresa_nombre
   order by created_at limit 1;
  if v_emp is null then
    raise exception 'No hay empresa destino. Corré primero: npm run bootstrap -- --empresa ... --email ... --password ...';
  end if;
  if exists (select 1 from empleados where empresa_id = v_emp and legajo = 'D001') then
    raise notice 'La empresa ya tiene los datos de demostración (legajo D001). No se cargó nada.';
    return;
  end if;
  v_hoy := (now() at time zone v_tz)::date;
  select p2.id into v_dir from perfiles p2 join roles r on r.id = p2.rol_id
   where p2.empresa_id = v_emp and r.clave = 'direccion' order by p2.created_at limit 1;

  -- Empresa: datos de contacto si están vacíos
  update empresas set cuit = coalesce(cuit, '30-70999888-1'), telefono = coalesce(telefono, '11 4000-1234'),
         direccion = coalesce(direccion, 'Av. Corrientes 1500, CABA'), email = coalesce(email, 'contacto@example.com')
   where id = v_emp;

  -- ===================================================================
  -- Zonas y feriados
  -- ===================================================================
  select id into z_gen from zonas where empresa_id = v_emp and nombre = 'General';
  insert into zonas (empresa_id, nombre) values (v_emp, 'CABA Centro')  returning id into z_centro;
  insert into zonas (empresa_id, nombre) values (v_emp, 'CABA Norte')   returning id into z_norte;
  insert into zonas (empresa_id, nombre) values (v_emp, 'CABA Sur')     returning id into z_sur;
  insert into zonas (empresa_id, nombre) values (v_emp, 'GBA Norte')    returning id into z_gba;

  insert into feriados (empresa_id, fecha, nombre) values
    (v_emp, '2026-11-23', 'Día de la Soberanía Nacional'),
    (v_emp, '2026-12-08', 'Inmaculada Concepción de María'),
    (v_emp, '2026-12-25', 'Navidad'),
    (v_emp, '2027-01-01', 'Año Nuevo')
  on conflict (empresa_id, fecha) do nothing;

  -- ===================================================================
  -- Clientes y sitios (todos ficticios; coordenadas en Buenos Aires)
  -- ===================================================================
  insert into clientes (empresa_id, nombre, cuit, contacto, email, telefono, direccion, notas) values
    (v_emp, 'Consorcio Torre Alem 800', '30-71234567-8', 'Pablo Ríos', 'administracion@torrealem.example.com', '11 4312-5500', 'Av. Leandro N. Alem 800, CABA', 'Contrato anual. Facturación mensual por adelantado.')
    returning id into c1;
  insert into clientes (empresa_id, nombre, cuit, contacto, email, telefono, direccion, notas) values
    (v_emp, 'Clínica San Martín', '30-69876543-2', 'Dra. Andrea Luna', 'compras@clinicasanmartin.example.com', '11 4821-9000', 'Av. Santa Fe 3800, CABA', 'Exige protocolo de limpieza hospitalaria y registro de residuos patogénicos.')
    returning id into c2;
  insert into clientes (empresa_id, nombre, cuit, contacto, email, telefono, direccion) values
    (v_emp, 'Colegio Nuevo Horizonte', '30-65432198-7', 'Prof. Ricardo Vega', 'direccion@nuevohorizonte.example.com', '11 4783-2200', 'Av. Cabildo 2200, CABA')
    returning id into c3;
  insert into clientes (empresa_id, nombre, cuit, contacto, email, telefono, direccion) values
    (v_emp, 'Logística Parque Sur S.A.', '30-71112223-4', 'Mariano Quiroga', 'operaciones@parquesur.example.com', '11 4911-7700', 'Av. Caseros 3000, CABA')
    returning id into c4;

  insert into sitios (empresa_id, cliente_id, zona_id, nombre, direccion, lat, lng, radio_m) values
    (v_emp, c1, z_centro, 'Torre Alem — Oficinas', 'Av. Leandro N. Alem 800, CABA', -34.6013, -58.3727, 80) returning id into s1;
  insert into sitios (empresa_id, cliente_id, zona_id, nombre, direccion, lat, lng, radio_m) values
    (v_emp, c2, z_norte, 'Clínica San Martín — Palermo', 'Av. Santa Fe 3800, CABA', -34.5862, -58.4153, 120) returning id into s2;
  insert into sitios (empresa_id, cliente_id, zona_id, nombre, direccion, lat, lng, radio_m) values
    (v_emp, c3, z_norte, 'Colegio Nuevo Horizonte', 'Av. Cabildo 2200, CABA', -34.5605, -58.4570, 100) returning id into s3;
  insert into sitios (empresa_id, cliente_id, zona_id, nombre, direccion, lat, lng, radio_m, poligono) values
    (v_emp, c4, z_sur, 'Centro de distribución Parque Patricios', 'Av. Caseros 3000, CABA', -34.6362, -58.4010, 250,
     '[[-34.6347,-58.4030],[-34.6347,-58.3990],[-34.6377,-58.3990],[-34.6377,-58.4030]]'::jsonb) returning id into s4;
  insert into sitios (empresa_id, cliente_id, zona_id, nombre, direccion, lat, lng, radio_m) values
    (v_emp, c2, z_gba, 'Clínica San Martín — Consultorios San Isidro', 'Av. Centenario 500, San Isidro', -34.4735, -58.5145, 100) returning id into s5;
  insert into sitios (empresa_id, cliente_id, zona_id, nombre, direccion, lat, lng, radio_m) values
    (v_emp, c1, z_centro, 'Torre Alem — Anexo Madero', 'Juana Manso 1100, CABA', -34.6122, -58.3628, 100) returning id into s6;

  -- ===================================================================
  -- Personal
  -- ===================================================================
  e01 := pg_temp.empleado(v_emp, 'D001', 'Lucía',    'Fernández', 'Operaria de limpieza',   z_centro, 'hora',    5000, 0,     0,       false, v_hoy - 900);
  e02 := pg_temp.empleado(v_emp, 'D002', 'Martín',   'Acosta',    'Operario de limpieza',   z_centro, 'hora',    4800, 0,     0,       false, v_hoy - 400);
  e03 := pg_temp.empleado(v_emp, 'D003', 'Carla',    'Benítez',   'Operaria de limpieza',   z_centro, 'hora',    4800, 0,     0,       false, v_hoy - 250);
  e04 := pg_temp.empleado(v_emp, 'D004', 'Jorge',    'Romero',    'Operario hospitalario',  z_norte,  'hora',    5500, 0,     0,       false, v_hoy - 1500);
  e05 := pg_temp.empleado(v_emp, 'D005', 'Rocío',    'Medina',    'Operaria hospitalaria',  z_norte,  'hora',    5500, 0,     0,       false, v_hoy - 700);
  e06 := pg_temp.empleado(v_emp, 'D006', 'Nahuel',   'Castro',    'Operario nocturno',      z_norte,  'hora',    5500, 0,     0,       false, v_hoy - 320);
  e07 := pg_temp.empleado(v_emp, 'D007', 'Valeria',  'Sosa',      'Operaria de limpieza',   z_norte,  'hora',    4800, 0,     0,       false, v_hoy - 180);
  e08 := pg_temp.empleado(v_emp, 'D008', 'Diego',    'Herrera',   'Operario de depósito',   z_sur,    'jornal',  0,    42000, 0,       false, v_hoy - 600);
  e09 := pg_temp.empleado(v_emp, 'D009', 'Paula',    'Giménez',   'Operaria de limpieza',   z_gba,    'hora',    4800, 0,     0,       false, v_hoy - 90);
  e10 := pg_temp.empleado(v_emp, 'D010', 'Sergio',   'Molina',    'Supervisor de zona',     z_centro, 'mensual', 0,    0,     1450000, false, v_hoy - 2000);
  e11 := pg_temp.empleado(v_emp, 'D011', 'Gabriela', 'Ruiz',      'Cubrefaltas',            z_gen,    'hora',    5200, 0,     0,       true,  v_hoy - 500);
  e12 := pg_temp.empleado(v_emp, 'D012', 'Ramiro',   'Ortiz',     'Cubrefaltas',            z_gen,    'hora',    5200, 0,     0,       true,  v_hoy - 150);
  e13 := pg_temp.empleado(v_emp, 'D013', 'Marta',    'Gómez',     'Encargada de sitio',     z_norte,  'mensual', 0,    0,     1180000, false, v_hoy - 2500);

  insert into empleado_sitios (empleado_id, sitio_id, empresa_id) values
    (e01, s1, v_emp), (e01, s6, v_emp), (e02, s1, v_emp), (e03, s6, v_emp), (e03, s1, v_emp),
    (e04, s2, v_emp), (e05, s2, v_emp), (e05, s5, v_emp), (e06, s2, v_emp), (e07, s3, v_emp),
    (e08, s4, v_emp), (e09, s5, v_emp), (e10, s1, v_emp), (e10, s6, v_emp), (e10, s2, v_emp),
    (e11, s1, v_emp), (e11, s2, v_emp), (e11, s3, v_emp), (e11, s6, v_emp),
    (e12, s2, v_emp), (e12, s4, v_emp), (e12, s5, v_emp), (e13, s2, v_emp);

  insert into empleado_documentos (empresa_id, empleado_id, tipo, descripcion, vence_el) values
    (v_emp, e01, 'Apto médico',        'Examen periódico anual',                v_hoy + 7),
    (v_emp, e04, 'ART',                'Constancia de cobertura',               v_hoy + 30),
    (v_emp, e06, 'Curso',              'Manipulación de residuos patogénicos', v_hoy - 3),
    (v_emp, e08, 'Carnet',             'Autoelevador',                          v_hoy + 200),
    (v_emp, e13, 'Apto médico',        'Examen periódico anual',                v_hoy + 120);

  -- ===================================================================
  -- Checklists (antes de los turnos: se ejecutan en turnos pasados)
  -- ===================================================================
  insert into checklist_plantillas (empresa_id, sitio_id, nombre, tipo) values
    (v_emp, null, 'Limpieza diaria de oficinas', 'checklist') returning id into pl_oficinas;
  insert into checklist_tareas (empresa_id, plantilla_id, area, descripcion, requiere_foto, orden) values
    (v_emp, pl_oficinas, 'Recepción', 'Barrer y trapear piso', false, 1),
    (v_emp, pl_oficinas, 'Recepción', 'Limpiar mostrador y vidrios', false, 2),
    (v_emp, pl_oficinas, 'Baños',     'Limpiar y desinfectar sanitarios', false, 3),
    (v_emp, pl_oficinas, 'Baños',     'Reponer papel, jabón y toallas', false, 4),
    (v_emp, pl_oficinas, 'Oficinas',  'Vaciar cestos', false, 5),
    (v_emp, pl_oficinas, 'Oficinas',  'Repasar escritorios', false, 6),
    (v_emp, pl_oficinas, 'Office',    'Lavar vajilla y limpiar mesada', false, 7);

  insert into checklist_plantillas (empresa_id, sitio_id, nombre, tipo) values
    (v_emp, s2, 'Quirófanos y áreas críticas', 'checklist') returning id into pl_clinica;
  insert into checklist_tareas (empresa_id, plantilla_id, area, descripcion, requiere_foto, orden) values
    (v_emp, pl_clinica, 'Quirófano 1', 'Desinfección terminal de superficies', true, 1),
    (v_emp, pl_clinica, 'Quirófano 1', 'Limpieza de lámpara cialítica', false, 2),
    (v_emp, pl_clinica, 'Quirófano 2', 'Desinfección terminal de superficies', true, 3),
    (v_emp, pl_clinica, 'Residuos',    'Retiro de residuos patogénicos', true, 4),
    (v_emp, pl_clinica, 'Residuos',    'Registro en planilla de retiro', false, 5);

  insert into checklist_plantillas (empresa_id, sitio_id, nombre, tipo) values
    (v_emp, null, 'Recorrido de calidad mensual', 'recorrido') returning id into pl_recorrido;
  insert into checklist_tareas (empresa_id, plantilla_id, area, descripcion, requiere_foto, orden) values
    (v_emp, pl_recorrido, 'Hall',      'Pisos limpios y sin marcas', false, 1),
    (v_emp, pl_recorrido, 'Hall',      'Vidrios sin marcas', false, 2),
    (v_emp, pl_recorrido, 'Baños',     'Sanitarios desinfectados', false, 3),
    (v_emp, pl_recorrido, 'Baños',     'Insumos repuestos (papel, jabón, toallas)', false, 4),
    (v_emp, pl_recorrido, 'Oficinas',  'Escritorios y superficies sin polvo', false, 5),
    (v_emp, pl_recorrido, 'Oficinas',  'Cestos vaciados', false, 6),
    (v_emp, pl_recorrido, 'Office',    'Mesada y anafe limpios', false, 7),
    (v_emp, pl_recorrido, 'Depósito',  'Carro ordenado y químicos rotulados', false, 8),
    (v_emp, pl_recorrido, 'Personal',  'Uniforme y credencial', false, 9),
    (v_emp, pl_recorrido, 'Personal',  'Uso correcto de EPP', false, 10);

  -- ===================================================================
  -- Licencias (la aprobada pasa los turnos de esos días a "licencia")
  -- ===================================================================
  insert into licencias (empresa_id, empleado_id, tipo, desde, hasta, paga, observaciones, estado, resuelta_por, resuelta_en, created_at) values
    (v_emp, e05, 'vacaciones', v_hoy + 2, v_hoy + 6, true, 'Vacaciones acordadas en octubre', 'aprobada', v_dir, now() - interval '5 days', now() - interval '8 days');
  insert into licencias (empresa_id, empleado_id, tipo, desde, hasta, paga, observaciones, estado, created_at) values
    (v_emp, e08, 'estudio', v_hoy + 5, v_hoy + 5, true, 'Examen final de la tecnicatura', 'pendiente', now() - interval '1 day');
  insert into licencias (empresa_id, empleado_id, tipo, desde, hasta, paga, observaciones, estado, resuelta_por, resuelta_en, motivo_rechazo, created_at) values
    (v_emp, e02, 'otra', v_hoy - 4, v_hoy - 4, false, 'Trámite personal', 'rechazada', v_dir, now() - interval '6 days',
     'Pedido con menos de 48 h de anticipación; reprogramar.', now() - interval '7 days');

  -- ===================================================================
  -- Turnos y fichajes: 14 días hacia atrás y 7 hacia adelante
  --   dias = 5 → lunes a viernes; 6 → lunes a sábado
  -- ===================================================================
  for p in
    select * from (values
      (e01, s1, time '06:00', 8, 30, 5),
      (e02, s1, time '14:00', 8, 30, 5),
      (e03, s6, time '07:00', 8, 30, 5),
      (e04, s2, time '06:00', 8, 30, 6),
      (e05, s2, time '14:00', 8, 30, 6),
      (e06, s2, time '22:00', 8, 30, 5),   -- nocturno: cruza la medianoche
      (e07, s3, time '07:00', 8, 30, 5),
      (e08, s4, time '08:00', 9, 60, 5),
      (e09, s5, time '08:00', 8, 30, 5),
      (e13, s2, time '08:00', 8, 60, 5)
    ) as x(emp, sitio, hora_ini, horas, pausa, dias)
  loop
    for d in select g::date from generate_series(v_hoy - 14, v_hoy + 7, interval '1 day') g loop
      continue when extract(isodow from d) > p.dias;
      v_ini := (d + p.hora_ini) at time zone v_tz;
      v_fin := v_ini + make_interval(hours => p.horas);
      v_h := pg_temp.h(p.emp::text || d::text);

      if p.emp = e09 and d = v_hoy and v_ini + interval '5 minutes' < now() then
        -- Falta de hoy, abierta: aparece en Ausencias, Dirección y Cobertura
        insert into turnos (empresa_id, sitio_id, empleado_id, inicio, fin, pausa_min, estado)
        values (v_emp, p.sitio, p.emp, v_ini, v_fin, p.pausa, 'ausente') returning id into v_t;
        insert into faltas (empresa_id, turno_id, sitio_id, empleado_id, motivo, estado, detectada_en, vence_en)
        values (v_emp, v_t, p.sitio, p.emp, 'sin_entrada', 'abierta', v_ini + interval '5 minutes', v_ini + interval '60 minutes');
        perform notificar(v_emp, 'cobertura.asignar', 'falta', 'Falta sin cubrir · Clínica San Martín — Consultorios San Isidro',
          'Paula Giménez no registró entrada', '/panel/ausencias');

      elsif v_fin < now() then
        if v_h < 40 and d < v_hoy - 1 and p.emp <> e13 then
          -- Ausencia pasada (~4 %)
          insert into turnos (empresa_id, sitio_id, empleado_id, inicio, fin, pausa_min, estado)
          values (v_emp, p.sitio, p.emp, v_ini, v_fin, p.pausa, 'ausente') returning id into v_t;
          if v_h < 15 then
            insert into faltas (empresa_id, turno_id, sitio_id, empleado_id, motivo, estado, justificada, detectada_en, vence_en, resuelta_por, resuelta_en)
            values (v_emp, v_t, p.sitio, p.emp, 'sin_entrada', 'justificada', true, v_ini + interval '5 minutes', v_ini + interval '60 minutes', v_dir, v_ini + interval '3 hours');
          elsif not v_cubierta_pasada then
            -- Cubierta por la cubrefaltas, que fichó normalmente
            insert into turnos (empresa_id, sitio_id, empleado_id, inicio, fin, pausa_min, estado, es_cobertura, turno_original_id, notas)
            values (v_emp, p.sitio, e11, v_ini + interval '50 minutes', v_fin, p.pausa, 'completado', true, v_t, 'Cobertura de falta')
            returning id into v_t2;
            perform pg_temp.fichar(v_emp, e11, v_t2, p.sitio, 'entrada', v_ini + interval '48 minutes');
            perform pg_temp.fichar(v_emp, e11, v_t2, p.sitio, 'salida', v_fin + interval '2 minutes');
            insert into faltas (empresa_id, turno_id, sitio_id, empleado_id, motivo, estado, detectada_en, vence_en,
                                cubrefaltas_id, turno_cobertura_id, resuelta_por, resuelta_en)
            values (v_emp, v_t, p.sitio, p.emp, 'sin_entrada', 'cubierta', v_ini + interval '5 minutes', v_ini + interval '60 minutes',
                    e11, v_t2, v_dir, v_ini + interval '20 minutes');
            v_cubierta_pasada := true;
          else
            insert into faltas (empresa_id, turno_id, sitio_id, empleado_id, motivo, estado, detectada_en, vence_en)
            values (v_emp, v_t, p.sitio, p.emp, 'sin_entrada', 'sin_cubrir', v_ini + interval '5 minutes', v_ini + interval '60 minutes');
          end if;
        else
          -- Jornada completa
          insert into turnos (empresa_id, sitio_id, empleado_id, inicio, fin, pausa_min, estado)
          values (v_emp, p.sitio, p.emp, v_ini, v_fin, p.pausa, 'completado') returning id into v_t;
          v_ent := v_ini + make_interval(mins => case when v_h >= 920 then 10 + v_h % 15 else (v_h % 9) - 6 end);
          v_sal := v_fin + make_interval(mins => case when v_h between 850 and 919 then 45 + v_h % 60 else (v_h % 7) - 2 end);
          perform pg_temp.fichar(v_emp, p.emp, v_t, p.sitio, 'entrada', v_ent, v_h % 37 = 0);
          if v_h % 3 = 0 then
            perform pg_temp.fichar(v_emp, p.emp, v_t, p.sitio, 'pausa_inicio', v_ini + interval '4 hours');
            perform pg_temp.fichar(v_emp, p.emp, v_t, p.sitio, 'pausa_fin', v_ini + interval '4 hours' + make_interval(mins => p.pausa + v_h % 6));
          end if;
          perform pg_temp.fichar(v_emp, p.emp, v_t, p.sitio, 'salida', v_sal);

          -- Checklist de oficinas completado en la mitad de las jornadas de Torre Alem
          if p.sitio in (s1, s6) and v_h % 2 = 0 then
            insert into checklist_ejecuciones (empresa_id, plantilla_id, sitio_id, empleado_id, turno_id, completada_en, created_at)
            values (v_emp, pl_oficinas, p.sitio, p.emp, v_t, v_sal - interval '20 minutes', v_sal - interval '20 minutes')
            returning id into v_ej;
            insert into checklist_respuestas (empresa_id, ejecucion_id, tarea_id, hecho, observacion)
            select v_emp, v_ej, t.id, true,
                   case when t.orden = 4 and v_h % 4 = 0 then 'Faltaba jabón, se repuso del pañol' end
              from checklist_tareas t where t.plantilla_id = pl_oficinas;
          end if;
        end if;

      elsif v_ini <= now() then
        -- En curso ahora
        insert into turnos (empresa_id, sitio_id, empleado_id, inicio, fin, pausa_min, estado)
        values (v_emp, p.sitio, p.emp, v_ini, v_fin, p.pausa, 'en_curso') returning id into v_t;
        v_ent := least(now() - interval '1 minute', v_ini + make_interval(mins => (v_h % 9) - 6));
        perform pg_temp.fichar(v_emp, p.emp, v_t, p.sitio, 'entrada', v_ent);

      elsif p.emp = e05 and d between v_hoy + 2 and v_hoy + 6 then
        -- Turnos cubiertos por la licencia aprobada
        insert into turnos (empresa_id, sitio_id, empleado_id, inicio, fin, pausa_min, estado)
        values (v_emp, p.sitio, p.emp, v_ini, v_fin, p.pausa, 'licencia') returning id into v_t;
        if not v_cubierta_futura then
          insert into turnos (empresa_id, sitio_id, empleado_id, inicio, fin, pausa_min, estado, es_cobertura, turno_original_id, notas)
          values (v_emp, p.sitio, e12, v_ini, v_fin, p.pausa, 'planificado', true, v_t, 'Cobertura por vacaciones')
          returning id into v_t2;
          insert into faltas (empresa_id, turno_id, sitio_id, empleado_id, motivo, estado, justificada, vence_en,
                              cubrefaltas_id, turno_cobertura_id, resuelta_por, resuelta_en)
          values (v_emp, v_t, p.sitio, p.emp, 'licencia', 'cubierta', true, v_ini, e12, v_t2, v_dir, now() - interval '4 days');
          v_cubierta_futura := true;
        else
          insert into faltas (empresa_id, turno_id, sitio_id, empleado_id, motivo, estado, justificada, vence_en)
          values (v_emp, v_t, p.sitio, p.emp, 'licencia', 'abierta', true, v_ini);
        end if;

      else
        insert into turnos (empresa_id, sitio_id, empleado_id, inicio, fin, pausa_min, estado)
        values (v_emp, p.sitio, p.emp, v_ini, v_fin, p.pausa, 'planificado');
      end if;
    end loop;
  end loop;

  -- Turno vacante (sin asignar) para mañana
  insert into turnos (empresa_id, sitio_id, empleado_id, inicio, fin, pausa_min, estado, notas)
  values (v_emp, s6, null, ((v_hoy + 1) + time '15:00') at time zone v_tz, ((v_hoy + 1) + time '23:00') at time zone v_tz,
          30, 'planificado', 'Refuerzo por evento corporativo del cliente');

  -- Un fichaje corregido desde el panel (el original queda; la corrección es un registro nuevo)
  select f.* into it from fichajes f
   where f.empresa_id = v_emp and f.tipo = 'salida' and f.empleado_id = e02 and f.estado = 'valido'
   order by f.hora limit 1;
  if found then
    insert into fichajes (empresa_id, empleado_id, turno_id, sitio_id, tipo, hora, hora_servidor, estado, motivos,
                          corrige_id, motivo_correccion, autor_id, created_at)
    values (v_emp, it.empleado_id, it.turno_id, it.sitio_id, 'salida', it.hora + interval '35 minutes', it.hora + interval '1 day',
            'valido', array['correccion'], it.id, 'Se quedó a cubrir el cierre del hall; lo confirmó el encargado', v_dir,
            it.hora + interval '1 day');
  end if;

  insert into novedades (empresa_id, sitio_id, empleado_id, autor_id, texto, created_at) values
    (v_emp, s2, e04, null, 'Se rompió una rueda del carro de limpieza del 3er piso; queda trabado.', now() - interval '2 days'),
    (v_emp, s1, e01, null, 'El ascensor de servicio estuvo fuera de servicio toda la mañana; los insumos se subieron por escalera.', now() - interval '1 day'),
    (v_emp, s4, e08, null, 'Derrame de aceite en el muelle 2, se contuvo con absorbente. No queda desengrasante.', now() - interval '3 hours');

  -- ===================================================================
  -- Materiales, depósitos y stock
  -- ===================================================================
  insert into materiales (empresa_id, codigo, nombre, categoria, tipo, unidad, costo_unitario, stock_minimo) values
    (v_emp, 'LIM-001', 'Detergente concentrado 5 L',           'Químicos',   'material',    'bidón',   8500,   10),
    (v_emp, 'LIM-002', 'Lavandina 5 L',                        'Químicos',   'material',    'bidón',   4200,   15),
    (v_emp, 'LIM-003', 'Desengrasante industrial 5 L',         'Químicos',   'material',    'bidón',   9800,   6),
    (v_emp, 'LIM-004', 'Limpiavidrios 500 ml',                 'Químicos',   'material',    'u',       2100,   12),
    (v_emp, 'LIM-005', 'Desinfectante hospitalario 5 L',       'Químicos',   'material',    'bidón',   21000,  8),
    (v_emp, 'PAP-001', 'Papel higiénico 300 m (bulto x 8)',    'Papelería',  'material',    'bulto',   14500,  20),
    (v_emp, 'PAP-002', 'Toalla intercalada (caja x 2500)',     'Papelería',  'material',    'caja',    16800,  15),
    (v_emp, 'BOL-001', 'Bolsas de residuos 60x90 (x 100)',     'Residuos',   'material',    'paquete', 6200,   20),
    (v_emp, 'BOL-002', 'Bolsas rojas patogénicas (x 100)',     'Residuos',   'material',    'paquete', 9400,   10),
    (v_emp, 'ACC-001', 'Trapo de piso',                        'Accesorios', 'material',    'u',       1600,   30),
    (v_emp, 'ACC-002', 'Paño de microfibra',                   'Accesorios', 'material',    'u',       1900,   40),
    (v_emp, 'ACC-003', 'Mopa de algodón',                      'Accesorios', 'material',    'u',       7200,   6),
    (v_emp, 'EPP-001', 'Guantes de nitrilo (caja x 100)',      'EPP',        'epp',         'caja',    9800,   10),
    (v_emp, 'EPP-002', 'Barbijo N95',                          'EPP',        'epp',         'u',       1500,   50),
    (v_emp, 'EPP-003', 'Calzado de seguridad',                 'EPP',        'epp',         'par',     52000,  3),
    (v_emp, 'HER-001', 'Lustradora industrial',                'Equipos',    'herramienta', 'u',       980000, 0),
    (v_emp, 'HER-002', 'Carro de limpieza con prensa',         'Equipos',    'herramienta', 'u',       165000, 1);

  select id into dep_central from depositos where empresa_id = v_emp and tipo = 'central' order by created_at limit 1;
  if dep_central is null then
    insert into depositos (empresa_id, nombre, tipo) values (v_emp, 'Depósito central', 'central') returning id into dep_central;
  end if;
  insert into depositos (empresa_id, nombre, tipo, sitio_id) values (v_emp, 'Pañol Clínica Palermo', 'panol', s2) returning id into dep_panol;

  -- Inventario inicial (ajuste). Lavandina y barbijos quedan bajo el mínimo a propósito.
  for it in select * from (values
      ('LIM-001', 40), ('LIM-002', 12), ('LIM-003', 18), ('LIM-004', 30), ('LIM-005', 5),
      ('PAP-001', 60), ('PAP-002', 35), ('BOL-001', 50), ('BOL-002', 14), ('ACC-001', 80),
      ('ACC-002', 120), ('ACC-003', 10), ('EPP-001', 25), ('EPP-002', 40), ('EPP-003', 6),
      ('HER-001', 2), ('HER-002', 4)) as x(codigo, cant)
  loop
    insert into stock_movimientos (empresa_id, tipo, material_id, deposito_id, cantidad, costo_unitario,
                                   referencia_tipo, observacion, autor_id, created_at)
    select v_emp, 'ajuste', m.id, dep_central, it.cant, m.costo_unitario, 'manual', 'Inventario inicial', v_dir, now() - interval '20 days'
      from materiales m where m.empresa_id = v_emp and m.codigo = it.codigo;
  end loop;

  -- Transferencia al pañol de la clínica
  for it in select * from (values ('LIM-002', 4), ('BOL-002', 4), ('EPP-001', 5), ('ACC-002', 20), ('HER-002', 1)) as x(codigo, cant) loop
    insert into stock_movimientos (empresa_id, tipo, material_id, deposito_id, deposito_destino_id, cantidad,
                                   referencia_tipo, observacion, autor_id, created_at)
    values (v_emp, 'transferencia', pg_temp.mat(v_emp, it.codigo), dep_central, dep_panol, it.cant,
            'manual', 'Reposición semanal del pañol', v_dir, now() - interval '15 days');
  end loop;

  -- Consumo contratado por sitio (para "contratado vs. entregado")
  insert into sitio_contratado (empresa_id, sitio_id, material_id, cantidad_mensual)
  select v_emp, x.sitio, pg_temp.mat(v_emp, x.codigo), x.cant from (values
    (s2, 'LIM-005', 8), (s2, 'BOL-002', 12), (s2, 'EPP-001', 6), (s2, 'PAP-002', 10),
    (s1, 'PAP-001', 12), (s1, 'ACC-002', 20), (s1, 'LIM-004', 10), (s1, 'LIM-001', 4)) as x(sitio, codigo, cant);

  -- ===================================================================
  -- Compras
  -- ===================================================================
  insert into proveedores (empresa_id, nombre, cuit, contacto, email, telefono) values
    (v_emp, 'Química Industrial del Plata', '30-70555111-9', 'Gustavo Peralta', 'ventas@quimicadelplata.example.com', '11 4302-1100'),
    (v_emp, 'Papelera Sur',                 '30-70666222-5', 'Lorena Vidal',    'pedidos@papelerasur.example.com',    '11 4205-8800'),
    (v_emp, 'EPP Seguridad Total',          '30-70777333-1', 'Iván Correa',     'comercial@epptotal.example.com',     '11 4760-3300');

  -- OC 1: recibida completa, con su recepción e ingreso al stock
  insert into ordenes_compra (empresa_id, proveedor_id, deposito_id, fecha, estado, observaciones, creado_por, created_at)
  select v_emp, id, dep_central, v_hoy - 19, 'emitida', 'Reposición mensual de químicos', v_dir, now() - interval '19 days'
    from proveedores where empresa_id = v_emp and nombre = 'Química Industrial del Plata'
  returning id into v_oc;
  insert into orden_compra_items (empresa_id, orden_id, material_id, cantidad, costo_unitario, cantidad_recibida) values
    (v_emp, v_oc, pg_temp.mat(v_emp, 'LIM-001'), 20, 8200, 20),
    (v_emp, v_oc, pg_temp.mat(v_emp, 'LIM-003'), 10, 9600, 10),
    (v_emp, v_oc, pg_temp.mat(v_emp, 'LIM-005'), 10, 20500, 10);
  insert into recepciones (empresa_id, orden_id, factura_numero, factura_fecha, items, recibido_por, created_at)
  select v_emp, v_oc, '0003-00012876', v_hoy - 17,
         jsonb_agg(jsonb_build_object('id', oi.id, 'cantidad', oi.cantidad, 'costo_unitario', oi.costo_unitario)), v_dir, now() - interval '17 days'
    from orden_compra_items oi where oi.orden_id = v_oc
  returning id into v_rec;
  insert into stock_movimientos (empresa_id, tipo, material_id, deposito_id, cantidad, costo_unitario,
                                 referencia_tipo, referencia_id, autor_id, created_at)
  select v_emp, 'ingreso', oi.material_id, dep_central, oi.cantidad, oi.costo_unitario, 'recepcion', v_rec, v_dir, now() - interval '17 days'
    from orden_compra_items oi where oi.orden_id = v_oc;
  update ordenes_compra set estado = 'recibida' where id = v_oc;

  -- OC 2: emitida, pendiente de recepción
  insert into ordenes_compra (empresa_id, proveedor_id, deposito_id, fecha, estado, observaciones, creado_por, created_at)
  select v_emp, id, dep_central, v_hoy - 2, 'emitida', 'Entrega en horario de 8 a 12', v_dir, now() - interval '2 days'
    from proveedores where empresa_id = v_emp and nombre = 'Papelera Sur'
  returning id into v_oc;
  insert into orden_compra_items (empresa_id, orden_id, material_id, cantidad, costo_unitario) values
    (v_emp, v_oc, pg_temp.mat(v_emp, 'PAP-001'), 40, 14200),
    (v_emp, v_oc, pg_temp.mat(v_emp, 'PAP-002'), 20, 16500);

  -- OC 3: borrador
  insert into ordenes_compra (empresa_id, proveedor_id, deposito_id, fecha, estado, observaciones, creado_por)
  select v_emp, id, dep_central, v_hoy, 'borrador', 'Barbijos bajo el mínimo', v_dir
    from proveedores where empresa_id = v_emp and nombre = 'EPP Seguridad Total'
  returning id into v_oc;
  insert into orden_compra_items (empresa_id, orden_id, material_id, cantidad, costo_unitario) values
    (v_emp, v_oc, pg_temp.mat(v_emp, 'EPP-002'), 200, 1450),
    (v_emp, v_oc, pg_temp.mat(v_emp, 'EPP-001'), 20, 9600);

  -- ===================================================================
  -- Pedidos de materiales (en orden cronológico para la numeración)
  -- ===================================================================
  -- #1 rechazado
  insert into pedidos (empresa_id, sitio_id, empleado_id, creado_por, prioridad, fecha_necesaria, observaciones,
                       estado, motivo_rechazo, aprobado_por, aprobado_en, created_at)
  values (v_emp, s5, e09, v_dir, 'baja', v_hoy - 3, 'Las mopas están gastadas', 'rechazado',
          'Se entregaron la semana pasada; usar las del sitio.', v_dir, now() - interval '5 days 20 hours', now() - interval '6 days')
  returning id into v_ped;
  insert into pedido_items (empresa_id, pedido_id, material_id, cantidad) values (v_emp, v_ped, pg_temp.mat(v_emp, 'ACC-003'), 4);

  -- #2 entregado, con remito y consumo imputado al sitio
  insert into pedidos (empresa_id, sitio_id, empleado_id, creado_por, prioridad, fecha_necesaria, observaciones,
                       estado, aprobado_por, aprobado_en, created_at)
  values (v_emp, s2, e13, v_dir, 'alta', v_hoy - 1, 'Reposición de quirófanos', 'aprobado',
          v_dir, now() - interval '2 days 22 hours', now() - interval '3 days')
  returning id into v_ped;
  insert into pedido_items (empresa_id, pedido_id, material_id, cantidad, cantidad_aprobada, cantidad_entregada)
  select v_emp, v_ped, pg_temp.mat(v_emp, x.codigo), x.cant, x.cant, x.cant
    from (values ('LIM-005', 4), ('BOL-002', 6), ('EPP-001', 3), ('PAP-002', 5)) as x(codigo, cant);
  insert into entregas (empresa_id, pedido_id, deposito_id, recibe_nombre, entregado_por, created_at)
  values (v_emp, v_ped, dep_central, 'Marta Gómez', v_dir, now() - interval '1 day') returning id into v_entrega;
  insert into entrega_items (empresa_id, entrega_id, pedido_item_id, material_id, cantidad)
  select v_emp, v_entrega, pi.id, pi.material_id, pi.cantidad from pedido_items pi where pi.pedido_id = v_ped;
  insert into stock_movimientos (empresa_id, tipo, material_id, deposito_id, cantidad, costo_unitario, sitio_id,
                                 referencia_tipo, referencia_id, autor_id, created_at)
  select v_emp, 'consumo', pi.material_id, dep_central, pi.cantidad, m.costo_unitario, s2, 'entrega', v_entrega, v_dir, now() - interval '1 day'
    from pedido_items pi join materiales m on m.id = pi.material_id where pi.pedido_id = v_ped;
  update pedidos set estado = 'entregado' where id = v_ped;

  -- #3 pendiente
  insert into pedidos (empresa_id, sitio_id, empleado_id, creado_por, prioridad, fecha_necesaria, observaciones, created_at)
  values (v_emp, s3, e07, v_dir, 'normal', v_hoy + 2, null, now() - interval '20 hours') returning id into v_ped;
  insert into pedido_items (empresa_id, pedido_id, material_id, cantidad)
  select v_emp, v_ped, pg_temp.mat(v_emp, x.codigo), x.cant from (values ('PAP-001', 4), ('LIM-004', 3)) as x(codigo, cant);

  -- #4 aprobado (con ajuste de cantidades), listo para entregar
  insert into pedidos (empresa_id, sitio_id, empleado_id, creado_por, prioridad, fecha_necesaria, estado, aprobado_por, aprobado_en, created_at)
  values (v_emp, s1, e01, v_dir, 'normal', v_hoy + 1, 'aprobado', v_dir, now() - interval '10 hours', now() - interval '1 day')
  returning id into v_ped;
  insert into pedido_items (empresa_id, pedido_id, material_id, cantidad, cantidad_aprobada)
  select v_emp, v_ped, pg_temp.mat(v_emp, x.codigo), x.cant, x.aprob
    from (values ('PAP-001', 6, 5), ('ACC-002', 10, 10), ('LIM-004', 6, 6)) as x(codigo, cant, aprob);

  -- #5 pendiente urgente
  insert into pedidos (empresa_id, sitio_id, empleado_id, creado_por, prioridad, fecha_necesaria, observaciones, created_at)
  values (v_emp, s4, e08, v_dir, 'urgente', v_hoy, 'Derrame en muelle 2: se usó todo el desengrasante', now() - interval '3 hours')
  returning id into v_ped;
  insert into pedido_items (empresa_id, pedido_id, material_id, cantidad)
  select v_emp, v_ped, pg_temp.mat(v_emp, x.codigo), x.cant from (values ('LIM-003', 3), ('ACC-001', 10), ('BOL-001', 4)) as x(codigo, cant);

  -- ===================================================================
  -- Recorridos de supervisión
  -- ===================================================================
  -- Cerrado, con firma del cliente: 8 de 10 puntos cumplen → 80 %
  insert into recorridos (empresa_id, sitio_id, supervisor_id, plantilla_id, observaciones, created_at)
  values (v_emp, s1, v_dir, pl_recorrido, 'Recorrido mensual con la administración del edificio', now() - interval '5 days')
  returning id into v_rr;
  insert into recorrido_puntos (empresa_id, recorrido_id, orden, area, descripcion, cumple, observacion)
  select v_emp, v_rr, t.orden, t.area, t.descripcion,
         t.orden not in (2, 4),
         case t.orden when 2 then 'Marcas en la puerta giratoria del hall' when 4 then 'Faltaban toallas en el baño del piso 9' end
    from checklist_tareas t where t.plantilla_id = pl_recorrido;
  update recorridos set estado = 'cerrado', cumplimiento_pct = 80.0, firmante_nombre = 'Pablo Ríos (Administración)',
                        cerrado_en = now() - interval '5 days' + interval '50 minutes'
   where id = v_rr;

  -- Abierto, a medio evaluar
  insert into recorridos (empresa_id, sitio_id, supervisor_id, plantilla_id, created_at)
  values (v_emp, s2, v_dir, pl_recorrido, now() - interval '30 minutes') returning id into v_rr;
  insert into recorrido_puntos (empresa_id, recorrido_id, orden, area, descripcion, cumple, observacion)
  select v_emp, v_rr, t.orden, t.area, t.descripcion,
         case when t.orden <= 5 then t.orden <> 3 end,
         case when t.orden = 3 then 'Sanitario del box 4 con sarro' end
    from checklist_tareas t where t.plantilla_id = pl_recorrido;

  -- ===================================================================
  -- Reclamos (QR, portal y panel) con sus dos relojes
  -- ===================================================================
  insert into reclamos (empresa_id, sitio_id, cliente_id, origen, descripcion, ubicacion, urgencia, contacto_nombre, contacto_telefono,
                        estado, responsable_id, respuesta, primera_respuesta_en, resuelto_en, created_at, updated_at)
  select v_emp, x.sitio, (select cliente_id from sitios where id = x.sitio), x.origen, x.descripcion, x.ubicacion, x.urgencia,
         x.contacto, x.tel, x.estado,
         case when x.estado <> 'abierto' then v_dir end, x.respuesta,
         case when x.resp_min is not null then now() - x.hace + make_interval(mins => x.resp_min) end,
         case when x.sol_min is not null then now() - x.hace + make_interval(mins => x.sol_min) end,
         now() - x.hace, now() - x.hace + make_interval(mins => coalesce(x.sol_min, x.resp_min, 0))
    from (values
      (interval '12 days', s1, 'qr', 'Falta papel higiénico en el baño de hombres', 'Piso 7, baño de hombres', 'media', 'Carlos (recepción)', null,
        'resuelto', 'Repuesto. Agregamos el control de insumos a la ronda de las 11.', 25, 90),
      (interval '9 days', s2, 'portal', 'La sala de espera de guardia quedó con el piso húmedo sin cartel de advertencia', 'Guardia, planta baja', 'alta', 'Dra. Andrea Luna', null,
        'resuelto', 'Se colocaron carteles y se reforzó el procedimiento con el turno tarde.', 10, 45),
      (interval '7 days', s3, 'qr', 'Los cestos del patio no se vaciaron', 'Patio central', 'baja', null, null,
        'resuelto', 'Vaciados. Se sumó el patio al checklist de cierre.', 120, 300),
      (interval '5 days', s6, 'qr', 'Olor fuerte en la oficina 3B', 'Oficina 3B', 'baja', 'Sofía', '11 5555-0101',
        'fuera_alcance', 'Proviene del aire acondicionado del edificio; lo derivamos a la administración.', 60, null),
      (interval '3 days', s4, 'panel', 'Derrame de aceite en el muelle 2', 'Muelle de carga 2', 'alta', 'Mariano Quiroga', null,
        'resuelto', 'Contenido y limpiado con desengrasante. Área liberada.', 15, 70),
      (interval '1 day', s2, 'qr', 'Dispenser de alcohol en gel vacío', 'Pasillo de internación, 2º piso', 'media', null, null,
        'en_proceso', 'Pedimos reposición al depósito; se completa hoy.', 30, null),
      (interval '5 hours', s1, 'qr', 'Vidrios del hall de entrada con marcas', 'Hall, planta baja', 'baja', null, null,
        'abierto', null, null, null),
      (interval '40 minutes', s3, 'portal', 'Baño de nivel inicial sin jabón', 'Nivel inicial', 'media', 'Prof. Ricardo Vega', null,
        'abierto', null, null, null)
    ) as x(hace, sitio, origen, descripcion, ubicacion, urgencia, contacto, tel, estado, respuesta, resp_min, sol_min)
   order by x.hace desc;

  -- ===================================================================
  -- Comercial: prospectos y cotizaciones
  -- (valores calculados con lib/domain/cotizador.ts y los parámetros por defecto)
  -- ===================================================================
  select id into v_param from cotizador_parametros where empresa_id = v_emp order by version desc limit 1;
  if v_param is null then
    insert into cotizador_parametros (empresa_id, valores, creado_por) values (v_emp, '{
      "salario_hora": 4000, "cargas_sociales_pct": 27, "aguinaldo_vacaciones_pct": 13.5,
      "art_seguros_pct": 8, "adicional_nocturno_pct": 20, "adicional_finde_pct": 50,
      "uniforme_persona_mes": 25000, "transporte_dia": 3000, "supervision_pct": 6,
      "estructura_pct": 10, "margen_pct": 20, "iva_pct": 21 }'::jsonb, v_dir) returning id into v_param;
  end if;

  insert into prospectos (empresa_id, nombre, contacto, email, telefono, rubro, etapa, valor_estimado, proxima_accion, proxima_fecha, notas, responsable_id, created_at)
  values (v_emp, 'Edificio Corporativo Catalinas', 'Federico Arias', 'farias@catalinas.example.com', '11 5236-4400', 'Oficinas', 'propuesta',
          6274572.73, 'Llamar para revisar la propuesta', v_hoy + 2, '3 pisos de oficinas, turno mañana.', v_dir, now() - interval '12 days')
  returning id into v_pr1;
  insert into prospectos (empresa_id, nombre, contacto, email, telefono, rubro, etapa, valor_estimado, proxima_accion, proxima_fecha, notas, responsable_id, created_at)
  values (v_emp, 'Hotel Plaza Recoleta', 'Silvina Duarte', 'sduarte@plazarecoleta.example.com', '11 4807-1200', 'Hotelería', 'negociacion',
          20549595.21, 'Reunión con gerencia general', v_hoy + 5, 'Pide cobertura 24 x 7 con fines de semana.', v_dir, now() - interval '20 days')
  returning id into v_pr2;
  insert into prospectos (empresa_id, nombre, contacto, email, telefono, rubro, etapa, proxima_accion, proxima_fecha, responsable_id, created_at) values
    (v_emp, 'Supermercados del Oeste', 'Hernán Molina', 'hmolina@superoeste.example.com', '11 4629-5000', 'Retail', 'visita',
     'Visita técnica a la sucursal Morón', v_hoy + 1, v_dir, now() - interval '6 days'),
    (v_emp, 'Instituto Técnico Avellaneda', 'Laura Pereyra', 'lpereyra@ita.example.com', '11 4201-3300', 'Educación', 'contactado',
     'Enviar presentación institucional', v_hoy + 3, v_dir, now() - interval '3 days'),
    (v_emp, 'Laboratorios Andinos', 'Tomás Ibarra', 'tibarra@labandinos.example.com', '11 4580-9100', 'Industria', 'nuevo',
     'Primer llamado', v_hoy, v_dir, now() - interval '4 hours');
  insert into prospectos (empresa_id, nombre, contacto, email, rubro, etapa, valor_estimado, notas, responsable_id, created_at)
  values (v_emp, 'Gimnasio Fuerza Urbana', 'Julieta Sosa', 'jsosa@fuerzaurbana.example.com', 'Deportes', 'perdido',
          4038956.55, 'Eligió un proveedor más barato, sin supervisión.', v_dir, now() - interval '30 days')
  returning id into v_pr6;
  insert into prospectos (empresa_id, nombre, contacto, rubro, etapa, valor_estimado, cliente_id, notas, responsable_id, created_at)
  values (v_emp, 'Logística Parque Sur S.A.', 'Mariano Quiroga', 'Logística', 'ganado', 5100000, c4,
          'Convertido en cliente.', v_dir, now() - interval '60 days');

  insert into cotizaciones (empresa_id, prospecto_id, destinatario, descripcion, datos, parametros_id, resultado, total_mensual, validez_dias, estado, creado_por, created_at)
  values (v_emp, v_pr6, 'Gimnasio Fuerza Urbana', 'Limpieza de salas y vestuarios, 6 h diarias de lunes a sábado',
    '{"personas":2,"horasDia":6,"diasSemana":5,"diasFinde":1,"pctNocturno":0,"materialesMes":90000,"equiposMes":0,"otrosMes":0}',
    v_param,
    '{"horasMes":311.76,"desglose":{"salariosYAdicionales":1350960,"aguinaldoCargasArt":655215.6,"uniformesYTransporte":205880,"materialesYEquipos":90000,"supervisionYEstructura":368328.9,"margen":667596.12,"iva":700975.93},"costoTotal":2670384.5,"precioNeto":3337980.62,"precioHoraNeto":10706.89,"totalConIva":4038956.55}',
    4038956.55, 15, 'rechazada', v_dir, now() - interval '28 days');
  insert into cotizaciones (empresa_id, prospecto_id, destinatario, descripcion, datos, parametros_id, resultado, total_mensual, validez_dias, estado, creado_por, created_at)
  values (v_emp, v_pr2, 'Hotel Plaza Recoleta', 'Servicio integral 24 x 7: habitaciones, áreas comunes y turno noche',
    '{"personas":6,"horasDia":8,"diasSemana":5,"diasFinde":2,"pctNocturno":33,"materialesMes":450000,"equiposMes":90000,"otrosMes":30000}',
    v_param,
    '{"horasMes":1454.88,"desglose":{"salariosYAdicionales":7034968.32,"aguinaldoCargasArt":3411959.64,"uniformesYTransporte":695580,"materialesYEquipos":570000,"supervisionYEstructura":1874001.27,"margen":3396627.31,"iva":3566458.67},"costoTotal":13586509.23,"precioNeto":16983136.54,"precioHoraNeto":11673.22,"totalConIva":20549595.21}',
    20549595.21, 30, 'enviada', v_dir, now() - interval '10 days');
  insert into cotizaciones (empresa_id, prospecto_id, destinatario, descripcion, datos, parametros_id, resultado, total_mensual, validez_dias, estado, creado_por, created_at)
  values (v_emp, v_pr1, 'Edificio Corporativo Catalinas', 'Limpieza de oficinas, 3 personas de lunes a viernes, turno mañana',
    '{"personas":3,"horasDia":8,"diasSemana":5,"diasFinde":0,"pctNocturno":0,"materialesMes":180000,"equiposMes":40000,"otrosMes":0}',
    v_param,
    '{"horasMes":519.6,"desglose":{"salariosYAdicionales":2078400,"aguinaldoCargasArt":1008024,"uniformesYTransporte":269850,"materialesYEquipos":220000,"supervisionYEstructura":572203.84,"margen":1037119.46,"iva":1088975.43},"costoTotal":4148477.84,"precioNeto":5185597.3,"precioHoraNeto":9979.98,"totalConIva":6274572.73}',
    6274572.73, 15, 'enviada', v_dir, now() - interval '4 days');

  -- ===================================================================
  -- Avisos adicionales
  -- ===================================================================
  perform notificar(v_emp, 'licencias.aprobar', 'licencia', 'Licencia por aprobar · Diego Herrera',
    'Estudio, ' || to_char(v_hoy + 5, 'DD/MM'), '/panel/ausencias');
  perform notificar(v_emp, 'personal.ver', 'documento', 'Vencido: Curso · Nahuel Castro',
    'Manipulación de residuos patogénicos', '/panel/personal/' || e06);

  select count(*) into n_turnos from turnos where empresa_id = v_emp;
  select count(*) into n_fichajes from fichajes where empresa_id = v_emp;
  raise notice 'Datos de demostración cargados: % turnos, % fichajes.', n_turnos, n_fichajes;
end $$;



commit;


-- Que la API de Supabase vea enseguida las tablas y columnas nuevas
notify pgrst, 'reload schema';
