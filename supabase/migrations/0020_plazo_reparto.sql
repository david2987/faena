-- =====================================================================
-- Jornix · 0020 · Plazo máximo de reparto y alertas de urgencia
-- ---------------------------------------------------------------------
-- Cuando la oficina aprueba (o modifica y aprueba) un pedido, queda «en proceso»
-- y corre un plazo máximo para entregarlo (7 días por defecto, configurable con
-- `pedidos_dias_reparto`). El repartidor elige cuándo lo lleva (24/48/72 hs… o una
-- fecha) dentro de ese plazo. Un día antes del vencimiento se avisa al repartidor y
-- a la oficina; vencido, el pedido pasa a «urgente de reparto» y se vuelve a avisar.
-- =====================================================================

alter table public.pedidos
  add column if not exists limite_entrega    timestamptz,
  add column if not exists plazo_fijado_por  uuid references public.perfiles(id),
  add column if not exists alerta_previa_en  timestamptz,
  add column if not exists vencido_en        timestamptz;

create index if not exists pedidos_reparto_abierto_idx on public.pedidos (limite_entrega)
  where estado in ('aprobado','parcial','en_camino');

create or replace function public._dias_reparto(p_empresa uuid) returns integer
language sql stable security definer set search_path = public as $$
  select greatest(1, least(60, coalesce((config->>'pedidos_dias_reparto')::int, 7))) from empresas where id = p_empresa
$$;
revoke all on function public._dias_reparto(uuid) from public, anon, authenticated;

-- Pedidos ya aprobados: el plazo corre desde su aprobación
update public.pedidos set limite_entrega = aprobado_en + make_interval(days => public._dias_reparto(empresa_id))
 where limite_entrega is null and aprobado_en is not null and estado in ('aprobado','parcial','en_camino');

-- Al pasar a «en proceso» arranca el plazo; la fecha estimada no puede pasarse de él
create or replace function public._pedido_plazo_reparto() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_tz text; v_lim date;
begin
  if new.estado = 'aprobado' and old.estado = 'pendiente' then
    new.limite_entrega := now() + make_interval(days => _dias_reparto(new.empresa_id));
  end if;
  if new.entrega_estimada is not null and new.limite_entrega is not null
     and new.entrega_estimada is distinct from old.entrega_estimada then
    select zona_horaria into v_tz from empresas where id = new.empresa_id;
    v_lim := (new.limite_entrega at time zone v_tz)::date;
    if new.entrega_estimada > v_lim then
      raise exception 'La entrega no puede pasar el plazo máximo de reparto (%)', to_char(v_lim, 'DD/MM');
    end if;
  end if;
  return new;
end $$;
revoke all on function public._pedido_plazo_reparto() from public, anon, authenticated;
drop trigger if exists trg_pedido_plazo_reparto on public.pedidos;
create trigger trg_pedido_plazo_reparto before update on public.pedidos
  for each row execute function public._pedido_plazo_reparto();

-- El repartidor elige cuándo lo lleva (dentro del plazo máximo)
create or replace function public.fijar_plazo_reparto(p_pedido uuid, p_plazo_horas integer default null, p_fecha date default null)
returns date language plpgsql security definer set search_path = public as $$
declare v pedidos; v_tz text; v_fecha date; v_cuando text;
begin
  perform exigir_permiso('pedidos.entregar');
  select * into v from pedidos where id = p_pedido and empresa_id = auth_empresa_id() for update;
  if not found then raise exception 'Pedido inexistente'; end if;
  if v.estado not in ('aprobado','parcial','en_camino') then raise exception 'El pedido no está en proceso'; end if;
  if p_plazo_horas is null and p_fecha is null then raise exception 'Elegí cuándo lo llevás'; end if;
  if p_plazo_horas is not null and p_plazo_horas not between 1 and 1440 then raise exception 'Plazo inválido'; end if;
  select zona_horaria into v_tz from empresas where id = v.empresa_id;
  v_fecha := coalesce(((now() + make_interval(hours => p_plazo_horas)) at time zone v_tz)::date, p_fecha);
  if v_fecha < (now() at time zone v_tz)::date then raise exception 'La fecha ya pasó'; end if;

  update pedidos set entrega_estimada = v_fecha, plazo_horas = p_plazo_horas, plazo_fijado_por = auth.uid()
   where id = p_pedido;

  v_cuando := case when p_plazo_horas is not null then 'en ' || p_plazo_horas || ' hs (' || to_char(v_fecha, 'DD/MM') || ')'
                   else 'el ' || to_char(v_fecha, 'DD/MM') end;
  if v.creado_por is not null then
    perform notificar(v.empresa_id, null, 'pedido', 'Tu pedido #' || v.numero || ' llega ' || v_cuando,
      'El repartidor fijó la fecha de entrega', '/campo/pedidos', v.creado_por);
  end if;
  perform notificar(v.empresa_id, 'pedidos.aprobar', 'pedido', 'Pedido #' || v.numero || ': el repartidor lo lleva ' || v_cuando,
    (select nombre from sitios where id = v.sitio_id), '/pedido/' || v.id);
  return v_fecha;
end $$;
revoke all on function public.fijar_plazo_reparto(uuid, integer, date) from public, anon;
grant execute on function public.fijar_plazo_reparto(uuid, integer, date) to authenticated;

-- Avisos de plazo (pg_cron cada hora; también se puede llamar a mano)
create or replace function public.revisar_repartos() returns integer
language plpgsql security definer set search_path = public as $$
declare p record; n integer := 0; v_sitio text; v_tz text;
begin
  -- Falta 1 día
  for p in select * from pedidos
            where estado in ('aprobado','parcial','en_camino') and alerta_previa_en is null
              and limite_entrega > now() and limite_entrega <= now() + interval '24 hours'
  loop
    select nombre into v_sitio from sitios where id = p.sitio_id;
    select zona_horaria into v_tz from empresas where id = p.empresa_id;
    update pedidos set alerta_previa_en = now() where id = p.id;
    perform notificar(p.empresa_id, 'pedidos.entregar', 'pedido',
      'Pedido #' || p.numero || ': queda 1 día para entregarlo en ' || v_sitio,
      'Vence el ' || to_char(p.limite_entrega at time zone v_tz, 'DD/MM HH24:MI') || ' · pidió ' || coalesce(p.solicitante_nombre, '—'), '/pedido/' || p.id);
    perform notificar(p.empresa_id, 'pedidos.aprobar', 'pedido',
      'Pedido #' || p.numero || ' de ' || v_sitio || ' vence mañana sin entregar',
      'Plazo máximo de reparto: ' || to_char(p.limite_entrega at time zone v_tz, 'DD/MM HH24:MI'), '/pedido/' || p.id);
    n := n + 1;
  end loop;

  -- Vencido: urgente de reparto
  for p in select * from pedidos
            where estado in ('aprobado','parcial','en_camino') and vencido_en is null and limite_entrega <= now()
  loop
    select nombre into v_sitio from sitios where id = p.sitio_id;
    update pedidos set vencido_en = now(), prioridad = 'urgente', alerta_previa_en = coalesce(alerta_previa_en, now()) where id = p.id;
    perform notificar(p.empresa_id, 'pedidos.entregar', 'pedido',
      'URGENTE: pedido #' || p.numero || ' de ' || v_sitio || ' pasó el plazo de ' || _dias_reparto(p.empresa_id) || ' días',
      'Pidió ' || coalesce(p.solicitante_nombre, '—') || ' · ' || _resumen_items(p.id), '/pedido/' || p.id);
    perform notificar(p.empresa_id, 'pedidos.aprobar', 'pedido',
      'URGENTE: pedido #' || p.numero || ' de ' || v_sitio || ' sin entregar hace más de ' || _dias_reparto(p.empresa_id) || ' días',
      'Quedó como urgente de reparto · pidió ' || coalesce(p.solicitante_nombre, '—'), '/pedido/' || p.id);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.revisar_repartos() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('jornix-revisar-repartos', '23 * * * *', 'select public.revisar_repartos()');
  end if;
exception when others then
  raise notice 'pg_cron no disponible: %', sqlerrm;
end $$;

notify pgrst, 'reload schema';
