-- =====================================================================
-- Jornix · 0005 · Materiales: catálogo, depósitos, stock, pedidos, entregas, compras
-- =====================================================================

create table public.materiales (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null references public.empresas(id) on delete cascade,
  codigo          text not null,
  nombre          text not null,
  categoria       text,
  tipo            text not null default 'material' check (tipo in ('material','epp','herramienta')),
  unidad          text not null default 'u',
  costo_unitario  numeric(14,2) not null default 0,
  stock_minimo    numeric(14,3) not null default 0,
  activo          boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (empresa_id, codigo)
);

create table public.depositos (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  nombre      text not null,
  tipo        text not null default 'central' check (tipo in ('central','panol','obra','cliente')),
  sitio_id    uuid references public.sitios(id) on delete set null,
  activo      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.stock_existencias (
  empresa_id   uuid not null references public.empresas(id) on delete cascade,
  deposito_id  uuid not null references public.depositos(id) on delete cascade,
  material_id  uuid not null references public.materiales(id) on delete cascade,
  cantidad     numeric(14,3) not null default 0,
  primary key (deposito_id, material_id)
);

create table public.stock_movimientos (
  id                   uuid primary key default gen_random_uuid(),
  empresa_id           uuid not null references public.empresas(id) on delete cascade,
  tipo                 text not null check (tipo in ('ingreso','egreso','consumo','transferencia','ajuste')),
  material_id          uuid not null references public.materiales(id),
  deposito_id          uuid not null references public.depositos(id),
  deposito_destino_id  uuid references public.depositos(id),
  cantidad             numeric(14,3) not null,   -- positiva; en 'ajuste' puede ser negativa
  costo_unitario       numeric(14,2),
  sitio_id             uuid references public.sitios(id),   -- imputación de consumo
  referencia_tipo      text,      -- entrega, recepcion, manual
  referencia_id        uuid,
  observacion          text,
  autor_id             uuid references public.perfiles(id) default auth.uid(),
  created_at           timestamptz not null default now(),
  check (tipo = 'ajuste' or cantidad > 0),
  check (tipo <> 'transferencia' or deposito_destino_id is not null)
);
create index on public.stock_movimientos (empresa_id, created_at desc);
create index on public.stock_movimientos (sitio_id, created_at) where sitio_id is not null;

create trigger trg_stock_mov_inmutable before update or delete on public.stock_movimientos
  for each row execute function public.bloquear_modificacion();

-- Aplica el movimiento a las existencias; no permite negativo salvo configuración
create or replace function public.aplicar_movimiento() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_delta numeric; v_cant numeric; v_permite boolean;
begin
  select coalesce((config->>'stock_permite_negativo')::boolean, false) into v_permite
    from empresas where id = new.empresa_id;

  v_delta := case new.tipo
    when 'ingreso' then new.cantidad
    when 'ajuste'  then new.cantidad
    else -new.cantidad end;

  insert into stock_existencias (empresa_id, deposito_id, material_id, cantidad)
  values (new.empresa_id, new.deposito_id, new.material_id, v_delta)
  on conflict (deposito_id, material_id) do update set cantidad = stock_existencias.cantidad + v_delta
  returning cantidad into v_cant;

  if v_cant < 0 and not v_permite then
    raise exception 'Stock insuficiente en el depósito (quedaría en %)', v_cant using errcode = '23514';
  end if;

  if new.tipo = 'transferencia' then
    insert into stock_existencias (empresa_id, deposito_id, material_id, cantidad)
    values (new.empresa_id, new.deposito_destino_id, new.material_id, new.cantidad)
    on conflict (deposito_id, material_id) do update set cantidad = stock_existencias.cantidad + new.cantidad;
  end if;
  return new;
end $$;
create trigger trg_aplicar_movimiento after insert on public.stock_movimientos
  for each row execute function public.aplicar_movimiento();

-- ---------------------------------------------------------------------
-- Pedidos de materiales
-- ---------------------------------------------------------------------
create table public.pedidos (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null references public.empresas(id) on delete cascade,
  numero           integer,
  sitio_id         uuid not null references public.sitios(id),
  empleado_id      uuid references public.empleados(id),
  creado_por       uuid references public.perfiles(id) default auth.uid(),
  prioridad        text not null default 'normal' check (prioridad in ('baja','normal','alta','urgente')),
  fecha_necesaria  date,
  observaciones    text,
  estado           text not null default 'pendiente'
                   check (estado in ('pendiente','aprobado','parcial','entregado','rechazado','cancelado')),
  motivo_rechazo   text,
  aprobado_por     uuid references public.perfiles(id),
  aprobado_en      timestamptz,
  id_local         text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (empresa_id, numero)
);
create unique index on public.pedidos (empresa_id, id_local) where id_local is not null;
create index on public.pedidos (empresa_id, estado);

create table public.pedido_items (
  id                  uuid primary key default gen_random_uuid(),
  empresa_id          uuid not null references public.empresas(id) on delete cascade,
  pedido_id           uuid not null references public.pedidos(id) on delete cascade,
  material_id         uuid not null references public.materiales(id),
  cantidad            numeric(14,3) not null check (cantidad > 0),
  cantidad_aprobada   numeric(14,3),
  cantidad_entregada  numeric(14,3) not null default 0
);

create table public.entregas (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresas(id) on delete cascade,
  numero         integer,     -- número de remito
  pedido_id      uuid not null references public.pedidos(id),
  deposito_id    uuid not null references public.depositos(id),
  recibe_nombre  text not null,
  firma_path     text,
  entregado_por  uuid references public.perfiles(id) default auth.uid(),
  created_at     timestamptz not null default now(),
  unique (empresa_id, numero)
);

create table public.entrega_items (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null references public.empresas(id) on delete cascade,
  entrega_id      uuid not null references public.entregas(id) on delete cascade,
  pedido_item_id  uuid not null references public.pedido_items(id),
  material_id     uuid not null references public.materiales(id),
  cantidad        numeric(14,3) not null check (cantidad > 0)
);

create table public.sitio_contratado (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null references public.empresas(id) on delete cascade,
  sitio_id          uuid not null references public.sitios(id) on delete cascade,
  material_id       uuid not null references public.materiales(id) on delete cascade,
  cantidad_mensual  numeric(14,3) not null check (cantidad_mensual >= 0),
  unique (sitio_id, material_id)
);

-- ---------------------------------------------------------------------
-- Compras
-- ---------------------------------------------------------------------
create table public.proveedores (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  nombre      text not null,
  cuit        text,
  contacto    text,
  email       text,
  telefono    text,
  activo      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.ordenes_compra (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresas(id) on delete cascade,
  numero         integer,
  proveedor_id   uuid not null references public.proveedores(id),
  deposito_id    uuid not null references public.depositos(id),
  fecha          date not null default current_date,
  estado         text not null default 'borrador' check (estado in ('borrador','emitida','parcial','recibida','anulada')),
  observaciones  text,
  creado_por     uuid references public.perfiles(id) default auth.uid(),
  created_at     timestamptz not null default now(),
  unique (empresa_id, numero)
);

create table public.orden_compra_items (
  id                 uuid primary key default gen_random_uuid(),
  empresa_id         uuid not null references public.empresas(id) on delete cascade,
  orden_id           uuid not null references public.ordenes_compra(id) on delete cascade,
  material_id        uuid not null references public.materiales(id),
  cantidad           numeric(14,3) not null check (cantidad > 0),
  costo_unitario     numeric(14,2) not null default 0,
  cantidad_recibida  numeric(14,3) not null default 0
);

create table public.recepciones (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null references public.empresas(id) on delete cascade,
  orden_id        uuid not null references public.ordenes_compra(id),
  factura_numero  text,
  factura_fecha   date,
  items           jsonb not null,
  recibido_por    uuid references public.perfiles(id) default auth.uid(),
  created_at      timestamptz not null default now()
);

-- numeración, updated_at, auditoría
create trigger trg_pedidos_numero  before insert on public.pedidos        for each row execute function public.set_numero('pedido');
create trigger trg_entregas_numero before insert on public.entregas       for each row execute function public.set_numero('remito');
create trigger trg_oc_numero       before insert on public.ordenes_compra for each row execute function public.set_numero('orden_compra');
create trigger trg_materiales_upd  before update on public.materiales     for each row execute function public.set_updated_at();
create trigger trg_pedidos_upd     before update on public.pedidos        for each row execute function public.set_updated_at();
create trigger aud_materiales after insert or update or delete on public.materiales     for each row execute function public.auditar('stock');
create trigger aud_pedidos    after insert or update or delete on public.pedidos        for each row execute function public.auditar('pedidos');
create trigger aud_oc         after insert or update or delete on public.ordenes_compra for each row execute function public.auditar('compras');
create trigger aud_stock_mov  after insert on public.stock_movimientos for each row execute function public.auditar('stock');

-- Aviso de pedido nuevo
create or replace function public.notificar_pedido() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform notificar(new.empresa_id, 'pedidos.aprobar', 'pedido',
    'Pedido #' || new.numero || ' por aprobar',
    (select nombre from sitios where id = new.sitio_id) || ' · prioridad ' || new.prioridad, '/panel/pedidos');
  return new;
end $$;
create trigger trg_notificar_pedido after insert on public.pedidos for each row execute function public.notificar_pedido();

-- ---------------------------------------------------------------------
-- Funciones de negocio
-- ---------------------------------------------------------------------
-- p_items: [{"material_id": uuid, "cantidad": n}]
create or replace function public.crear_pedido(p_sitio uuid, p_prioridad text, p_fecha date,
  p_observaciones text, p_items jsonb, p_id_local text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_emp uuid := auth_empresa_id(); it jsonb;
begin
  perform exigir_permiso('pedidos.crear');
  if p_id_local is not null then
    select id into v_id from pedidos where empresa_id = v_emp and id_local = p_id_local;
    if found then return v_id; end if;
  end if;
  if jsonb_array_length(coalesce(p_items,'[]')) = 0 then raise exception 'El pedido no tiene materiales'; end if;
  if not exists (select 1 from sitios where id = p_sitio and empresa_id = v_emp) then raise exception 'Sitio inválido'; end if;

  insert into pedidos (empresa_id, sitio_id, empleado_id, prioridad, fecha_necesaria, observaciones, id_local)
  values (v_emp, p_sitio, auth_empleado_id(), coalesce(p_prioridad,'normal'), p_fecha, p_observaciones, p_id_local)
  returning id into v_id;

  for it in select * from jsonb_array_elements(p_items) loop
    if not exists (select 1 from materiales where id = (it->>'material_id')::uuid and empresa_id = v_emp) then
      raise exception 'Material inválido';
    end if;
    insert into pedido_items (empresa_id, pedido_id, material_id, cantidad)
    values (v_emp, v_id, (it->>'material_id')::uuid, (it->>'cantidad')::numeric);
  end loop;
  return v_id;
end $$;
grant execute on function public.crear_pedido(uuid, text, date, text, jsonb, text) to authenticated;

-- p_items: [{"id": pedido_item_id, "cantidad_aprobada": n}]
create or replace function public.resolver_pedido(p_pedido uuid, p_aprobar boolean, p_items jsonb default null,
  p_motivo text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v pedidos; it jsonb;
begin
  perform exigir_permiso('pedidos.aprobar');
  select * into v from pedidos where id = p_pedido and empresa_id = auth_empresa_id() for update;
  if not found then raise exception 'Pedido inexistente'; end if;
  if v.estado <> 'pendiente' then raise exception 'El pedido ya fue resuelto'; end if;

  if not p_aprobar then
    if coalesce(trim(p_motivo),'') = '' then raise exception 'Indique el motivo del rechazo'; end if;
    update pedidos set estado = 'rechazado', motivo_rechazo = p_motivo, aprobado_por = auth.uid(), aprobado_en = now()
     where id = p_pedido;
    return;
  end if;

  update pedido_items set cantidad_aprobada = cantidad where pedido_id = p_pedido;
  if p_items is not null then
    for it in select * from jsonb_array_elements(p_items) loop
      update pedido_items set cantidad_aprobada = greatest((it->>'cantidad_aprobada')::numeric, 0)
       where id = (it->>'id')::uuid and pedido_id = p_pedido;
    end loop;
  end if;
  update pedidos set estado = 'aprobado', aprobado_por = auth.uid(), aprobado_en = now() where id = p_pedido;
end $$;
grant execute on function public.resolver_pedido(uuid, boolean, jsonb, text) to authenticated;

-- p_items: [{"id": pedido_item_id, "cantidad": n}]
create or replace function public.entregar_pedido(p_pedido uuid, p_deposito uuid, p_items jsonb,
  p_recibe_nombre text, p_firma_path text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v pedidos; v_entrega uuid; it jsonb; pi pedido_items; v_cant numeric; v_costo numeric; v_pend numeric;
begin
  perform exigir_permiso('pedidos.entregar');
  select * into v from pedidos where id = p_pedido and empresa_id = auth_empresa_id() for update;
  if not found then raise exception 'Pedido inexistente'; end if;
  if v.estado not in ('aprobado','parcial') then raise exception 'El pedido no está aprobado'; end if;
  if coalesce(trim(p_recibe_nombre),'') = '' then raise exception 'Indique quién recibe'; end if;
  if not exists (select 1 from depositos where id = p_deposito and empresa_id = v.empresa_id) then
    raise exception 'Depósito inválido';
  end if;

  insert into entregas (empresa_id, pedido_id, deposito_id, recibe_nombre, firma_path)
  values (v.empresa_id, p_pedido, p_deposito, p_recibe_nombre, p_firma_path)
  returning id into v_entrega;

  for it in select * from jsonb_array_elements(p_items) loop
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

  select coalesce(sum(coalesce(cantidad_aprobada, cantidad) - cantidad_entregada), 0) into v_pend
    from pedido_items where pedido_id = p_pedido;
  update pedidos set estado = case when v_pend <= 0 then 'entregado' else 'parcial' end where id = p_pedido;
  return v_entrega;
end $$;
grant execute on function public.entregar_pedido(uuid, uuid, jsonb, text, text) to authenticated;

-- p_items: [{"id": orden_compra_item_id, "cantidad": n, "costo_unitario": n}]
create or replace function public.recibir_orden_compra(p_orden uuid, p_items jsonb,
  p_factura text default null, p_factura_fecha date default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v ordenes_compra; v_rec uuid; it jsonb; oi orden_compra_items; v_cant numeric; v_costo numeric; v_pend numeric;
begin
  perform exigir_permiso('compras.gestionar');
  select * into v from ordenes_compra where id = p_orden and empresa_id = auth_empresa_id() for update;
  if not found then raise exception 'Orden inexistente'; end if;
  if v.estado not in ('emitida','parcial') then raise exception 'La orden no está emitida'; end if;

  insert into recepciones (empresa_id, orden_id, factura_numero, factura_fecha, items)
  values (v.empresa_id, p_orden, p_factura, p_factura_fecha, p_items) returning id into v_rec;

  for it in select * from jsonb_array_elements(p_items) loop
    v_cant := (it->>'cantidad')::numeric;
    continue when v_cant is null or v_cant <= 0;
    select * into oi from orden_compra_items where id = (it->>'id')::uuid and orden_id = p_orden for update;
    if not found then raise exception 'Ítem inválido'; end if;
    v_costo := coalesce((it->>'costo_unitario')::numeric, oi.costo_unitario);

    insert into stock_movimientos (empresa_id, tipo, material_id, deposito_id, cantidad, costo_unitario,
                                   referencia_tipo, referencia_id)
    values (v.empresa_id, 'ingreso', oi.material_id, v.deposito_id, v_cant, v_costo, 'recepcion', v_rec);

    update orden_compra_items set cantidad_recibida = cantidad_recibida + v_cant where id = oi.id;
    -- el costo unitario del catálogo se actualiza con cada compra recibida
    update materiales set costo_unitario = v_costo where id = oi.material_id;
  end loop;

  select coalesce(sum(cantidad - cantidad_recibida), 0) into v_pend from orden_compra_items where orden_id = p_orden;
  update ordenes_compra set estado = case when v_pend <= 0 then 'recibida' else 'parcial' end where id = p_orden;
  return v_rec;
end $$;
grant execute on function public.recibir_orden_compra(uuid, jsonb, text, date) to authenticated;

-- Contratado vs entregado (mes calendario)
create or replace function public.contratado_vs_entregado(p_sitio uuid, p_mes date default current_date)
returns table (material_id uuid, material text, unidad text, contratado numeric, entregado numeric, porcentaje numeric)
language sql stable security definer set search_path = public as $$
  select m.id, m.nombre, m.unidad, sc.cantidad_mensual,
         coalesce((select sum(sm.cantidad) from stock_movimientos sm
                    where sm.sitio_id = p_sitio and sm.material_id = m.id and sm.tipo = 'consumo'
                      and sm.created_at >= date_trunc('month', p_mes)
                      and sm.created_at <  date_trunc('month', p_mes) + interval '1 month'), 0),
         case when sc.cantidad_mensual > 0 then round(100 * coalesce((select sum(sm.cantidad) from stock_movimientos sm
                    where sm.sitio_id = p_sitio and sm.material_id = m.id and sm.tipo = 'consumo'
                      and sm.created_at >= date_trunc('month', p_mes)
                      and sm.created_at <  date_trunc('month', p_mes) + interval '1 month'), 0) / sc.cantidad_mensual, 1) end
    from sitio_contratado sc join materiales m on m.id = sc.material_id
   where sc.sitio_id = p_sitio and sc.empresa_id = auth_empresa_id()
   order by m.nombre
$$;
grant execute on function public.contratado_vs_entregado(uuid, date) to authenticated;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
select public._policies('materiales',
  array['stock.ver','catalogo.gestionar','pedidos.ver','pedidos.aprobar','compras.gestionar','reportes.ver','pedidos.crear','clientes.gestionar'],
  array['catalogo.gestionar']);
select public._policies('depositos', array['stock.ver','pedidos.entregar','compras.gestionar','stock.mover'], array['catalogo.gestionar']);
select public._policies('stock_existencias', array['stock.ver','pedidos.aprobar','pedidos.entregar','compras.gestionar','panel.ver'], null);
select public._policies('stock_movimientos', array['stock.ver','reportes.ver'], array['stock.mover']);
select public._policies('pedidos', array['pedidos.ver','pedidos.aprobar','pedidos.entregar','panel.ver'], null, 'sitio_id');
select public._policies('pedido_items', array['pedidos.ver','pedidos.aprobar','pedidos.entregar','panel.ver'], null);
select public._policies('entregas', array['pedidos.ver','pedidos.entregar','stock.ver'], null);
select public._policies('entrega_items', array['pedidos.ver','pedidos.entregar','stock.ver'], null);
select public._policies('sitio_contratado', array['clientes.gestionar','stock.ver','pedidos.ver','reportes.ver'], array['clientes.gestionar']);
select public._policies('proveedores', array['compras.gestionar','stock.ver'], array['compras.gestionar']);
select public._policies('ordenes_compra', array['compras.gestionar','stock.ver'], array['compras.gestionar']);
select public._policies('orden_compra_items', array['compras.gestionar','stock.ver'], array['compras.gestionar']);
select public._policies('recepciones', array['compras.gestionar','stock.ver'], null);

-- Campo: catálogo activo y sus propios pedidos
create policy materiales_campo on public.materiales for select to authenticated
  using (empresa_id = auth_empresa_id() and activo and tiene_permiso('pedidos.crear'));
create policy pedidos_propios on public.pedidos for select to authenticated
  using (creado_por = auth.uid());
create policy pedido_items_propios on public.pedido_items for select to authenticated
  using (exists (select 1 from pedidos p where p.id = pedido_id and p.creado_por = auth.uid()));
create policy pedidos_cancelar_propio on public.pedidos for update to authenticated
  using (creado_por = auth.uid() and estado = 'pendiente')
  with check (creado_por = auth.uid() and estado in ('pendiente','cancelado'));
