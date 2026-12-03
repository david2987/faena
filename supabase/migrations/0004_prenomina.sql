-- =====================================================================
-- Jornix · 0004 · Prenómina (validada = congelada para siempre)
-- El cálculo se hace en lib/domain/prenomina.ts (server action) y se persiste acá.
-- =====================================================================

create table public.prenominas (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresas(id) on delete cascade,
  nombre         text not null,
  tipo_periodo   text not null check (tipo_periodo in ('semanal','quincenal','mensual','libre')),
  desde          date not null,
  hasta          date not null,
  estado         text not null default 'borrador' check (estado in ('borrador','validada')),
  total          numeric(16,2) not null default 0,
  calculada_en   timestamptz,
  validada_por   uuid references public.perfiles(id),
  validada_en    timestamptz,
  created_at     timestamptz not null default now(),
  check (hasta >= desde)
);
create index on public.prenominas (empresa_id, desde desc);

create table public.prenomina_items (
  id                     uuid primary key default gen_random_uuid(),
  empresa_id             uuid not null references public.empresas(id) on delete cascade,
  prenomina_id           uuid not null references public.prenominas(id) on delete cascade,
  empleado_id            uuid not null references public.empleados(id) on delete cascade,
  modalidad              text not null,
  jornadas               integer not null default 0,
  min_trabajados         integer not null default 0,
  min_normales           integer not null default 0,
  min_extra              integer not null default 0,
  min_nocturnos          integer not null default 0,
  min_feriado            integer not null default 0,
  min_retardo            integer not null default 0,
  min_salida_anticipada  integer not null default 0,
  jornadas_incompletas   integer not null default 0,
  faltas_injustificadas  integer not null default 0,
  basico                 numeric(14,2) not null default 0,
  importe_extra          numeric(14,2) not null default 0,
  importe_nocturno       numeric(14,2) not null default 0,
  importe_feriado        numeric(14,2) not null default 0,
  descuento_retardos     numeric(14,2) not null default 0,
  descuento_faltas       numeric(14,2) not null default 0,
  bonos                  numeric(14,2) not null default 0,
  descuentos             numeric(14,2) not null default 0,
  total                  numeric(14,2) not null default 0,
  detalle                jsonb,
  unique (prenomina_id, empleado_id)
);

-- Congelamiento: una prenómina validada rechaza cualquier cambio, para siempre
create or replace function public.prenomina_congelada() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_estado text;
begin
  if tg_table_name = 'prenominas' then
    if old.estado = 'validada' then
      raise exception 'Prenómina validada: no admite cambios' using errcode = '42501';
    end if;
    return coalesce(new, old);
  end if;
  select estado into v_estado from prenominas where id = coalesce(new.prenomina_id, old.prenomina_id);
  if v_estado = 'validada' then
    raise exception 'Prenómina validada: no admite cambios' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;

create trigger trg_prenominas_congelada before update or delete on public.prenominas
  for each row execute function public.prenomina_congelada();
create trigger trg_prenomina_items_congelada before insert or update or delete on public.prenomina_items
  for each row execute function public.prenomina_congelada();

create trigger aud_prenominas after insert or update or delete on public.prenominas
  for each row execute function public.auditar('prenomina');
create trigger aud_prenomina_items after update on public.prenomina_items
  for each row execute function public.auditar('prenomina');

create or replace function public.validar_prenomina(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v prenominas;
begin
  perform exigir_permiso('prenomina.validar');
  select * into v from prenominas where id = p_id and empresa_id = auth_empresa_id() for update;
  if not found then raise exception 'Prenómina inexistente'; end if;
  if v.estado = 'validada' then raise exception 'Ya está validada'; end if;
  if v.calculada_en is null then raise exception 'Calcule la prenómina antes de validarla'; end if;
  update prenominas
     set estado = 'validada', validada_por = auth.uid(), validada_en = now(),
         total = (select coalesce(sum(total),0) from prenomina_items where prenomina_id = p_id)
   where id = p_id;
end $$;
grant execute on function public.validar_prenomina(uuid) to authenticated;

select public._policies('prenominas', array['prenomina.ver','prenomina.generar','prenomina.validar'], array['prenomina.generar']);
select public._policies('prenomina_items', array['prenomina.ver','prenomina.generar','prenomina.validar'], array['prenomina.generar']);
