import 'server-only';
import { contenidoPush, parametrosPlantilla, type Aviso } from './domain/avisos';
import { createAdminClient } from './supabase/admin';
import { enviarPush, type ClavesVapid } from './webpush';
import { configWhatsapp, enviarPlantilla } from './whatsapp';

/**
 * Despacho de avisos (service role). Lo llama la base con pg_net cuando se crea un aviso
 * (/api/avisos/despachar) y el cron de reintentos. Toma la cola con
 * `tomar_avisos_pendientes` (cada envío una sola vez aunque haya llamadas simultáneas).
 */

export function clavesVapid(): ClavesVapid | null {
  const publica = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privada = process.env.VAPID_PRIVATE_KEY;
  if (!publica || !privada) return null;
  return { publica, privada, sujeto: process.env.VAPID_SUBJECT || 'mailto:soporte@jornix.app' };
}

const MAX_INTENTOS = 3;

interface Envio { id: string; empresa_id: string; notificacion_id: string; perfil_id: string; canal: 'push' | 'whatsapp'; intentos: number }

export async function despacharPendientes(limite = 50) {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc('tomar_avisos_pendientes', { p_limite: limite });
  if (error) throw new Error(error.message);
  const envios = (data ?? []) as Envio[];
  if (!envios.length) return { procesados: 0, enviados: 0, errores: 0 };

  const ids = <T,>(xs: T[]) => [...new Set(xs)];
  const [notifs, empresas, subs, prefs] = await Promise.all([
    admin.from('notificaciones').select('id, tipo, titulo, cuerpo, enlace').in('id', ids(envios.map((e) => e.notificacion_id))),
    admin.from('empresas').select('id, nombre').in('id', ids(envios.map((e) => e.empresa_id))),
    admin.from('suscripciones_push').select('id, perfil_id, endpoint, p256dh, auth').in('perfil_id', ids(envios.filter((e) => e.canal === 'push').map((e) => e.perfil_id))),
    admin.from('preferencias_aviso').select('perfil_id, whatsapp, whatsapp_numero').in('perfil_id', ids(envios.filter((e) => e.canal === 'whatsapp').map((e) => e.perfil_id))),
  ]);
  const notif = new Map((notifs.data ?? []).map((x) => [x.id, x as Aviso]));
  const empresa = new Map((empresas.data ?? []).map((x) => [x.id, x.nombre as string]));
  const vapid = clavesVapid();
  const wa = configWhatsapp();
  const urlApp = process.env.NEXT_PUBLIC_APP_URL ?? null;

  let enviados = 0, errores = 0;
  await Promise.all(envios.map(async (e) => {
    const aviso = notif.get(e.notificacion_id);
    const nombre = empresa.get(e.empresa_id) ?? 'Jornix';
    let res: { estado: 'enviado' | 'error' | 'descartado' | 'pendiente'; error?: string; externo_id?: string | null };

    if (!aviso) res = { estado: 'descartado', error: 'El aviso ya no existe' };
    else if (e.canal === 'push') {
      const suyas = (subs.data ?? []).filter((s) => s.perfil_id === e.perfil_id);
      if (!vapid) res = { estado: 'error', error: 'Faltan las claves VAPID en el servidor' };
      else if (!suyas.length) res = { estado: 'descartado', error: 'Sin dispositivos suscriptos' };
      else {
        const r = await Promise.all(suyas.map(async (s) => {
          const x = await enviarPush(s, contenidoPush(aviso, nombre), vapid);
          if (!x.ok && x.vencida) await admin.from('suscripciones_push').delete().eq('id', s.id);
          else if (x.ok) await admin.from('suscripciones_push').update({ ultimo_envio: new Date().toISOString() }).eq('id', s.id);
          return x;
        }));
        const fallas = r.filter((x) => !x.ok);
        res = fallas.length < r.length ? { estado: 'enviado' }
          : fallas.every((x) => !x.ok && x.vencida) ? { estado: 'descartado', error: 'Las suscripciones vencieron' }
          : { estado: 'error', error: fallas.map((x) => (!x.ok ? x.error : '')).join(' | ').slice(0, 500) };
      }
    } else {
      const p = (prefs.data ?? []).find((x) => x.perfil_id === e.perfil_id);
      if (!wa) res = { estado: 'error', error: 'WhatsApp no está configurado en el servidor' };
      else if (!p?.whatsapp || !p.whatsapp_numero) res = { estado: 'descartado', error: 'El usuario desactivó WhatsApp' };
      else {
        const r = await enviarPlantilla(wa, p.whatsapp_numero, parametrosPlantilla(aviso, nombre, urlApp));
        res = r.ok ? { estado: 'enviado', externo_id: r.id } : { estado: 'error', error: r.error };
      }
    }

    // Errores transitorios: se reintenta en el próximo ciclo (hasta 3 veces)
    if (res.estado === 'error' && e.intentos < MAX_INTENTOS && !/configurad|VAPID/.test(res.error ?? '')) res = { ...res, estado: 'pendiente' };
    if (res.estado === 'enviado') enviados++; else if (res.estado === 'error') errores++;
    await admin.from('avisos_envios').update({
      estado: res.estado, error: res.error ?? null, externo_id: res.externo_id ?? null, actualizado_en: new Date().toISOString(),
    }).eq('id', e.id);
  }));
  return { procesados: envios.length, enviados, errores };
}
