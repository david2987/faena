/**
 * Base de pruebas en memoria: PostgreSQL (PGlite) con los esquemas `auth` y `storage`
 * de Supabase simulados, todas las migraciones aplicadas y helpers para actuar como
 * un usuario autenticado (RLS real, rol `authenticated`).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const RAIZ = join(__dirname, '..', '..');

const SUPABASE_SIMULADO = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  encrypted_password text,
  raw_user_meta_data jsonb,
  created_at timestamptz default now()
);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.role() returns text language sql stable as
  $$ select current_user::text $$;
create function auth.jwt() returns jsonb language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create type auth.factor_status as enum ('unverified', 'verified');
create table auth.mfa_factors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  factor_type text not null default 'totp',
  status auth.factor_status not null default 'unverified'
);
grant usage on schema auth to anon, authenticated, service_role;
grant select on auth.users to service_role;

create schema storage;
create table storage.buckets (id text primary key, name text, public boolean default false,
  file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id),
  name text, owner uuid default auth.uid(), metadata jsonb, created_at timestamptz default now());
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as
  $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
grant usage on schema storage to anon, authenticated, service_role;
grant all on storage.objects, storage.buckets to authenticated, service_role;

grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`;

export type Db = PGlite;

/** Crea la base con todas las migraciones (y opcionalmente el seed de demo). */
export async function crearBase(): Promise<Db> {
  const db = await PGlite.create({ extensions: { pgcrypto } });
  await db.exec(SUPABASE_SIMULADO);
  const dir = join(RAIZ, 'supabase', 'migrations');
  for (const f of readdirSync(dir).filter((x) => /^\d+_.*\.sql$/.test(x)).sort()) {
    try {
      await db.exec(readFileSync(join(dir, f), 'utf8'));
    } catch (e) {
      throw new Error(`Migración ${f}: ${(e as Error).message}`);
    }
  }
  return db;
}

/** Datos de demostración en la empresa indicada (por nombre exacto). */
export async function cargarSeed(db: Db, empresa: string) {
  const sql = readFileSync(join(RAIZ, 'supabase', 'seed.sql'), 'utf8');
  const marca = 'v_empresa_nombre text := null;';
  if (!sql.includes(marca)) throw new Error('seed.sql cambió: no se encontró v_empresa_nombre');
  await db.exec(sql.replace(marca, `v_empresa_nombre text := '${empresa.replace(/'/g, "''")}';`));
}

/** Usuario de Auth (como superusuario). */
export async function crearUsuario(db: Db, email: string): Promise<string> {
  const r = await db.query<{ id: string }>('insert into auth.users (email) values ($1) returning id', [email]);
  return r.rows[0].id;
}

/** Empresa nueva con su usuario de Dirección, igual que el bootstrap. */
export async function crearEmpresa(db: Db, nombre: string, email: string, codigo?: string) {
  const uid = await crearUsuario(db, email);
  const r = await db.query<{ id: string }>('select public.crear_empresa($1, $2, $3, $4, $5) as id', [nombre, uid, nombre, email, codigo ?? null]);
  return { empresa: r.rows[0].id, usuario: uid };
}

/**
 * Ejecuta `fn` como el usuario indicado (rol authenticated, auth.uid() = uid).
 * Siempre vuelve al superusuario, aunque `fn` falle.
 */
export async function como<T>(db: Db, uid: string, fn: () => Promise<T>, aal: 'aal1' | 'aal2' = 'aal1'): Promise<T> {
  const claims = JSON.stringify({ sub: uid, aal });
  await db.exec(`select set_config('request.jwt.claim.sub', '${uid}', false);
    select set_config('request.jwt.claims', '${claims}', false); set role authenticated;`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claims', '', false);`);
  }
}

/** Tablas de public con columna empresa_id (más `empresas`). */
export async function tablasConEmpresa(db: Db): Promise<string[]> {
  const r = await db.query<{ t: string }>(`
    select c.table_name as t from information_schema.columns c
      join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
     where c.table_schema = 'public' and c.column_name = 'empresa_id' and t.table_type = 'BASE TABLE'
     order by 1`);
  return r.rows.map((x) => x.t);
}
