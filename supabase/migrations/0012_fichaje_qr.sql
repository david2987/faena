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
