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
