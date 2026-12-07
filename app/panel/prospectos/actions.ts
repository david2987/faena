'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errorDe, requirePermiso, type Resultado } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { fechaOpc, id, idOpc, leer, numero, texto, textoLibre } from '@/lib/validacion';

type R = Resultado<unknown>;
const ETAPAS = ['nuevo', 'contactado', 'visita', 'propuesta', 'negociacion', 'ganado', 'perdido'] as const;

const esquemaProspecto = z.object({
  id: idOpc('Prospecto inválido'),
  nombre: texto('Nombre obligatorio', 200),
  contacto: textoLibre(200),
  email: textoLibre(320),
  telefono: textoLibre(50),
  rubro: textoLibre(100),
  etapa: z.union([z.literal(''), z.enum(ETAPAS)], { error: 'Etapa inválida' }).optional().transform((v) => v || 'nuevo'),
  valor_estimado: numero('Valor estimado inválido').transform((v) => v || null),
  proxima_accion: textoLibre(300),
  proxima_fecha: fechaOpc('Fecha de próxima acción inválida'),
  notas: textoLibre(),
});

export async function guardarProspecto(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('prospectos.gestionar');
  const p = leer(esquemaProspecto, fd);
  if (!p.ok) return p;
  const { id: prospecto, ...datos } = p.data;
  const supabase = await createClient();
  const { error } = prospecto
    ? await supabase.from('prospectos').update(datos).eq('id', prospecto)
    : await supabase.from('prospectos').insert({ ...datos, empresa_id: perfil.empresa_id });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/prospectos');
  return { ok: true, mensaje: 'Guardado' };
}

const esquemaEtapa = z.object({ id: id('Prospecto inválido'), etapa: z.enum(ETAPAS, { error: 'Etapa inválida' }) });

export async function moverEtapa(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('prospectos.gestionar');
  const p = leer(esquemaEtapa, fd);
  if (!p.ok) return p;
  const { id: prospecto, etapa } = p.data;
  const supabase = await createClient();
  if (etapa === 'ganado') {
    const { error } = await supabase.rpc('convertir_prospecto', { p_id: prospecto });
    if (error) return { ok: false, error: errorDe(error) };
  } else {
    const { error } = await supabase.from('prospectos').update({ etapa }).eq('id', prospecto);
    if (error) return { ok: false, error: errorDe(error) };
  }
  revalidatePath('/panel/prospectos');
  return { ok: true };
}
