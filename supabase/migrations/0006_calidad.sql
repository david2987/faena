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
