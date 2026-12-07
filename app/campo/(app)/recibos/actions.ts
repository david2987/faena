'use server';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { accesoBloqueado, ipCliente, limpiarFallos, MENSAJE_BLOQUEO, registrarFallo } from '@/lib/acceso';
import { errorDe, requirePerfil, type Resultado } from '@/lib/auth';
import { pinCorrecto } from '@/lib/recibos';
import { subirDataUrl } from '@/lib/storage';
import { createAdminClient } from '@/lib/supabase/admin';
import { id, leer, textoLibre } from '@/lib/validacion';
import { z } from 'zod';

type R = Resultado<unknown>;

const esquema = z.object({
  recibo_id: id('Recibo inválido'),
  conformidad: z.enum(['conforme', 'disconforme'], { error: 'Elegí si estás conforme o no' }),
  comentario: textoLibre(2000),
  firma: z
    .string({ error: 'Firmá en el recuadro' })
    .startsWith('data:image/png;base64,', { error: 'Firmá en el recuadro' })
    .max(1_500_000, { error: 'La firma es demasiado grande: borrala y volvé a firmar' }),
  // El formato del PIN no se filtra acá: un PIN mal escrito cuenta como intento fallido
  pin: z.string().max(50).optional().transform((v) => v ?? ''),
});

/**
 * Firma del recibo: se re-verifica el PIN (por si el celular quedó desbloqueado en otras
 * manos) y la constancia se graba desde el servidor con IP y dispositivo reales.
 */
export async function firmarRecibo(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePerfil('campo');
  if (!perfil.empleado_id || !perfil.permisos.has('recibos.firmar')) return { ok: false, error: 'Tu usuario no puede firmar recibos' };
  const p = leer(esquema, fd);
  if (!p.ok) return p;
  const { recibo_id: id, conformidad, comentario, firma, pin } = p.data;
  if (conformidad === 'disconforme' && comentario.length < 5) return { ok: false, error: 'Contá por qué no estás conforme' };

  const clave = `firma:${perfil.id}`;
  if (await accesoBloqueado([{ clave, max: 5 }])) return { ok: false, error: MENSAJE_BLOQUEO };
  if (!(await pinCorrecto(pin))) {
    await registrarFallo([clave]);
    return { ok: false, error: 'El PIN no es correcto' };
  }
  await limpiarFallos(clave);

  try {
    const path = await subirDataUrl(perfil.empresa_id, 'firmas', firma);
    const h = await headers();
    const { error } = await createAdminClient().rpc('firmar_recibo', {
      p_id: id, p_perfil: perfil.id, p_conforme: conformidad === 'conforme', p_comentario: comentario,
      p_firma_path: path, p_ip: await ipCliente(), p_dispositivo: h.get('user-agent') ?? '',
    });
    if (error) throw error;
  } catch (e) {
    console.error('Firma de recibo falló:', e);
    return { ok: false, error: errorDe(e) };
  }
  revalidatePath('/campo/recibos');
  revalidatePath(`/campo/recibos/${id}`);
  return { ok: true, mensaje: conformidad === 'conforme' ? 'Recibo firmado. ¡Gracias!' : 'Firmado en disconformidad. RRHH va a revisar tu comentario.' };
}
