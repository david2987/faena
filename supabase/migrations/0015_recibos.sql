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
