import 'server-only';
import { desdeHoraLocal, fechaLocal, sumarDias } from './domain/tz';
import type { ConfigHoras } from './domain/horas';
import type { Perfil } from './auth';
import { createClient } from './supabase/server';

/** Rango UTC [desde, hasta) de uno o más días locales. */
export function rangoDias(desdeYmd: string, hastaYmd: string, tz: string): { desde: string; hasta: string } {
  return {
    desde: desdeHoraLocal(desdeYmd, '00:00', tz).toISOString(),
    hasta: desdeHoraLocal(sumarDias(hastaYmd, 1), '00:00', tz).toISOString(),
  };
}

export function hoy(tz: string) {
  return fechaLocal(new Date(), tz);
}

/** Configuración de horas de la empresa (sin zona horaria: se usa la del sitio). */
export async function configHoras(perfil: Perfil, desde: string, hasta: string): Promise<Omit<ConfigHoras, 'zonaHoraria'>> {
  const supabase = await createClient();
  const { data: feriados } = await supabase.from('feriados').select('fecha').gte('fecha', desde).lte('fecha', hasta);
  const c = perfil.empresa.config;
  return {
    toleranciaMin: c.tolerancia_min ?? 5,
    jornadaNormalMin: c.jornada_normal_min ?? 480,
    nocturnaInicio: c.nocturna_inicio ?? '21:00',
    nocturnaFin: c.nocturna_fin ?? '06:00',
    feriados: new Set((feriados ?? []).map((f) => f.fecha as string)),
  };
}

export const nombreEmpleado = (e: { nombre?: string; apellido?: string } | null | undefined) =>
  e ? `${e.apellido ?? ''}, ${e.nombre ?? ''}`.replace(/^, |, $/g, '') : '—';

export function q(sp: Record<string, string | string[] | undefined>, k: string): string | undefined {
  const v = sp[k];
  return Array.isArray(v) ? v[0] : v;
}
