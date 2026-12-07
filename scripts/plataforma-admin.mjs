#!/usr/bin/env node
/**
 * Da acceso al backoffice /admin (administración de la plataforma Jornix).
 *   npm run plataforma:admin -- --email soporte@jornix.app --password "********" [--nombre "Soporte"]
 * Si el email ya tiene usuario, lo reutiliza (no cambia su contraseña salvo que se indique --password).
 * Lee NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY de .env.local. Requiere la migración 0016.
 */
import { existsSync, readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const e = { ...process.env };
if (existsSync('.env.local')) {
  for (const linea of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(linea);
    if (m && !e[m[1]]) e[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
const a = process.argv.slice(2);
const o = {};
for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) o[a[i].slice(2)] = a[i + 1], i++;
const email = (o.email ?? '').trim().toLowerCase();
if (!email) {
  console.error('Uso: npm run plataforma:admin -- --email soporte@jornix.app --password "clave" [--nombre "Soporte"]');
  process.exit(1);
}
if (o.password && o.password.length < 8) { console.error('La contraseña debe tener al menos 8 caracteres'); process.exit(1); }
if (!e.NEXT_PUBLIC_SUPABASE_URL || !e.SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en .env.local');
  process.exit(1);
}
const admin = createClient(e.NEXT_PUBLIC_SUPABASE_URL, e.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const { data: existente } = await admin.rpc('usuario_auth_por_email', { p_email: email });
let userId = existente?.[0]?.id;
if (userId) {
  if (existente[0].perfil_empresa_id) console.warn('Aviso: ese email también es usuario de una empresa; al ingresar va a ir al panel de esa empresa. Entrá a /admin directamente.');
  if (o.password) {
    const { error } = await admin.auth.admin.updateUserById(userId, { password: o.password });
    if (error) { console.error('No se pudo cambiar la contraseña:', error.message); process.exit(1); }
  }
} else {
  if (!o.password) { console.error('El usuario no existe: indicá --password para crearlo'); process.exit(1); }
  const { data, error } = await admin.auth.admin.createUser({ email, password: o.password, email_confirm: true, user_metadata: { nombre: o.nombre ?? 'Administración' } });
  if (error) { console.error('No se pudo crear el usuario:', error.message); process.exit(1); }
  userId = data.user.id;
}
const { error } = await admin.from('plataforma_admins').upsert({ user_id: userId, nombre: o.nombre ?? email });
if (error) { console.error('No se pudo dar el acceso (¿falta aplicar la migración 0016?):', error.message); process.exit(1); }
console.log(`✓ ${email} ya puede entrar al backoffice en /admin`);
