-- =====================================================================
-- Jornix · 0022 · Autenticación de doble factor (TOTP, Supabase MFA)
-- ---------------------------------------------------------------------
-- Los usuarios del panel y de /admin pueden activar un segundo factor con una
-- app de códigos (Google Authenticator, Authy, 1Password…). La Dirección puede
-- exigirlo a todo el personal de oficina (config.exigir_2fa; lo controla la app).
--
-- Quien tiene un factor verificado y todavía no ingresó el código en esta sesión
-- (nivel aal1) NO accede a ningún dato: los helpers de seguridad devuelven null/false
-- hasta que la sesión llega a aal2. Así no alcanza con robar la contraseña, aunque
-- se use la API de Supabase directamente.
-- =====================================================================

create or replace function public.mfa_ok() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f
                      where f.user_id = auth.uid() and f.status::text = 'verified')
$$;
revoke all on function public.mfa_ok() from public, anon;
grant execute on function public.mfa_ok() to authenticated, service_role;

create or replace function public.auth_empresa_id() returns uuid
language sql stable security definer set search_path = public as $$
  select p.empresa_id from perfiles p join empresas e on e.id = p.empresa_id
   where p.id = auth.uid() and p.activo and e.activa and mfa_ok()
$$;

create or replace function public.auth_empleado_id() returns uuid
language sql stable security definer set search_path = public as $$
  select p.empleado_id from perfiles p join empresas e on e.id = p.empresa_id
   where p.id = auth.uid() and p.activo and e.activa and mfa_ok()
$$;

create or replace function public.auth_cliente_id() returns uuid
language sql stable security definer set search_path = public as $$
  select p.cliente_id from perfiles p join empresas e on e.id = p.empresa_id
   where p.id = auth.uid() and p.activo and e.activa and mfa_ok()
$$;

create or replace function public.auth_alcance() returns text
language sql stable security definer set search_path = public as $$
  select r.alcance from perfiles p join roles r on r.id = p.rol_id join empresas e on e.id = p.empresa_id
   where p.id = auth.uid() and p.activo and e.activa and mfa_ok()
$$;

create or replace function public.tiene_permiso(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select mfa_ok() and exists (
    select 1 from perfiles pf
      join rol_permisos rp on rp.rol_id = pf.rol_id
      join empresas e on e.id = pf.empresa_id
     where pf.id = auth.uid() and pf.activo and e.activa and rp.permiso = p
  )
$$;

create or replace function public.tiene_algun_permiso(ps text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select mfa_ok() and exists (
    select 1 from perfiles pf
      join rol_permisos rp on rp.rol_id = pf.rol_id
      join empresas e on e.id = pf.empresa_id
     where pf.id = auth.uid() and pf.activo and e.activa and rp.permiso = any(ps)
  )
$$;

create or replace function public.es_plataforma_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select mfa_ok() and exists (select 1 from plataforma_admins where user_id = auth.uid())
$$;

-- Usuarios de la empresa que tienen el doble factor activo (Usuarios del panel).
create or replace function public.usuarios_con_2fa()
returns table (perfil_id uuid) language sql stable security definer set search_path = public as $$
  select p.id from perfiles p
   where p.empresa_id = auth_empresa_id() and tiene_permiso('usuarios.gestionar')
     and exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status::text = 'verified')
$$;
revoke all on function public.usuarios_con_2fa() from public, anon;
grant execute on function public.usuarios_con_2fa() to authenticated;
