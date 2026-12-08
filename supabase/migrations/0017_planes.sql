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
