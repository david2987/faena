import 'server-only';
import { headers } from 'next/headers';
import { cache } from 'react';
import { ENCABEZADO_EMPRESA } from './domain/plan';
import { createClient } from './supabase/server';

export interface MarcaEmpresa {
  nombre: string;
  codigo: string;
  logo_path: string | null;
}

/** Empresa del subdominio por el que se entró (sólo nombre, código y logo; null en el dominio principal). */
export const empresaDelHost = cache(async (): Promise<MarcaEmpresa | null> => {
  const codigo = (await headers()).get(ENCABEZADO_EMPRESA);
  if (!codigo) return null;
  try {
    const supabase = await createClient();
    const { data } = await supabase.rpc('empresa_publica', { p_codigo: codigo });
    return ((data as MarcaEmpresa[] | null) ?? [])[0] ?? null;
  } catch {
    return null; // sin marca: el login funciona igual
  }
});
