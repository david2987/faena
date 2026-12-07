#!/usr/bin/env node
/**
 * Genera supabase/instalar_todo.sql: migraciones 0001…NNNN + alta de la empresa y del
 * usuario de Dirección + datos de demostración (opcional), en UNA sola transacción para
 * pegar en Supabase → SQL Editor.
 *
 *   node scripts/armar-sql-unico.mjs
 *
 * Volver a generarlo cada vez que se agrega una migración o se cambia seed.sql.
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const raiz = join(import.meta.dirname, '..');
const dirMig = join(raiz, 'supabase/migrations');
const migraciones = readdirSync(dirMig).filter((f) => /^\d+_.*\.sql$/.test(f)).sort();

// Seed sin su propio begin/commit (va dentro de la transacción general) y condicionado a jornix.cargar_demo
// Los .sql pueden venir con CRLF (checkout en Windows): se normalizan para que las regex coincidan
const leerSql = (ruta) => readFileSync(ruta, 'utf8').replace(/\r\n/g, '\n');

const seed = leerSql(join(raiz, 'supabase/seed.sql'))
  .replace(/^begin;\s*$/m, '')
  .replace(/^commit;\s*$/m, '')
  .replace(
    /^begin\n  select id, zona_horaria into v_emp/m,
    "begin\n  if current_setting('jornix.cargar_demo', true) is distinct from 'si' then\n    raise notice 'Datos de demostración omitidos (jornix.cargar_demo <> si).';\n    return;\n  end if;\n  select id, zona_horaria into v_emp",
  );
if (!seed.includes("jornix.cargar_demo")) throw new Error('No se pudo insertar la condición en seed.sql');

const bootstrap = `
-- =====================================================================
-- Alta de la empresa y del usuario de Dirección (equivale a npm run bootstrap)
-- Sólo si todavía no hay ninguna empresa.
-- =====================================================================
do $$
declare
  v_empresa text := current_setting('jornix.empresa');
  v_nombre  text := current_setting('jornix.admin_nombre');
  v_email   text := lower(trim(current_setting('jornix.admin_email')));
  v_pass    text := current_setting('jornix.admin_password');
  v_uid     uuid;
begin
  if exists (select 1 from public.empresas) then
    raise notice 'Ya existe una empresa: no se crea otra ni otro usuario.';
    return;
  end if;
  if v_pass = 'CAMBIAR-ESTA-CLAVE' or length(v_pass) < 8 then
    raise exception 'Configurá jornix.admin_password (8 caracteres o más) al principio del archivo. No se aplicó nada.';
  end if;
  if v_email !~ '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$' or v_email = 'admin@miempresa.com' then
    raise exception 'Configurá jornix.admin_email con tu email real al principio del archivo. No se aplicó nada.';
  end if;

  select id into v_uid from auth.users where email = v_email;
  if v_uid is null then
    v_uid := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                            raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                            confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated', v_email,
            extensions.crypt(v_pass, extensions.gen_salt('bf')), now(),
            '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('nombre', v_nombre),
            now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), v_uid, v_uid::text,
            jsonb_build_object('sub', v_uid::text, 'email', v_email, 'email_verified', true),
            'email', now(), now(), now());
  end if;

  perform public.crear_empresa(v_empresa, v_uid, v_nombre, v_email);
  raise notice 'Empresa "%" creada. Ingresá en /login con %.', v_empresa, v_email;
end $$;
`;

const partes = [
  `-- =====================================================================
-- Jornix · Instalación completa en un solo script
-- ---------------------------------------------------------------------
-- GENERADO por scripts/armar-sql-unico.mjs — no editar a mano salvo la
-- configuración de abajo. Contiene: ${migraciones.join(', ')},
-- el alta de la empresa con su usuario de Dirección y los datos de demo.
--
-- Uso: Supabase → SQL Editor → pegar TODO el archivo → Run.
--   1. Antes: Database → Extensions → habilitar pg_cron (opcional, para la
--      detección automática de faltas cada 5 minutos).
--   2. Completar la configuración de abajo (empresa, nombre, email, clave).
--   3. Correrlo UNA vez sobre una base vacía. Es una sola transacción: si algo
--      falla no queda nada aplicado y se puede volver a correr.
--
-- ⚠ Después de completar la clave, NO subas este archivo al repositorio.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- CONFIGURACIÓN
-- ---------------------------------------------------------------------
set local jornix.empresa        = 'Mi Empresa';
set local jornix.admin_nombre   = 'Administrador';
set local jornix.admin_email    = 'admin@miempresa.com';
set local jornix.admin_password = 'CAMBIAR-ESTA-CLAVE';
set local jornix.cargar_demo    = 'si';   -- 'si' carga datos de demostración; 'no' deja la empresa vacía
`,
  ...migraciones.map((f) => `\n-- #####################################################################\n-- ${f}\n-- #####################################################################\n${leerSql(join(dirMig, f))}`),
  bootstrap,
  `\n-- #####################################################################\n-- seed.sql (datos de demostración)\n-- #####################################################################\n${seed}`,
  '\ncommit;\n',
  "\n-- Que la API de Supabase vea enseguida las tablas y columnas nuevas\nnotify pgrst, 'reload schema';\n",
];

const salida = join(raiz, 'supabase/instalar_todo.sql');
writeFileSync(salida, partes.join('\n'));
console.log(`✓ ${salida} (${migraciones.length} migraciones + alta + demo)`);
