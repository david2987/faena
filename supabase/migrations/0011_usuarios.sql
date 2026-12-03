-- =====================================================================
-- 0011 · Alta de usuarios robusta
-- Busca un usuario de Auth por email para que el panel pueda:
--   * recuperar usuarios "huérfanos" (creados en Auth cuando falló el alta del
--     perfil), que antes bloqueaban para siempre ese email o celular;
--   * avisar con un mensaje claro si el email/celular ya está en uso.
-- Sólo la usa el service role (lib/usuarios.ts); nunca un usuario logueado.
-- =====================================================================

create or replace function public.usuario_auth_por_email(p_email text)
returns table (id uuid, perfil_empresa_id uuid, perfil_empleado_id uuid, perfil_nombre text)
language sql stable security definer set search_path = public, auth as $$
  select u.id, p.empresa_id, p.empleado_id, p.nombre
    from auth.users u
    left join public.perfiles p on p.id = u.id
   where lower(u.email) = lower(trim(p_email))
   limit 1
$$;
revoke all on function public.usuario_auth_por_email(text) from public, anon, authenticated;
grant execute on function public.usuario_auth_por_email(text) to service_role;
