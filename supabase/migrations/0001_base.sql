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
