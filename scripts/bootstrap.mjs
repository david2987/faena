#!/usr/bin/env node
/**
 * Crea la primera empresa y su usuario de Dirección.
 *   npm run bootstrap -- --empresa "Limpiezas del Sur" --email admin@ejemplo.com --password "********" [--nombre "Ana Pérez"] [--codigo LIMSUR]
 * Para las empresas siguientes conviene usar el backoffice /admin (ver npm run plataforma:admin).
 * Lee NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY de .env.local.
 */
import { readFileSync, existsSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

function env() {
  const out = { ...process.env };
  if (existsSync('.env.local')) {
    for (const linea of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(linea);
      if (m && !out[m[1]]) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
  return out;
}

function args() {
  const a = process.argv.slice(2);
  const o = {};
  for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) o[a[i].slice(2)] = a[i + 1], i++;
  return o;
}

const e = env();
const { empresa, email, password, nombre, codigo } = args();
if (!empresa || !email || !password) {
  console.error('Uso: npm run bootstrap -- --empresa "Nombre" --email admin@ejemplo.com --password "clave" [--nombre "Nombre y apellido"]');
  process.exit(1);
}
if (!e.NEXT_PUBLIC_SUPABASE_URL || !e.SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en .env.local');
  process.exit(1);
}
const admin = createClient(e.NEXT_PUBLIC_SUPABASE_URL, e.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const { data: u, error: eu } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { nombre: nombre ?? email } });
if (eu) { console.error('No se pudo crear el usuario:', eu.message); process.exit(1); }
const { data: id, error: ee } = await admin.rpc('crear_empresa', { p_nombre: empresa, p_user_id: u.user.id, p_nombre_usuario: nombre ?? email, p_email: email, p_codigo: codigo ?? null });
if (ee) {
  await admin.auth.admin.deleteUser(u.user.id);
  console.error('No se pudo crear la empresa:', ee.message);
  process.exit(1);
}
const { data: emp } = await admin.from('empresas').select('codigo').eq('id', id).single();
console.log(`✓ Empresa "${empresa}" creada (${id}, código ${emp?.codigo}). Ingresá en /login con ${email}.`);
