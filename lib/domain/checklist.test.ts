import { describe, expect, it } from 'vitest';
import { avanceChecklist, cumplimiento, parsearCargaRapida } from './checklist';
import { promediosReclamos } from './reclamos';

describe('checklists', () => {
  it('carga rápida "Área: tarea *"', () => {
    const t = parsearCargaRapida('Baños: Limpiar sanitarios *\n\nVaciar cestos\nHall: Trapear piso');
    expect(t).toEqual([
      { area: 'Baños', descripcion: 'Limpiar sanitarios', requiere_foto: true, orden: 1 },
      { area: 'General', descripcion: 'Vaciar cestos', requiere_foto: false, orden: 2 },
      { area: 'Hall', descripcion: 'Trapear piso', requiere_foto: false, orden: 3 },
    ]);
  });

  it('no se completa con tareas o fotos pendientes', () => {
    const tareas = [{ id: 'a', requiere_foto: true }, { id: 'b', requiere_foto: false }];
    expect(avanceChecklist(tareas, { a: { hecho: true }, b: { hecho: true } }).completo).toBe(false);
    expect(avanceChecklist(tareas, { a: { hecho: true, foto: 'x.jpg' }, b: { hecho: true } }).completo).toBe(true);
  });

  it('% de cumplimiento de recorrido', () => {
    expect(cumplimiento([{ cumple: true }, { cumple: false }, { cumple: true }, { cumple: null }])).toBe(66.7);
    expect(cumplimiento([])).toBeNull();
  });
});

describe('reclamos', () => {
  it('fuera de alcance no cuenta en los promedios', () => {
    const p = promediosReclamos([
      { estado: 'resuelto', created_at: '2026-01-01T10:00:00Z', primera_respuesta_en: '2026-01-01T10:30:00Z', resuelto_en: '2026-01-01T12:00:00Z' },
      { estado: 'fuera_alcance', created_at: '2026-01-01T10:00:00Z', primera_respuesta_en: '2026-01-03T10:00:00Z', resuelto_en: null },
      { estado: 'abierto', created_at: '2026-01-01T10:00:00Z', primera_respuesta_en: null, resuelto_en: null },
    ]);
    expect(p.primeraRespuestaMin).toBe(30);
    expect(p.solucionMin).toBe(120);
    expect(p.abiertos).toBe(1);
  });
});
