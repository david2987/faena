import { describe, expect, it } from 'vitest';
import { modoSelfie, pideSelfie, pideUbicacion } from './fichaje';
import { fichajesVigentes, type FichajeHoras } from './horas';

describe('reglas de fichaje', () => {
  it('selfie sólo en la entrada por defecto', () => {
    const m = modoSelfie({});
    expect(m).toBe('entrada');
    expect(pideSelfie(m, 'entrada')).toBe(true);
    expect(pideSelfie(m, 'salida')).toBe(false);
    expect(pideSelfie(m, 'pausa_inicio')).toBe(false);
  });

  it('respeta configuraciones viejas y el modo explícito', () => {
    expect(modoSelfie({ exigir_selfie: false })).toBe('nunca');
    expect(modoSelfie({ exigir_selfie: true })).toBe('entrada');
    expect(modoSelfie({ selfie_modo: 'todos', exigir_selfie: false })).toBe('todos');
    expect(pideSelfie('todos', 'salida')).toBe(true);
    expect(pideSelfie('todos', 'pausa_fin')).toBe(false);
    expect(pideSelfie('nunca', 'entrada')).toBe(false);
  });

  it('las pausas son un botón: sin ubicación', () => {
    expect(pideUbicacion('pausa_inicio')).toBe(false);
    expect(pideUbicacion('entrada')).toBe(true);
    expect(pideUbicacion('salida')).toBe(true);
  });
});

describe('revisión de fichajes observados (horas)', () => {
  const h = (hh: number) => new Date(Date.UTC(2026, 11, 3, hh));
  const base: FichajeHoras[] = [
    { id: 'e', tipo: 'entrada', hora: h(11), estado: 'observado', turno_id: null },
    { id: 's', tipo: 'salida', hora: h(19), estado: 'observado', turno_id: null },
  ];
  it('pendiente de revisión: suma horas', () => {
    expect(fichajesVigentes(base).map((f) => f.id)).toEqual(['e', 's']);
  });
  it('validado: cuenta el registro de revisión en lugar del original', () => {
    const v = [...base, { id: 'e2', tipo: 'entrada' as const, hora: h(11), estado: 'valido' as const, turno_id: null, corrige_id: 'e' }];
    expect(fichajesVigentes(v).map((f) => f.id)).toEqual(['e2', 's']);
  });
  it('rechazado: deja de sumar', () => {
    const r = [...base, { id: 's2', tipo: 'salida' as const, hora: h(19), estado: 'rechazado' as const, turno_id: null, corrige_id: 's' }];
    expect(fichajesVigentes(r).map((f) => f.id)).toEqual(['e']);
  });
});
