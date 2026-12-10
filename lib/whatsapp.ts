import 'server-only';

/**
 * WhatsApp Cloud API (Meta). Los avisos salen con una plantilla aprobada
 * (los mensajes que inicia la empresa fuera de una conversación abierta deben serlo).
 *
 * Variables (sólo servidor):
 *   WHATSAPP_TOKEN          token permanente de un usuario del sistema (Business Manager)
 *   WHATSAPP_PHONE_ID       id del número que envía (WhatsApp → Configuración de la API)
 *   WHATSAPP_WABA_ID        opcional: id de la cuenta de WhatsApp Business (para verificar la plantilla)
 *   WHATSAPP_PLANTILLA      nombre de la plantilla (por defecto aviso_jornix)
 *   WHATSAPP_IDIOMA         idioma de la plantilla (por defecto es_AR)
 *   WHATSAPP_API_VERSION    versión de la Graph API (por defecto v24.0)
 *   WHATSAPP_APP_SECRET     secreto de la app de Meta (firma del webhook de estados)
 *   WHATSAPP_VERIFY_TOKEN   texto a elección para validar el webhook
 */

export interface ConfigWhatsapp {
  token: string;
  phoneId: string;
  wabaId: string | null;
  plantilla: string;
  idioma: string;
  version: string;
}

export function configWhatsapp(): ConfigWhatsapp | null {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_ID;
  if (!token || !phoneId) return null;
  return {
    token,
    phoneId,
    wabaId: process.env.WHATSAPP_WABA_ID || null,
    plantilla: process.env.WHATSAPP_PLANTILLA || 'aviso_jornix',
    idioma: process.env.WHATSAPP_IDIOMA || 'es_AR',
    version: process.env.WHATSAPP_API_VERSION || 'v24.0',
  };
}

const graph = (c: ConfigWhatsapp, ruta: string) => `https://graph.facebook.com/${c.version}/${ruta}`;

type RespuestaGraph = { error?: { message?: string; code?: number; error_data?: { details?: string } } } & Record<string, unknown>;

async function llamar(c: ConfigWhatsapp, ruta: string, init?: RequestInit): Promise<{ ok: true; data: RespuestaGraph } | { ok: false; error: string; codigo?: number }> {
  const r = await fetch(graph(c, ruta), {
    ...init,
    headers: { Authorization: `Bearer ${c.token}`, 'Content-Type': 'application/json', ...init?.headers },
  }).catch((e: Error) => e);
  if (r instanceof Error) return { ok: false, error: `Sin conexión con Meta: ${r.message}` };
  const data = (await r.json().catch(() => ({}))) as RespuestaGraph;
  if (!r.ok || data.error) {
    const e = data.error;
    const detalle = e?.error_data?.details ? ` (${e.error_data.details})` : '';
    return { ok: false, error: `${e?.message ?? `HTTP ${r.status}`}${detalle}`, codigo: e?.code };
  }
  return { ok: true, data };
}

/** Envía la plantilla de aviso. Devuelve el id del mensaje (wamid) para seguir la entrega. */
export async function enviarPlantilla(c: ConfigWhatsapp, numero: string, parametros: string[], plantilla = c.plantilla) {
  const r = await llamar(c, `${c.phoneId}/messages`, {
    method: 'POST',
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: numero,
      type: 'template',
      template: {
        name: plantilla,
        language: { code: plantilla === 'hello_world' ? 'en_US' : c.idioma },
        ...(parametros.length ? { components: [{ type: 'body', parameters: parametros.map((text) => ({ type: 'text', text })) }] } : {}),
      },
    }),
  });
  if (!r.ok) return r;
  const id = (r.data.messages as { id: string }[] | undefined)?.[0]?.id ?? null;
  return { ok: true as const, id };
}

export interface ChequeoWhatsapp {
  configurado: boolean;
  faltan: string[];
  numero?: { ok: boolean; detalle: string };
  plantilla?: { ok: boolean; detalle: string };
  webhook: { ok: boolean; detalle: string };
}

/** Revisa la configuración contra Meta: token, número y plantilla aprobada. */
export async function chequearWhatsapp(): Promise<ChequeoWhatsapp> {
  const faltan = ['WHATSAPP_TOKEN', 'WHATSAPP_PHONE_ID'].filter((k) => !process.env[k]);
  const webhook = process.env.WHATSAPP_APP_SECRET && process.env.WHATSAPP_VERIFY_TOKEN
    ? { ok: true, detalle: 'Configurado: los estados de entrega se registran' }
    : { ok: false, detalle: 'Faltan WHATSAPP_APP_SECRET y/o WHATSAPP_VERIFY_TOKEN: no se sabrá si el mensaje se entregó' };
  const c = configWhatsapp();
  if (!c) return { configurado: false, faltan, webhook };

  const out: ChequeoWhatsapp = { configurado: true, faltan, webhook };
  const num = await llamar(c, `${c.phoneId}?fields=display_phone_number,verified_name,quality_rating,name_status`);
  out.numero = num.ok
    ? { ok: true, detalle: `${num.data.display_phone_number} · ${num.data.verified_name} · calidad ${num.data.quality_rating ?? 's/d'}` }
    : { ok: false, detalle: num.error };

  if (c.wabaId) {
    const pl = await llamar(c, `${c.wabaId}/message_templates?name=${encodeURIComponent(c.plantilla)}&fields=name,status,language`);
    if (!pl.ok) out.plantilla = { ok: false, detalle: pl.error };
    else {
      const lista = (pl.data.data as { name: string; status: string; language: string }[] | undefined) ?? [];
      const t = lista.find((x) => x.name === c.plantilla && x.language === c.idioma);
      out.plantilla = !t
        ? { ok: false, detalle: `No existe la plantilla «${c.plantilla}» en ${c.idioma}` }
        : { ok: t.status === 'APPROVED', detalle: `«${t.name}» (${t.language}): ${t.status}` };
    }
  } else {
    out.plantilla = { ok: false, detalle: 'Cargá WHATSAPP_WABA_ID para verificar que la plantilla esté aprobada' };
  }
  return out;
}

/** Firma X-Hub-Signature-256 del webhook (HMAC-SHA256 del cuerpo con el secreto de la app). */
export async function firmaWebhookValida(cuerpo: string, encabezado: string | null): Promise<boolean> {
  const secreto = process.env.WHATSAPP_APP_SECRET;
  if (!secreto || !encabezado?.startsWith('sha256=')) return false;
  const clave = await crypto.subtle.importKey('raw', new TextEncoder().encode(secreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const hex = encabezado.slice(7);
  if (!/^[0-9a-f]{64}$/i.test(hex)) return false;
  const firma = new Uint8Array(hex.match(/../g)!.map((h) => parseInt(h, 16)));
  return crypto.subtle.verify('HMAC', clave, firma, new TextEncoder().encode(cuerpo));
}
