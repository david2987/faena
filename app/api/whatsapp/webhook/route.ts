import { NextResponse } from 'next/server';
import { estadoWhatsapp } from '@/lib/domain/avisos';
import { createAdminClient } from '@/lib/supabase/admin';
import { firmaWebhookValida } from '@/lib/whatsapp';

/**
 * Webhook de WhatsApp Cloud API: Meta informa si cada mensaje se entregó, se leyó o falló.
 * En la app de Meta → WhatsApp → Configuración: URL de devolución de llamada
 * {NEXT_PUBLIC_APP_URL}/api/whatsapp/webhook, token = WHATSAPP_VERIFY_TOKEN, suscribirse a «messages».
 */

// Verificación inicial que hace Meta al guardar la URL
export async function GET(req: Request) {
  const u = new URL(req.url);
  const token = process.env.WHATSAPP_VERIFY_TOKEN;
  if (token && u.searchParams.get('hub.mode') === 'subscribe' && u.searchParams.get('hub.verify_token') === token) {
    return new Response(u.searchParams.get('hub.challenge') ?? '', { status: 200 });
  }
  return new Response('Forbidden', { status: 403 });
}

interface Estado { id: string; status: string; errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[] }

export async function POST(req: Request) {
  const cuerpo = await req.text();
  if (!(await firmaWebhookValida(cuerpo, req.headers.get('x-hub-signature-256')))) {
    return new Response('Firma inválida', { status: 401 });
  }
  let data: { entry?: { changes?: { value?: { statuses?: Estado[] } }[] }[] };
  try { data = JSON.parse(cuerpo); } catch { return new Response('JSON inválido', { status: 400 }); }

  const estados = (data.entry ?? []).flatMap((e) => (e.changes ?? []).flatMap((c) => c.value?.statuses ?? []));
  if (estados.length) {
    const admin = createAdminClient();
    const orden = { enviado: 1, entregado: 2, leido: 3, error: 4 } as const;
    for (const s of estados) {
      const estado = estadoWhatsapp(s.status);
      if (!estado || !s.id) continue;
      const err = s.errors?.[0];
      // No retroceder: un «entregado» tardío no pisa un «leído»
      const { data: actual } = await admin.from('avisos_envios').select('id, estado').eq('externo_id', s.id).eq('canal', 'whatsapp').maybeSingle();
      if (!actual) continue;
      const previo = orden[actual.estado as keyof typeof orden] ?? 0;
      if (estado !== 'error' && previo >= orden[estado]) continue;
      await admin.from('avisos_envios').update({
        estado,
        error: err ? `${err.code ?? ''} ${err.title ?? err.message ?? ''}${err.error_data?.details ? ` (${err.error_data.details})` : ''}`.trim() : null,
        actualizado_en: new Date().toISOString(),
      }).eq('id', actual.id);
    }
  }
  return NextResponse.json({ ok: true });
}
