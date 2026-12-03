-- =====================================================================
-- Jornix · 0010 · Corrige la recursión infinita en la RLS de sitios
-- ---------------------------------------------------------------------
-- El filtro por zona que arma _policies() consultaba public.sitios desde
-- la propia política de sitios ("infinite recursion detected in policy for
-- relation sitios"). Ahora la zona del sitio se lee con una función
-- security definer, que no vuelve a pasar por la RLS.
-- Se recrean las políticas de todas las tablas filtradas por sitio.
-- =====================================================================

create or replace function public.sitio_en_alcance(p_sitio uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case auth_alcance()
    when 'empresa' then true
    when 'zona' then exists (
      select 1 from sitios s join perfil_zonas pz on pz.zona_id = s.zona_id
       where s.id = p_sitio and pz.perfil_id = auth.uid())
    else false end
$$;
revoke all on function public.sitio_en_alcance(uuid) from public, anon;
grant execute on function public.sitio_en_alcance(uuid) to authenticated;

create or replace function public._policies(t text, leer text[], escribir text[], col_sitio text default null)
returns void language plpgsql as $$
declare v_scope text := '';
begin
  if col_sitio is not null then
    v_scope := format(' and (auth_alcance() = ''empresa'' or sitio_en_alcance(%I.%I))', t, col_sitio);
  end if;
  execute format('alter table public.%I enable row level security', t);
  execute format('drop policy if exists %I on public.%I', t || '_leer', t);
  execute format('create policy %I on public.%I for select to authenticated using (empresa_id = auth_empresa_id() and tiene_algun_permiso(%L::text[])%s)',
                 t || '_leer', t, leer, v_scope);
  if escribir is not null then
    execute format('drop policy if exists %I on public.%I', t || '_escribir', t);
    execute format('create policy %I on public.%I for all to authenticated using (empresa_id = auth_empresa_id() and tiene_algun_permiso(%L::text[])%s) with check (empresa_id = auth_empresa_id() and tiene_algun_permiso(%L::text[]))',
                   t || '_escribir', t, escribir, v_scope, escribir);
  end if;
end $$;
revoke all on function public._policies(text, text[], text[], text) from public;

-- Mismos permisos que en 0002–0006; sólo cambia el filtro por zona
select public._policies('sitios',
  array['clientes.gestionar','turnos.ver','asistencia.ver','mapa.ver','reclamos.ver','pedidos.ver','stock.ver','checklists.gestionar','recorridos.gestionar','reportes.ver','panel.ver'],
  array['clientes.gestionar'], 'id');
select public._policies('turnos',
  array['turnos.ver','turnos.gestionar','asistencia.ver','ausencias.ver','mapa.ver','horas.ver','prenomina.ver','panel.ver','reportes.ver'],
  array['turnos.gestionar'], 'sitio_id');
select public._policies('fichajes',
  array['asistencia.ver','mapa.ver','horas.ver','prenomina.ver','panel.ver','reportes.ver'],
  null, 'sitio_id');
select public._policies('faltas',
  array['ausencias.ver','cobertura.asignar','panel.ver','prenomina.ver','reportes.ver'],
  array['cobertura.asignar'], 'sitio_id');
select public._policies('novedades',
  array['asistencia.ver','panel.ver','recorridos.gestionar'],
  array['asistencia.ver'], 'sitio_id');
select public._policies('pedidos', array['pedidos.ver','pedidos.aprobar','pedidos.entregar','panel.ver'], null, 'sitio_id');
select public._policies('checklist_ejecuciones', array['checklists.gestionar','reportes.ver','panel.ver'], null, 'sitio_id');
select public._policies('recorridos', array['recorridos.gestionar','reportes.ver','panel.ver'], array['recorridos.gestionar'], 'sitio_id');
select public._policies('reclamos', array['reclamos.ver','reclamos.gestionar','panel.ver','reportes.ver'], array['reclamos.gestionar'], 'sitio_id');
