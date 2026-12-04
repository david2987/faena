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
