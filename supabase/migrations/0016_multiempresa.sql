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
