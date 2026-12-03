-- =====================================================================
-- Jornix · 0002 · Personal, clientes, sitios (geocercas), feriados
-- =====================================================================

create table public.clientes (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  nombre      text not null,
  cuit        text,
  contacto    text,
  email       text,
  telefono    text,
  direccion   text,
  notas       text,
  activo      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index on public.clientes (empresa_id);

create table public.sitios (
  id                    uuid primary key default gen_random_uuid(),
  empresa_id            uuid not null references public.empresas(id) on delete cascade,
  cliente_id            uuid references public.clientes(id) on delete set null,
  zona_id               uuid references public.zonas(id) on delete set null,
  nombre                text not null,
  direccion             text,
  lat                   double precision not null,
  lng                   double precision not null,
  radio_m               integer not null default 100 check (radio_m between 20 and 5000),
  poligono              jsonb,   -- [[lat,lng],...] opcional; si existe, manda sobre el radio
  zona_horaria          text not null default 'America/Argentina/Buenos_Aires',
  qr_token              text not null unique default encode(gen_random_bytes(12), 'hex'),
  reclamos_limite_hora  integer not null default 10,
  activo                boolean not null default true,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index on public.sitios (empresa_id);

create table public.empleados (
  id                   uuid primary key default gen_random_uuid(),
  empresa_id           uuid not null references public.empresas(id) on delete cascade,
  legajo               text not null,
  nombre               text not null,
  apellido             text not null,
  dni                  text,
  cuil                 text,
  puesto               text,
  fecha_ingreso        date,
  zona_id              uuid references public.zonas(id) on delete set null,
  telefono             text,
  email                text,
  estado               text not null default 'activo' check (estado in ('activo','licencia','baja')),
  modalidad            text not null default 'hora' check (modalidad in ('hora','jornal','mensual')),
  valor_hora           numeric(14,2) not null default 0,
  valor_jornal         numeric(14,2) not null default 0,
  sueldo_mensual       numeric(14,2) not null default 0,
  recargo_extra_pct    numeric(6,2),   -- null = usa el de la empresa
  recargo_nocturno_pct numeric(6,2),
  recargo_feriado_pct  numeric(6,2),
  es_cubrefaltas       boolean not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (empresa_id, legajo)
);
create index on public.empleados (empresa_id);

alter table public.perfiles
  add constraint perfiles_empleado_fk foreign key (empleado_id) references public.empleados(id) on delete set null,
  add constraint perfiles_cliente_fk  foreign key (cliente_id)  references public.clientes(id)  on delete set null;

create table public.empleado_sitios (
  empleado_id  uuid not null references public.empleados(id) on delete cascade,
  sitio_id     uuid not null references public.sitios(id) on delete cascade,
  empresa_id   uuid not null references public.empresas(id) on delete cascade,
  primary key (empleado_id, sitio_id)
);

create table public.empleado_documentos (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid not null references public.empresas(id) on delete cascade,
  empleado_id  uuid not null references public.empleados(id) on delete cascade,
  tipo         text not null,     -- ART, apto médico, curso, carnet...
  descripcion  text,
  vence_el     date,
  archivo_path text,
  created_at   timestamptz not null default now()
);
create index on public.empleado_documentos (empresa_id, vence_el);

create table public.feriados (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  fecha       date not null,
  nombre      text not null,
  unique (empresa_id, fecha)
);

-- updated_at
create trigger trg_clientes_upd  before update on public.clientes  for each row execute function public.set_updated_at();
create trigger trg_sitios_upd    before update on public.sitios    for each row execute function public.set_updated_at();
create trigger trg_empleados_upd before update on public.empleados for each row execute function public.set_updated_at();

-- auditoría
create trigger aud_clientes  after insert or update or delete on public.clientes  for each row execute function public.auditar('comercial');
create trigger aud_sitios    after insert or update or delete on public.sitios    for each row execute function public.auditar('comercial');
create trigger aud_empleados after insert or update or delete on public.empleados for each row execute function public.auditar('personal');
create trigger aud_documentos after insert or update or delete on public.empleado_documentos for each row execute function public.auditar('personal');
create trigger aud_feriados  after insert or update or delete on public.feriados  for each row execute function public.auditar('configuracion');
create trigger aud_perfiles  after insert or update or delete on public.perfiles  for each row execute function public.auditar('usuarios');
create trigger aud_empresas  after update on public.empresas for each row execute function public.auditar('configuracion');

-- ---------------------------------------------------------------------
-- Geocerca en SQL puro (Haversine + ray casting). La misma lógica vive en lib/domain/geo.ts
-- ---------------------------------------------------------------------
create or replace function public.distancia_m(lat1 double precision, lng1 double precision,
                                              lat2 double precision, lng2 double precision)
returns double precision language sql immutable as $$
  select 2 * 6371008.8 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)))
$$;

create or replace function public.punto_en_poligono(p_lat double precision, p_lng double precision, p_poly jsonb)
returns boolean language plpgsql immutable as $$
declare
  n int := jsonb_array_length(p_poly);
  i int; j int; dentro boolean := false;
  yi double precision; xi double precision; yj double precision; xj double precision;
begin
  if n < 3 then return false; end if;
  j := n - 1;
  for i in 0 .. n - 1 loop
    yi := (p_poly->i->>0)::double precision; xi := (p_poly->i->>1)::double precision;
    yj := (p_poly->j->>0)::double precision; xj := (p_poly->j->>1)::double precision;
    if ((yi > p_lat) <> (yj > p_lat)) and
       (p_lng < (xj - xi) * (p_lat - yi) / (yj - yi) + xi) then
      dentro := not dentro;
    end if;
    j := i;
  end loop;
  return dentro;
end $$;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
select public._policies('clientes',
  array['clientes.gestionar','reclamos.ver','turnos.ver','reportes.ver','cotizador.usar','prospectos.gestionar','panel.ver'],
  array['clientes.gestionar']);
select public._policies('sitios',
  array['clientes.gestionar','turnos.ver','asistencia.ver','mapa.ver','reclamos.ver','pedidos.ver','stock.ver','checklists.gestionar','recorridos.gestionar','reportes.ver','panel.ver'],
  array['clientes.gestionar'], 'id');
select public._policies('empleados',
  array['personal.ver','personal.gestionar','asistencia.ver','turnos.ver','horas.ver','prenomina.ver','ausencias.ver','mapa.ver','panel.ver'],
  array['personal.gestionar']);
select public._policies('empleado_sitios',
  array['personal.ver','turnos.ver','ausencias.ver'],
  array['personal.gestionar']);
select public._policies('empleado_documentos', array['personal.ver'], array['personal.gestionar']);
select public._policies('feriados',
  array['panel.ver','horas.ver','prenomina.ver','turnos.ver','configuracion.gestionar'],
  array['configuracion.gestionar']);

-- Campo: cada persona ve su propio legajo y sus sitios habilitados
create policy empleados_propio on public.empleados for select to authenticated
  using (id = auth_empleado_id());
create policy sitios_propios on public.sitios for select to authenticated
  using (empresa_id = auth_empresa_id() and auth_empleado_id() is not null);
create policy empleado_sitios_propio on public.empleado_sitios for select to authenticated
  using (empleado_id = auth_empleado_id());
create policy feriados_todos on public.feriados for select to authenticated
  using (empresa_id = auth_empresa_id());
-- Portal: el cliente ve su propia ficha y sus sitios
create policy clientes_portal on public.clientes for select to authenticated
  using (id = auth_cliente_id());
create policy sitios_portal on public.sitios for select to authenticated
  using (cliente_id is not null and cliente_id = auth_cliente_id());
