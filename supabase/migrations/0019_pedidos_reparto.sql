-- =====================================================================
-- Jornix · 0019 · Pedidos con reparto, recepción firmada y control de consumo
-- ---------------------------------------------------------------------
-- Circuito:
--   1. El personal pide materiales (desde el QR del sitio o la app) → «pendiente».
--      Avisa a la oficina (quién pidió y qué) y, como copia, al repartidor.
--   2. La oficina modifica, rechaza o aprueba con fecha estimada de entrega
--      (48 hs, 72 hs… o una fecha) → «aprobado». Avisa al repartidor y a quien pidió.
--   3. El repartidor despacha (sale del depósito, se descuenta el stock y se arma
--      el remito) → «en_camino». Avisa a quien pidió.
--   4. El personal del sitio controla lo que le dejan contra lo pedido, marca lo
--      recibido y firma → «entregado» (o «parcial» si falta despachar). Queda la
--      fecha y la firma. Si recibe menos de lo despachado, avisa a la oficina.
--   5. Cada pedido se compara con lo entregado al sitio en los 3 meses anteriores:
--      si con este pedido el mes supera el promedio (más una tolerancia), el pedido
--      queda «observado» y se avisa a la oficina para revisar el motivo.
-- Rol nuevo «repartidor» (app de campo): ve los pedidos y los entrega.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Columnas y estados
-- ---------------------------------------------------------------------
alter table public.pedidos drop constraint if exists pedidos_estado_check;
alter table public.pedidos add constraint pedidos_estado_check
  check (estado in ('pendiente','aprobado','en_camino','parcial','entregado','rechazado','cancelado'));

alter table public.pedidos
  add column if not exists solicitante_nombre    text,
  add column if not exists entrega_estimada      date,
  add column if not exists plazo_horas           integer check (plazo_horas is null or plazo_horas between 1 and 2160),
  add column if not exists modificado            boolean not null default false,
  add column if not exists despachado_en         timestamptz,
  add column if not exists recibido_en           timestamptz,
  add column if not exists observado             boolean not null default false,
  add column if not exists observado_motivo      text,
  add column if not exists observado_revisado_por uuid references public.perfiles(id),
  add column if not exists observado_revisado_en timestamptz,
  add column if not exists observado_nota        text;

create index if not exists pedidos_observado_idx on public.pedidos (empresa_id) where observado and observado_revisado_en is null;
create index if not exists pedidos_empleado_idx on public.pedidos (empresa_id, empleado_id, created_at desc);
create index if not exists pedidos_sitio_idx on public.pedidos (empresa_id, sitio_id, created_at desc);

-- Quién pidió, como foto (el repartidor no ve legajos)
update public.pedidos p
   set solicitante_nombre = coalesce(
         (select trim(e.nombre || ' ' || coalesce(e.apellido, '')) from public.empleados e where e.id = p.empleado_id),
         (select pf.nombre from public.perfiles pf where pf.id = p.creado_por))
 where p.solicitante_nombre is null;

-- La entrega (remito) ahora puede salir «en camino» y la recibe el personal del sitio
alter table public.entregas alter column recibe_nombre drop not null;
alter table public.entregas
  add column if not exists estado                 text not null default 'recibida' check (estado in ('en_camino','recibida')),
  add column if not exists recibido_en            timestamptz,
  add column if not exists recibido_por           uuid references public.perfiles(id),
  add column if not exists firma_recepcion_path   text,
  add column if not exists recepcion_conforme     boolean,
  add column if not exists recepcion_observaciones text;
update public.entregas set recibido_en = created_at where recibido_en is null and estado = 'recibida';

alter table public.entrega_items add column if not exists cantidad_recibida numeric(14,3);

-- La oficina puede agregar materiales que no se pidieron (cantidad pedida 0)
alter table public.pedido_items drop constraint if exists pedido_items_cantidad_check;
alter table public.pedido_items add constraint pedido_items_cantidad_check check (cantidad >= 0);
alter table public.pedido_items add column if not exists agregado boolean not null default false;

-- Todo cambio pasa por las funciones: el personal sólo puede cancelar su pedido pendiente
revoke update on public.pedidos from authenticated;
grant update (estado) on public.pedidos to authenticated;

-- ---------------------------------------------------------------------
-- 2. Permisos del rol «repartidor»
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
      'prenomina.ver','prenomina.generar','prenomina.validar','recibos.gestionar','ausencias.ver','licencias.aprobar',
      'turnos.ver','compras.gestionar','stock.ver','reportes.ver']),
    ('deposito', 'Depósito / Pañol', 'panel', 'empresa', array[
      'panel.ver','catalogo.gestionar','stock.ver','stock.mover','pedidos.ver','pedidos.aprobar',
      'pedidos.entregar','compras.gestionar']),
    ('comercial', 'Comercial', 'panel', 'empresa', array[
      'panel.ver','clientes.gestionar','cotizador.usar','prospectos.gestionar','reportes.ver','reclamos.ver']),
    ('supervisor', 'Supervisor', 'campo', 'zona', array[
      'fichaje.marcar','turnos.ver','ausencias.ver','cobertura.asignar','asistencia.ver',
      'pedidos.crear','pedidos.ver','pedidos.aprobar','recorridos.gestionar','checklists.ejecutar',
      'licencias.solicitar','reclamos.ver','recibos.firmar']),
    ('encargado', 'Encargado', 'campo', 'propio', array[
      'fichaje.marcar','checklists.ejecutar','pedidos.crear','licencias.solicitar','recibos.firmar']),
    ('operario', 'Operario', 'campo', 'propio', array[
      'fichaje.marcar','checklists.ejecutar','pedidos.crear','licencias.solicitar','recibos.firmar']),
    ('repartidor', 'Repartidor', 'campo', 'empresa', array[
      'pedidos.ver','pedidos.entregar','fichaje.marcar','recibos.firmar']),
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

-- Empresas existentes: se agrega el rol (no toca los demás roles ya personalizados)
do $$
declare e record; v_rol uuid;
begin
  for e in select id from public.empresas loop
    if not exists (select 1 from public.roles where empresa_id = e.id and clave = 'repartidor') then
      insert into public.roles (empresa_id, clave, nombre, superficie, alcance, sistema)
      values (e.id, 'repartidor', 'Repartidor', 'campo', 'empresa', true) returning id into v_rol;
      insert into public.rol_permisos (rol_id, permiso)
      select v_rol, p.clave from public.permisos p
       where p.clave in ('pedidos.ver','pedidos.entregar','fichaje.marcar','recibos.firmar')
      on conflict do nothing;
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 3. Control de consumo: este pedido contra los 3 meses anteriores
-- ---------------------------------------------------------------------
-- Por material: lo entregado al sitio en el mes en curso + este pedido, contra el
-- promedio mensual de los 3 meses calendario anteriores (se promedia sobre los
-- meses en que el sitio recibió materiales, así un sitio nuevo no queda observado).
-- También compara el gasto valorizado del mes contra el promedio de gasto.
create or replace function public._consumo_pedido(p_pedido uuid)
returns table (material_id uuid, material text, unidad text, pedido numeric, mes_actual numeric,
               promedio_3m numeric, costo_unitario numeric, meses_con_datos integer, tolerancia_pct numeric, excede boolean)
language sql stable security definer set search_path = public as $$
  with p as (
    select pe.*, e.zona_horaria as tz,
           greatest(coalesce((e.config->>'pedidos_tolerancia_pct')::numeric, 20), 0) as tol
      from pedidos pe join empresas e on e.id = pe.empresa_id
     where pe.id = p_pedido
  ), r as (
    select p.*, date_trunc('month', p.created_at at time zone p.tz) as mes0 from p
  ), lim as (
    select r.*, (r.mes0 at time zone r.tz) as desde_mes, ((r.mes0 - interval '3 months') at time zone r.tz) as desde_3m from r
  ), propias as (
    select en.id from entregas en, lim where en.pedido_id = lim.id
  ), cons as (
    select sm.material_id, sm.cantidad, sm.created_at, lim.desde_mes, lim.desde_3m, lim.tz
      from stock_movimientos sm, lim
     where sm.empresa_id = lim.empresa_id and sm.sitio_id = lim.sitio_id and sm.tipo = 'consumo'
       and sm.created_at >= lim.desde_3m
       and not (sm.referencia_tipo = 'entrega' and sm.referencia_id in (select id from propias))
  ), meses as (
    select count(distinct date_trunc('month', c.created_at at time zone c.tz))::int as n
      from cons c where c.created_at < c.desde_mes
  ), items as (
    select pi.material_id, sum(coalesce(pi.cantidad_aprobada, pi.cantidad)) as cant
      from pedido_items pi where pi.pedido_id = p_pedido group by pi.material_id
  )
  select i.material_id, m.nombre, m.unidad, i.cant,
         coalesce((select sum(c.cantidad) from cons c where c.material_id = i.material_id and c.created_at >= c.desde_mes), 0),
         round(coalesce((select sum(c.cantidad) from cons c where c.material_id = i.material_id and c.created_at < c.desde_mes), 0)
               / greatest((select n from meses), 1), 3),
         coalesce(m.costo_unitario, 0),
         (select n from meses),
         (select tol from lim),
         false
    from items i join materiales m on m.id = i.material_id
$$;
revoke all on function public._consumo_pedido(uuid) from public, anon, authenticated;

-- Cantidad para los avisos: 2,5 / 10 (sin ceros de más)
create or replace function public._num(x numeric) returns text
language sql immutable as $$ select replace(trim_scale(round(x, 3))::text, '.', ',') $$;
revoke all on function public._num(numeric) from public, anon, authenticated;

-- Regla (igual que evaluarConsumo() en lib/domain/pedidos.ts)
create or replace function public._excede(p_mes numeric, p_pedido numeric, p_promedio numeric, p_tol numeric)
returns boolean language sql immutable as $$
  select coalesce(p_promedio, 0) > 0 and coalesce(p_mes, 0) + coalesce(p_pedido, 0) > p_promedio * (1 + coalesce(p_tol, 0) / 100.0)
$$;
revoke all on function public._excede(numeric, numeric, numeric, numeric) from public, anon, authenticated;

-- Para la oficina, el repartidor y quien pidió
create or replace function public.analisis_consumo_pedido(p_pedido uuid)
returns table (material_id uuid, material text, unidad text, pedido numeric, mes_actual numeric,
               promedio_3m numeric, costo_unitario numeric, meses_con_datos integer, tolerancia_pct numeric, excede boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from pedidos where id = p_pedido and empresa_id = auth_empresa_id()
                   and (creado_por = auth.uid() or tiene_algun_permiso(array['pedidos.ver','pedidos.aprobar','pedidos.entregar','reportes.ver']))) then
    raise exception 'Pedido inexistente';
  end if;
  return query
    select c.material_id, c.material, c.unidad, c.pedido, c.mes_actual, c.promedio_3m, c.costo_unitario,
           c.meses_con_datos, c.tolerancia_pct, _excede(c.mes_actual, c.pedido, c.promedio_3m, c.tolerancia_pct)
      from _consumo_pedido(p_pedido) c order by c.material;
end $$;
revoke all on function public.analisis_consumo_pedido(uuid) from public, anon;
grant execute on function public.analisis_consumo_pedido(uuid) to authenticated;

-- Marca u observa el pedido; avisa a la oficina cuando pasa a observado
create or replace function public._evaluar_pedido(p_pedido uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v pedidos; v_motivo text; v_gasto_mes numeric; v_gasto_prom numeric; v_gasto_ped numeric; v_tol numeric;
begin
  select * into v from pedidos where id = p_pedido;
  if not found then return; end if;

  select string_agg(format('%s: %s %s en el mes con este pedido, promedio %s', c.material,
                           _num(c.mes_actual + c.pedido), c.unidad,
                           _num(c.promedio_3m)), '; ' order by c.material),
         sum(c.mes_actual * c.costo_unitario), sum(c.promedio_3m * c.costo_unitario), sum(c.pedido * c.costo_unitario),
         max(c.tolerancia_pct)
    into v_motivo, v_gasto_mes, v_gasto_prom, v_gasto_ped, v_tol
    from _consumo_pedido(p_pedido) c
   where _excede(c.mes_actual, c.pedido, c.promedio_3m, c.tolerancia_pct);

  if v_motivo is null then
    update pedidos set observado = false, observado_motivo = null where id = p_pedido and observado and observado_revisado_en is null;
    return;
  end if;

  update pedidos set observado = true, observado_motivo = 'Por encima de los últimos 3 meses — ' || v_motivo where id = p_pedido;
  if not v.observado then
    perform notificar(v.empresa_id, 'pedidos.aprobar', 'pedido',
      'Pedido #' || v.numero || ' observado: se está pidiendo más que los últimos 3 meses',
      (select nombre from sitios where id = v.sitio_id) || ' · ' || coalesce(v.solicitante_nombre, '') || ' · ' || v_motivo,
      '/pedido/' || v.id);
  end if;
end $$;
revoke all on function public._evaluar_pedido(uuid) from public, anon, authenticated;

-- Resumen «3 × Lavandina, 2 × Trapos…» para los avisos
create or replace function public._resumen_items(p_pedido uuid) returns text
language sql stable security definer set search_path = public as $$
  select string_agg(_num(coalesce(pi.cantidad_aprobada, pi.cantidad)) || ' × ' || m.nombre, ', ' order by m.nombre)
    from pedido_items pi join materiales m on m.id = pi.material_id
   where pi.pedido_id = p_pedido and coalesce(pi.cantidad_aprobada, pi.cantidad) > 0
$$;
revoke all on function public._resumen_items(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Crear: el aviso sale con los materiales (antes salía sin ellos)
-- ---------------------------------------------------------------------
drop trigger if exists trg_notificar_pedido on public.pedidos;

create or replace function public.crear_pedido(p_sitio uuid, p_prioridad text, p_fecha date,
  p_observaciones text, p_items jsonb, p_id_local text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_emp uuid := auth_empresa_id(); it jsonb; v pedidos; v_sitio text; v_quien text; v_cant numeric;
begin
  perform exigir_permiso('pedidos.crear');
  if p_id_local is not null then
    select id into v_id from pedidos where empresa_id = v_emp and id_local = p_id_local;
    if found then return v_id; end if;
  end if;
  if jsonb_array_length(coalesce(p_items,'[]')) = 0 then raise exception 'El pedido no tiene materiales'; end if;
  select nombre into v_sitio from sitios where id = p_sitio and empresa_id = v_emp;
  if not found then raise exception 'Sitio inválido'; end if;

  v_quien := coalesce((select trim(e.nombre || ' ' || coalesce(e.apellido, '')) from empleados e where e.id = auth_empleado_id()),
                      (select nombre from perfiles where id = auth.uid()));

  insert into pedidos (empresa_id, sitio_id, empleado_id, prioridad, fecha_necesaria, observaciones, id_local, solicitante_nombre)
  values (v_emp, p_sitio, auth_empleado_id(), coalesce(p_prioridad,'normal'), p_fecha, p_observaciones, p_id_local, v_quien)
  returning * into v;
  v_id := v.id;

  for it in select * from jsonb_array_elements(p_items) loop
    v_cant := (it->>'cantidad')::numeric;
    continue when v_cant is null or v_cant <= 0;
    if not exists (select 1 from materiales where id = (it->>'material_id')::uuid and empresa_id = v_emp) then
      raise exception 'Material inválido';
    end if;
    insert into pedido_items (empresa_id, pedido_id, material_id, cantidad)
    values (v_emp, v_id, (it->>'material_id')::uuid, v_cant);
  end loop;
  if not exists (select 1 from pedido_items where pedido_id = v_id) then raise exception 'El pedido no tiene materiales'; end if;

  -- Original a la oficina; copia al repartidor
  perform notificar(v_emp, 'pedidos.aprobar', 'pedido', 'Pedido #' || v.numero || ' por aprobar · ' || v_sitio,
    coalesce(v_quien, 'Sin nombre') || ' pidió: ' || _resumen_items(v_id) || ' · prioridad ' || v.prioridad, '/pedido/' || v_id);
  perform notificar(v_emp, 'pedidos.entregar', 'pedido', 'Nuevo pedido #' || v.numero || ' de ' || v_sitio || ' (en revisión)',
    coalesce(v_quien, 'Sin nombre') || ' pidió: ' || _resumen_items(v_id), '/pedido/' || v_id);

  perform _evaluar_pedido(v_id);
  return v_id;
end $$;
grant execute on function public.crear_pedido(uuid, text, date, text, jsonb, text) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Aprobar (con cambios y fecha estimada) / rechazar
-- ---------------------------------------------------------------------
-- p_items: [{"id": pedido_item_id, "cantidad_aprobada": n}] y para agregar
--          [{"material_id": uuid, "cantidad_aprobada": n}]
create or replace function public.aprobar_pedido(p_pedido uuid, p_items jsonb default null,
  p_plazo_horas integer default null, p_entrega date default null, p_nota text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v pedidos; it jsonb; v_cant numeric; v_mod boolean := false; v_tz text; v_fecha date; v_sitio text; v_cuando text;
begin
  perform exigir_permiso('pedidos.aprobar');
  select * into v from pedidos where id = p_pedido and empresa_id = auth_empresa_id() for update;
  if not found then raise exception 'Pedido inexistente'; end if;
  if v.estado <> 'pendiente' then raise exception 'El pedido ya fue resuelto'; end if;
  if not (auth_alcance() = 'empresa' or sitio_en_alcance(v.sitio_id)) then raise exception 'El sitio no está en tu zona'; end if;

  update pedido_items set cantidad_aprobada = cantidad where pedido_id = p_pedido;
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]')) loop
    v_cant := greatest(coalesce((it->>'cantidad_aprobada')::numeric, 0), 0);
    if it ? 'id' and nullif(it->>'id', '') is not null then
      update pedido_items set cantidad_aprobada = v_cant
       where id = (it->>'id')::uuid and pedido_id = p_pedido and cantidad <> v_cant;
      if found then v_mod := true; end if;
    elsif v_cant > 0 then
      if not exists (select 1 from materiales where id = (it->>'material_id')::uuid and empresa_id = v.empresa_id) then
        raise exception 'Material inválido';
      end if;
      insert into pedido_items (empresa_id, pedido_id, material_id, cantidad, cantidad_aprobada, agregado)
      values (v.empresa_id, p_pedido, (it->>'material_id')::uuid, 0, v_cant, true);
      v_mod := true;
    end if;
  end loop;
  if not exists (select 1 from pedido_items where pedido_id = p_pedido and cantidad_aprobada > 0) then
    raise exception 'No quedó nada para entregar: rechazá el pedido';
  end if;

  select zona_horaria into v_tz from empresas where id = v.empresa_id;
  v_fecha := case when p_plazo_horas is not null then ((now() + make_interval(hours => p_plazo_horas)) at time zone v_tz)::date
                  else p_entrega end;
  if v_fecha is not null and v_fecha < (now() at time zone v_tz)::date then raise exception 'La fecha de entrega ya pasó'; end if;

  update pedidos set estado = 'aprobado', aprobado_por = auth.uid(), aprobado_en = now(), modificado = v_mod,
         entrega_estimada = v_fecha, plazo_horas = p_plazo_horas,
         observado_nota = coalesce(nullif(trim(p_nota), ''), observado_nota)
   where id = p_pedido;
  perform _evaluar_pedido(p_pedido);
  -- Si sigue observado y la oficina dejó el motivo al aprobar, queda revisado
  if nullif(trim(p_nota), '') is not null then
    update pedidos set observado_revisado_por = auth.uid(), observado_revisado_en = now()
     where id = p_pedido and observado and observado_revisado_en is null;
  end if;

  v_sitio := (select nombre from sitios where id = v.sitio_id);
  v_cuando := case when p_plazo_horas is not null then 'en ' || p_plazo_horas || ' hs (' || to_char(v_fecha, 'DD/MM') || ')'
                   when v_fecha is not null then 'el ' || to_char(v_fecha, 'DD/MM') else 'sin fecha estimada' end;
  perform notificar(v.empresa_id, 'pedidos.entregar', 'pedido',
    'Pedido #' || v.numero || ' aprobado: listo para entregar en ' || v_sitio,
    'Pidió ' || coalesce(v.solicitante_nombre, '—') || ' · entrega ' || v_cuando || ' · ' || _resumen_items(p_pedido), '/pedido/' || v.id);
  if v.creado_por is not null then
    perform notificar(v.empresa_id, null, 'pedido', 'Tu pedido #' || v.numero || ' fue aprobado' || case when v_mod then ' con cambios' else '' end,
      'Entrega ' || v_cuando || ' · ' || _resumen_items(p_pedido), '/campo/pedidos', v.creado_por);
  end if;
end $$;
revoke all on function public.aprobar_pedido(uuid, jsonb, integer, date, text) from public, anon;
grant execute on function public.aprobar_pedido(uuid, jsonb, integer, date, text) to authenticated;

-- La función anterior queda para compatibilidad; ahora aprueba por la nueva y avisa al rechazar
create or replace function public.resolver_pedido(p_pedido uuid, p_aprobar boolean, p_items jsonb default null,
  p_motivo text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v pedidos;
begin
  perform exigir_permiso('pedidos.aprobar');
  if p_aprobar then
    perform aprobar_pedido(p_pedido, p_items);
    return;
  end if;
  select * into v from pedidos where id = p_pedido and empresa_id = auth_empresa_id() for update;
  if not found then raise exception 'Pedido inexistente'; end if;
  if v.estado <> 'pendiente' then raise exception 'El pedido ya fue resuelto'; end if;
  if not (auth_alcance() = 'empresa' or sitio_en_alcance(v.sitio_id)) then raise exception 'El sitio no está en tu zona'; end if;
  if coalesce(trim(p_motivo),'') = '' then raise exception 'Indique el motivo del rechazo'; end if;
  update pedidos set estado = 'rechazado', motivo_rechazo = p_motivo, aprobado_por = auth.uid(), aprobado_en = now()
   where id = p_pedido;
  if v.creado_por is not null then
    perform notificar(v.empresa_id, null, 'pedido', 'Tu pedido #' || v.numero || ' fue rechazado', p_motivo, '/campo/pedidos', v.creado_por);
  end if;
end $$;
grant execute on function public.resolver_pedido(uuid, boolean, jsonb, text) to authenticated;

-- La oficina deja constancia de por qué se aceptó un pedido observado
create or replace function public.revisar_observado(p_pedido uuid, p_nota text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform exigir_permiso('pedidos.aprobar');
  if coalesce(trim(p_nota), '') = '' then raise exception 'Escribí el motivo'; end if;
  update pedidos set observado_revisado_por = auth.uid(), observado_revisado_en = now(), observado_nota = trim(p_nota)
   where id = p_pedido and empresa_id = auth_empresa_id() and observado;
  if not found then raise exception 'El pedido no está observado'; end if;
end $$;
revoke all on function public.revisar_observado(uuid, text) from public, anon;
grant execute on function public.revisar_observado(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Despachar (repartidor): sale del depósito → «en_camino»
-- ---------------------------------------------------------------------
-- p_items: [{"id": pedido_item_id, "cantidad": n}]
create or replace function public._despachar(p_pedido uuid, p_deposito uuid, p_items jsonb, p_avisar boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare v pedidos; v_entrega uuid; it jsonb; pi pedido_items; v_cant numeric; v_costo numeric; v_num integer;
begin
  select * into v from pedidos where id = p_pedido and empresa_id = auth_empresa_id() for update;
  if not found then raise exception 'Pedido inexistente'; end if;
  if v.estado not in ('aprobado','parcial') then raise exception 'El pedido no está aprobado'; end if;
  if not exists (select 1 from depositos where id = p_deposito and empresa_id = v.empresa_id) then
    raise exception 'Depósito inválido';
  end if;

  insert into entregas (empresa_id, pedido_id, deposito_id, estado)
  values (v.empresa_id, p_pedido, p_deposito, 'en_camino')
  returning id, numero into v_entrega, v_num;

  for it in select * from jsonb_array_elements(coalesce(p_items, '[]')) loop
    v_cant := (it->>'cantidad')::numeric;
    continue when v_cant is null or v_cant <= 0;
    select * into pi from pedido_items where id = (it->>'id')::uuid and pedido_id = p_pedido for update;
    if not found then raise exception 'Ítem inválido'; end if;
    if pi.cantidad_entregada + v_cant > coalesce(pi.cantidad_aprobada, pi.cantidad) then
      raise exception 'Se intenta entregar más de lo aprobado';
    end if;
    select costo_unitario into v_costo from materiales where id = pi.material_id;
    insert into entrega_items (empresa_id, entrega_id, pedido_item_id, material_id, cantidad)
    values (v.empresa_id, v_entrega, pi.id, pi.material_id, v_cant);
    insert into stock_movimientos (empresa_id, tipo, material_id, deposito_id, cantidad, costo_unitario,
                                   sitio_id, referencia_tipo, referencia_id)
    values (v.empresa_id, 'consumo', pi.material_id, p_deposito, v_cant, v_costo, v.sitio_id, 'entrega', v_entrega);
    update pedido_items set cantidad_entregada = cantidad_entregada + v_cant where id = pi.id;
  end loop;
  if not exists (select 1 from entrega_items where entrega_id = v_entrega) then
    raise exception 'La entrega no tiene cantidades';
  end if;

  update pedidos set estado = 'en_camino', despachado_en = now() where id = p_pedido;
  if p_avisar and v.creado_por is not null then
    perform notificar(v.empresa_id, null, 'pedido', 'Tu pedido #' || v.numero || ' está en camino',
      'Cuando llegue, controlalo y firmá la recepción · remito #' || v_num, '/campo/pedidos', v.creado_por);
  end if;
  return v_entrega;
end $$;
revoke all on function public._despachar(uuid, uuid, jsonb, boolean) from public, anon, authenticated;

create or replace function public.despachar_pedido(p_pedido uuid, p_deposito uuid, p_items jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
begin
  perform exigir_permiso('pedidos.entregar');
  return _despachar(p_pedido, p_deposito, p_items, true);
end $$;
revoke all on function public.despachar_pedido(uuid, uuid, jsonb) from public, anon;
grant execute on function public.despachar_pedido(uuid, uuid, jsonb) to authenticated;

-- Entrega en mano desde el panel (con firma en el momento): queda recibida
create or replace function public.entregar_pedido(p_pedido uuid, p_deposito uuid, p_items jsonb,
  p_recibe_nombre text, p_firma_path text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_entrega uuid; v pedidos; v_pend numeric;
begin
  perform exigir_permiso('pedidos.entregar');
  if coalesce(trim(p_recibe_nombre),'') = '' then raise exception 'Indique quién recibe'; end if;
  v_entrega := _despachar(p_pedido, p_deposito, p_items, false);
  update entregas set estado = 'recibida', recibe_nombre = p_recibe_nombre, firma_path = p_firma_path,
         firma_recepcion_path = p_firma_path, recibido_en = now(), recepcion_conforme = true
   where id = v_entrega;
  update entrega_items set cantidad_recibida = cantidad where entrega_id = v_entrega;
  select coalesce(sum(coalesce(cantidad_aprobada, cantidad) - cantidad_entregada), 0) into v_pend
    from pedido_items where pedido_id = p_pedido;
  update pedidos set estado = case when v_pend <= 0 then 'entregado' else 'parcial' end, recibido_en = now()
   where id = p_pedido;
  return v_entrega;
end $$;
grant execute on function public.entregar_pedido(uuid, uuid, jsonb, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 7. Recepción en el sitio: controla, firma y queda la fecha
-- ---------------------------------------------------------------------
create or replace function public._puede_recibir(v pedidos) returns boolean
language sql stable security definer set search_path = public as $$
  select v.empresa_id = auth_empresa_id() and (
    v.creado_por = auth.uid()
    or exists (select 1 from empleado_sitios es where es.empleado_id = auth_empleado_id() and es.sitio_id = v.sitio_id)
    or (tiene_permiso('pedidos.aprobar') and (auth_alcance() = 'empresa' or sitio_en_alcance(v.sitio_id))))
$$;
revoke all on function public._puede_recibir(pedidos) from public, anon, authenticated;

-- Remitos en camino que me toca recibir (los que pedí o de los sitios donde trabajo)
create or replace function public.pedidos_por_recibir() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x->>'despachado_en'), '[]'::jsonb) from (
    select jsonb_build_object(
      'entrega_id', en.id, 'remito', en.numero, 'despachado_en', en.created_at,
      'pedido_id', p.id, 'numero', p.numero, 'sitio', s.nombre, 'solicitante', p.solicitante_nombre,
      'pedido_en', p.created_at, 'entrega_estimada', p.entrega_estimada,
      'repartidor', (select nombre from perfiles where id = en.entregado_por),
      'items', (select jsonb_agg(jsonb_build_object('id', ei.id, 'material', m.nombre, 'unidad', m.unidad,
                       'despachado', ei.cantidad, 'pedido', pi.cantidad, 'aprobado', pi.cantidad_aprobada) order by m.nombre)
                  from entrega_items ei join pedido_items pi on pi.id = ei.pedido_item_id join materiales m on m.id = ei.material_id
                 where ei.entrega_id = en.id)) as x
      from entregas en join pedidos p on p.id = en.pedido_id join sitios s on s.id = p.sitio_id
     where en.estado = 'en_camino' and p.empresa_id = auth_empresa_id() and _puede_recibir(p)
  ) t
$$;
revoke all on function public.pedidos_por_recibir() from public, anon;
grant execute on function public.pedidos_por_recibir() to authenticated;

-- p_items: [{"id": entrega_item_id, "cantidad": n recibida}]
create or replace function public.confirmar_recepcion(p_entrega uuid, p_items jsonb, p_firma_path text,
  p_observaciones text default null) returns void
language plpgsql security definer set search_path = public as $$
declare en entregas; v pedidos; it jsonb; ei entrega_items; v_cant numeric; v_conforme boolean := true;
        v_pend numeric; v_faltan text; v_quien text;
begin
  select * into en from entregas where id = p_entrega and empresa_id = auth_empresa_id() for update;
  if not found then raise exception 'Remito inexistente'; end if;
  select * into v from pedidos where id = en.pedido_id for update;
  if not _puede_recibir(v) then raise exception 'No podés recibir este pedido'; end if;
  if en.estado <> 'en_camino' then raise exception 'Este remito ya fue recibido'; end if;
  if coalesce(p_firma_path, '') = '' then raise exception 'Falta tu firma'; end if;

  update entrega_items set cantidad_recibida = cantidad where entrega_id = p_entrega;
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]')) loop
    v_cant := (it->>'cantidad')::numeric;
    continue when v_cant is null;
    select * into ei from entrega_items where id = (it->>'id')::uuid and entrega_id = p_entrega;
    if not found then raise exception 'Ítem inválido'; end if;
    if v_cant < 0 or v_cant > ei.cantidad then raise exception 'La cantidad recibida no puede superar la despachada'; end if;
    update entrega_items set cantidad_recibida = v_cant where id = ei.id;
  end loop;

  select string_agg(_num(ei2.cantidad - ei2.cantidad_recibida) || ' × ' || m.nombre, ', ')
    into v_faltan
    from entrega_items ei2 join materiales m on m.id = ei2.material_id
   where ei2.entrega_id = p_entrega and ei2.cantidad_recibida < ei2.cantidad;
  v_conforme := v_faltan is null;
  if not v_conforme and coalesce(trim(p_observaciones), '') = '' then
    raise exception 'Contá qué pasó con lo que falta';
  end if;

  v_quien := coalesce((select trim(e.nombre || ' ' || coalesce(e.apellido, '')) from empleados e where e.id = auth_empleado_id()),
                      (select nombre from perfiles where id = auth.uid()));
  update entregas set estado = 'recibida', recibido_en = now(), recibido_por = auth.uid(), recibe_nombre = v_quien,
         firma_recepcion_path = p_firma_path, firma_path = coalesce(firma_path, p_firma_path),
         recepcion_conforme = v_conforme, recepcion_observaciones = nullif(trim(p_observaciones), '')
   where id = p_entrega;

  select coalesce(sum(coalesce(cantidad_aprobada, cantidad) - cantidad_entregada), 0) into v_pend
    from pedido_items where pedido_id = v.id;
  update pedidos set recibido_en = now(),
         estado = case when exists (select 1 from entregas where pedido_id = v.id and estado = 'en_camino') then 'en_camino'
                       when v_pend <= 0 then 'entregado' else 'parcial' end
   where id = v.id;

  if v_conforme then
    perform notificar(v.empresa_id, 'pedidos.entregar', 'pedido', 'Pedido #' || v.numero || ' recibido conforme',
      coalesce(v_quien, '') || ' firmó la recepción del remito #' || en.numero, '/pedido/' || v.id);
  else
    perform notificar(v.empresa_id, 'pedidos.aprobar', 'pedido', 'Pedido #' || v.numero || ' recibido con diferencias',
      coalesce(v_quien, '') || ' no recibió: ' || v_faltan || ' · ' || coalesce(p_observaciones, ''), '/pedido/' || v.id);
  end if;
end $$;
revoke all on function public.confirmar_recepcion(uuid, jsonb, text, text) from public, anon;
grant execute on function public.confirmar_recepcion(uuid, jsonb, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 8. Lecturas del personal: sus pedidos con remitos e ítems recibidos
-- ---------------------------------------------------------------------
create policy entregas_propias on public.entregas for select to authenticated
  using (exists (select 1 from pedidos p where p.id = pedido_id and p.creado_por = auth.uid()));
create policy entrega_items_propios on public.entrega_items for select to authenticated
  using (exists (select 1 from entregas en join pedidos p on p.id = en.pedido_id
                  where en.id = entrega_id and p.creado_por = auth.uid()));

notify pgrst, 'reload schema';
