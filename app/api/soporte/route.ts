import Anthropic from '@anthropic-ai/sdk';
import { getPerfil } from '@/lib/auth';
import { esRutaInterna } from '@/lib/formato';
import { mensajesParaClaude, sistemaSoporte } from '@/lib/soporte/prompt';
import { createClient } from '@/lib/supabase/server';

/**
 * Asistente de soporte con IA (Claude). Responde cómo usar Jornix con la documentación de
 * producto y el rol del usuario. No tiene herramientas: no ve ni cambia datos.
 * Devuelve el texto en streaming (text/plain). Requiere ANTHROPIC_API_KEY en el servidor.
 */

const MODELO = process.env.SOPORTE_MODELO || 'claude-opus-5-5';

const texto = (mensaje: string, status: number) =>
  new Response(mensaje, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

export async function POST(req: Request) {
  const perfil = await getPerfil();
  if (!perfil) return texto('Tu sesión venció. Volvé a ingresar.', 401);
  if (!process.env.ANTHROPIC_API_KEY) return texto('El asistente no está configurado todavía. Pedile a soporte de Jornix que lo active.', 503);

  let cuerpo: { mensajes?: unknown; ruta?: unknown };
  try { cuerpo = await req.json(); } catch { return texto('Pedido inválido', 400); }
  let mensajes: Anthropic.MessageParam[];
  try { mensajes = mensajesParaClaude(cuerpo.mensajes); } catch { return texto('La consulta no es válida o es demasiado larga.', 400); }
  const ruta = typeof cuerpo.ruta === 'string' && esRutaInterna(cuerpo.ruta) ? cuerpo.ruta.slice(0, 300) : null;

  const supabase = await createClient();
  const { data: cupo } = await supabase.rpc('soporte_cupo_disponible');
  if (!cupo) return texto('Llegaste al límite de consultas por ahora. Probá de nuevo en un rato.', 429);

  const pregunta = String(mensajes.at(-1)!.content);
  const client = new Anthropic();
  const stream = client.beta.messages.stream({
    model: MODELO,
    max_tokens: 16000,
    output_config: { effort: 'low' }, // chat de ayuda: respuestas rápidas y cortas
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default', // si el modelo declina por un falso positivo, responde otro modelo
    system: sistemaSoporte({
      nombre: perfil.nombre,
      rol: perfil.rol.nombre,
      superficie: perfil.rol.superficie,
      empresa: perfil.empresa.nombre,
      permisos: [...perfil.permisos],
      ruta,
    }),
    messages: mensajes,
  });

  const enc = new TextEncoder();
  let respuesta = '';
  const salida = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      let error: string | null = null;
      try {
        for await (const ev of stream) {
          if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') {
            respuesta += ev.delta.text;
            ctrl.enqueue(enc.encode(ev.delta.text));
          }
        }
        const final = await stream.finalMessage();
        if (final.stop_reason === 'refusal') {
          const aviso = 'No puedo ayudarte con esa consulta. Si es sobre el uso de Jornix, probá reformularla.';
          respuesta += aviso;
          ctrl.enqueue(enc.encode(respuesta === aviso ? aviso : `\n\n${aviso}`));
        } else if (final.stop_reason === 'max_tokens') {
          ctrl.enqueue(enc.encode('\n\n(La respuesta quedó cortada.)'));
        }
        await registrar(final.usage);
      } catch (e) {
        error = e instanceof Anthropic.RateLimitError ? 'El asistente está muy pedido en este momento. Probá en un minuto.'
          : e instanceof Anthropic.AuthenticationError ? 'El asistente no está bien configurado (clave de API). Avisale a soporte de Jornix.'
          : e instanceof Anthropic.APIError ? 'El asistente no pudo responder. Probá de nuevo.'
          : 'Se cortó la conexión con el asistente. Probá de nuevo.';
        console.error('Asistente de soporte:', e);
        ctrl.enqueue(enc.encode(`${respuesta ? '\n\n' : ''}${error}`));
        await registrar(null, error);
      } finally {
        ctrl.close();
      }
    },
    cancel() { stream.abort(); },
  });

  async function registrar(uso: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null } | null, error?: string) {
    const { error: e } = await supabase.from('soporte_consultas').insert({
      empresa_id: perfil!.empresa_id, perfil_id: perfil!.id,
      pregunta: pregunta.slice(0, 4000), respuesta: respuesta.slice(0, 40000), ruta, modelo: MODELO,
      tokens_entrada: uso?.input_tokens ?? null, tokens_salida: uso?.output_tokens ?? null,
      tokens_cache: uso?.cache_read_input_tokens ?? null, error: error ?? null,
    });
    if (e) console.error('No se pudo registrar la consulta de soporte:', e.message);
  }

  return new Response(salida, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}
