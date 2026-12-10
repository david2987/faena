-- =====================================================================
-- Jornix · 0023 · Asistente de soporte con IA
-- ---------------------------------------------------------------------
-- Registro de consultas al asistente (para limitar el uso y mejorar la ayuda).
-- Cada usuario ve sólo las suyas; la app las graba con la sesión del usuario.
-- =====================================================================

create table public.soporte_consultas (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null references public.empresas(id) on delete cascade,
  perfil_id        uuid not null references public.perfiles(id) on delete cascade,
  pregunta         text not null check (length(pregunta) <= 4000),
  respuesta        text check (length(respuesta) <= 40000),
  ruta             text check (length(ruta) <= 300),
  modelo           text,
  tokens_entrada   integer,
  tokens_salida    integer,
  tokens_cache     integer,
  error            text,
  created_at       timestamptz not null default now()
);
create index on public.soporte_consultas (perfil_id, created_at desc);
create index on public.soporte_consultas (empresa_id, created_at desc);
alter table public.soporte_consultas enable row level security;
create policy soporte_consultas_leer on public.soporte_consultas for select to authenticated
  using (empresa_id = auth_empresa_id() and perfil_id = auth.uid());
create policy soporte_consultas_alta on public.soporte_consultas for insert to authenticated
  with check (empresa_id = auth_empresa_id() and perfil_id = auth.uid());
create trigger trg_fk_misma_empresa before insert or update on public.soporte_consultas
  for each row execute function public._fk_misma_empresa('perfil_id', 'perfiles');

-- Cupo: 20 consultas por hora por usuario y 300 por día por empresa
create or replace function public.soporte_cupo_disponible() returns boolean
language sql stable security definer set search_path = public as $$
  select auth_empresa_id() is not null
     and (select count(*) from soporte_consultas where perfil_id = auth.uid() and created_at > now() - interval '1 hour') < 20
     and (select count(*) from soporte_consultas where empresa_id = auth_empresa_id() and created_at > now() - interval '1 day') < 300
$$;
revoke all on function public.soporte_cupo_disponible() from public, anon;
grant execute on function public.soporte_cupo_disponible() to authenticated;
