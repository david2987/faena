/**
 * Carga rápida de plantillas: una línea por tarea.
 *   "Baños: Limpiar sanitarios *"  → área "Baños", exige foto
 *   "Vaciar cestos"                → área "General", sin foto
 */
export interface TareaParseada {
  area: string;
  descripcion: string;
  requiere_foto: boolean;
  orden: number;
}

export function parsearCargaRapida(texto: string, areaPorDefecto = 'General'): TareaParseada[] {
  const out: TareaParseada[] = [];
  for (const cruda of texto.split(/\r?\n/)) {
    let linea = cruda.trim();
    if (!linea) continue;
    let requiereFoto = false;
    if (linea.endsWith('*')) {
      requiereFoto = true;
      linea = linea.slice(0, -1).trim();
    }
    let area = areaPorDefecto;
    const i = linea.indexOf(':');
    if (i > 0) {
      area = linea.slice(0, i).trim() || areaPorDefecto;
      linea = linea.slice(i + 1).trim();
    }
    if (!linea) continue;
    out.push({ area, descripcion: linea, requiere_foto: requiereFoto, orden: out.length + 1 });
  }
  return out;
}

export function serializarCargaRapida(tareas: Pick<TareaParseada, 'area' | 'descripcion' | 'requiere_foto'>[]): string {
  return tareas.map((t) => `${t.area}: ${t.descripcion}${t.requiere_foto ? ' *' : ''}`).join('\n');
}

/** Porcentaje de cumplimiento de un recorrido (sólo puntos evaluados). */
export function cumplimiento(puntos: { cumple: boolean | null }[]): number | null {
  const evaluados = puntos.filter((p) => p.cumple !== null);
  if (evaluados.length === 0) return null;
  return Math.round((1000 * evaluados.filter((p) => p.cumple).length) / evaluados.length) / 10;
}

/** Avance de un checklist en ejecución. */
export function avanceChecklist(
  tareas: { id: string; requiere_foto: boolean }[],
  respuestas: Record<string, { hecho: boolean; foto?: string | null }>,
): { hechas: number; total: number; pendientes: string[]; completo: boolean } {
  const pendientes = tareas
    .filter((t) => {
      const r = respuestas[t.id];
      return !r?.hecho || (t.requiere_foto && !r.foto);
    })
    .map((t) => t.id);
  return {
    hechas: tareas.length - pendientes.length,
    total: tareas.length,
    pendientes,
    completo: pendientes.length === 0 && tareas.length > 0,
  };
}
