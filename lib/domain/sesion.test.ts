import { describe, expect, it } from 'vitest';
import { aplicaCorteInactividad, debeRefrescarUltimoUso, leerUltimoUso, LIMITE_INACTIVIDAD_MS, sesionInactivaVencida } from './sesion';

const H = 60 * 60 * 1000;
const ahora = 1_800_000_000_000;

describe('aplicaCorteInactividad', () => {
  it('sólo en la app de campo, fuera del login', () => {
    expect(aplicaCorteInactividad('/campo')).toBe(true);
    expect(aplicaCorteInactividad('/campo/tareas')).toBe(true);
    expect(aplicaCorteInactividad('/campo/login')).toBe(false);
    expect(aplicaCorteInactividad('/campeon')).toBe(false);
    expect(aplicaCorteInactividad('/panel')).toBe(false);
  });
});

describe('sesionInactivaVencida', () => {
  it('corta pasadas las 12 horas sin uso', () => {
    expect(LIMITE_INACTIVIDAD_MS).toBe(12 * H);
    expect(sesionInactivaVencida(ahora - 11 * H, ahora)).toBe(false);
    expect(sesionInactivaVencida(ahora - 12 * H, ahora)).toBe(false);
    expect(sesionInactivaVencida(ahora - 12 * H - 1, ahora)).toBe(true);
  });

  it('sin registro no corta', () => {
    expect(sesionInactivaVencida(null, ahora)).toBe(false);
  });
});

describe('leerUltimoUso', () => {
  it('acepta sólo números', () => {
    expect(leerUltimoUso(String(ahora))).toBe(ahora);
    expect(leerUltimoUso('')).toBeNull();
    expect(leerUltimoUso(undefined)).toBeNull();
    expect(leerUltimoUso('abc')).toBeNull();
    expect(leerUltimoUso('-5')).toBeNull();
  });
});

describe('debeRefrescarUltimoUso', () => {
  it('reescribe cada 5 minutos, sin registro o con hora futura', () => {
    expect(debeRefrescarUltimoUso(null, ahora)).toBe(true);
    expect(debeRefrescarUltimoUso(ahora - 60_000, ahora)).toBe(false);
    expect(debeRefrescarUltimoUso(ahora - 5 * 60_000, ahora)).toBe(true);
    expect(debeRefrescarUltimoUso(ahora + 60_000, ahora)).toBe(true);
  });
});
