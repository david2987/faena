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
