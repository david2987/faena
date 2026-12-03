-- =====================================================================
-- 0013 · Código corto por sitio para identificar cada QR impreso
-- Formato automático: 3 letras de la zona (sin la palabra "Zona") + número correlativo de la empresa
--   (ej.: CEN-001, SUR-004; sin zona: SIT-002). Se puede editar a mano.
-- =====================================================================

alter table public.sitios add column if not exists codigo text;

create or replace function public.set_codigo_sitio() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_pref text;
begin
  if new.codigo is null or trim(new.codigo) = '' then
    select upper(left(regexp_replace(translate(regexp_replace(z.nombre, '^\s*zona\s+', '', 'i'), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun'), '[^A-Za-z]', '', 'g'), 3))
      into v_pref from zonas z where z.id = new.zona_id;
    new.codigo := coalesce(nullif(v_pref, ''), 'SIT') || '-' || lpad(siguiente_numero(new.empresa_id, 'sitio')::text, 3, '0');
  else
    new.codigo := upper(regexp_replace(trim(new.codigo), '\s+', '-', 'g'));
  end if;
  return new;
end $$;

drop trigger if exists trg_sitios_codigo on public.sitios;
create trigger trg_sitios_codigo before insert or update of codigo on public.sitios
  for each row execute function public.set_codigo_sitio();

-- Sitios existentes: en orden de alta
do $$
declare r record;
begin
  for r in select id from public.sitios where codigo is null order by empresa_id, created_at, nombre loop
    update public.sitios set codigo = null where id = r.id;
  end loop;
end $$;

alter table public.sitios alter column codigo set not null;
create unique index if not exists sitios_empresa_codigo on public.sitios (empresa_id, codigo);

-- El formulario público del QR muestra también el código
drop function if exists public.sitio_por_qr(text);
create function public.sitio_por_qr(p_token text)
returns table (sitio text, empresa text, codigo text)
language sql stable security definer set search_path = public as $$
  select s.nombre, e.nombre, s.codigo from sitios s join empresas e on e.id = s.empresa_id
   where s.qr_token = p_token and s.activo and e.activa
$$;
grant execute on function public.sitio_por_qr(text) to anon, authenticated;
