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
