-- =====================================================================
-- Jornix · 0008 · Sistema: alta de empresa con roles de fábrica, storage, realtime, cron
-- =====================================================================

-- ---------------------------------------------------------------------
-- Roles por defecto (9). Espejo de lib/domain/permisos.ts → ROLES_POR_DEFECTO
-- ---------------------------------------------------------------------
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
      'prenomina.ver','prenomina.generar','prenomina.validar','ausencias.ver','licencias.aprobar',
      'turnos.ver','compras.gestionar','stock.ver','reportes.ver']),
    ('deposito', 'Depósito / Pañol', 'panel', 'empresa', array[
      'panel.ver','catalogo.gestionar','stock.ver','stock.mover','pedidos.ver','pedidos.aprobar',
      'pedidos.entregar','compras.gestionar']),
    ('comercial', 'Comercial', 'panel', 'empresa', array[
      'panel.ver','clientes.gestionar','cotizador.usar','prospectos.gestionar','reportes.ver','reclamos.ver']),
    ('supervisor', 'Supervisor', 'campo', 'zona', array[
      'fichaje.marcar','turnos.ver','ausencias.ver','cobertura.asignar','asistencia.ver',
      'pedidos.crear','pedidos.ver','pedidos.aprobar','recorridos.gestionar','checklists.ejecutar',
      'licencias.solicitar','reclamos.ver']),
    ('encargado', 'Encargado', 'campo', 'propio', array[
      'fichaje.marcar','checklists.ejecutar','pedidos.crear','licencias.solicitar']),
    ('operario', 'Operario', 'campo', 'propio', array[
      'fichaje.marcar','checklists.ejecutar','pedidos.crear','licencias.solicitar']),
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

-- Alta de una empresa nueva con su usuario de Dirección (lo usa scripts/bootstrap.mjs con service role)
create or replace function public.crear_empresa(p_nombre text, p_user_id uuid, p_nombre_usuario text, p_email text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_emp uuid; v_rol uuid;
begin
  insert into empresas (nombre) values (p_nombre) returning id into v_emp;
  perform crear_roles_por_defecto(v_emp);
  select id into v_rol from roles where empresa_id = v_emp and clave = 'direccion';
  insert into perfiles (id, empresa_id, rol_id, nombre, email) values (p_user_id, v_emp, v_rol, p_nombre_usuario, p_email);
  insert into zonas (empresa_id, nombre) values (v_emp, 'General');
  insert into depositos (empresa_id, nombre, tipo) values (v_emp, 'Depósito central', 'central');
  insert into cotizador_parametros (empresa_id, valores, creado_por) values (v_emp, '{
    "salario_hora": 4000, "cargas_sociales_pct": 27, "aguinaldo_vacaciones_pct": 13.5,
    "art_seguros_pct": 8, "adicional_nocturno_pct": 20, "adicional_finde_pct": 50,
    "uniforme_persona_mes": 25000, "transporte_dia": 3000, "supervision_pct": 6,
    "estructura_pct": 10, "margen_pct": 20, "iva_pct": 21 }'::jsonb, p_user_id);
  return v_emp;
end $$;
revoke all on function public.crear_empresa(text, uuid, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Avisos de documentación por vencer (30, 7 y 0 días)
-- ---------------------------------------------------------------------
create or replace function public.avisar_documentos() returns integer
language plpgsql security definer set search_path = public as $$
declare d record; n int := 0;
begin
  for d in
    select doc.*, e.nombre || ' ' || e.apellido as persona, (doc.vence_el - current_date) as dias
      from empleado_documentos doc join empleados e on e.id = doc.empleado_id
     where doc.vence_el - current_date in (30, 7, 0) and e.estado <> 'baja'
  loop
    perform notificar(d.empresa_id, 'personal.ver', 'documento',
      case when d.dias = 0 then 'Vence hoy: ' else 'Vence en ' || d.dias || ' días: ' end || d.tipo,
      d.persona, '/panel/personal/' || d.empleado_id);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.avisar_documentos() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Storage: bucket privado por empresa ({empresa_id}/...), URLs firmadas de 1 h
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('evidencias', 'evidencias', false, 10485760)
on conflict (id) do nothing;

create policy evidencias_leer on storage.objects for select to authenticated
  using (bucket_id = 'evidencias' and (storage.foldername(name))[1] = auth_empresa_id()::text);
create policy evidencias_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'evidencias' and (storage.foldername(name))[1] = auth_empresa_id()::text);

-- ---------------------------------------------------------------------
-- Realtime (panel en vivo)
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.fichajes, public.faltas, public.pedidos,
      public.reclamos, public.notificaciones, public.turnos;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Tareas programadas (pg_cron). Requiere habilitar la extensión en el dashboard.
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('jornix-detectar-faltas', '*/5 * * * *', 'select public.detectar_faltas()');
    perform cron.schedule('jornix-avisar-documentos', '0 11 * * *', 'select public.avisar_documentos()');
  end if;
exception when others then
  raise notice 'pg_cron no disponible: %', sqlerrm;
end $$;
