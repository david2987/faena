import { describe, expect, it } from 'vitest';
import { estadoCobertura } from './cobertura';

const ahora = Date.parse('2026-12-08T12:00:00Z');
const iso = (h: number) => new Date(ahora + h * 3_600_000).toISOString();

describe('estadoCobertura', () => {
  it('turno futuro o en curso con 1 h o más: se puede cubrir', () => {
    expect(estadoCobertura(iso(2), iso(10), ahora)).toBe('cubrible');
    expect(estadoCobertura(iso(-3), iso(5), ahora)).toBe('cubrible');
    expect(estadoCobertura(iso(-3), iso(1), ahora)).toBe('cubrible');
  });

  it('en curso con menos de 1 h', () => {
    expect(estadoCobertura(iso(-7), iso(0.5), ahora)).toBe('poco_tiempo');
  });

  it('turno que ya terminó', () => {
    expect(estadoCobertura(iso(-10), iso(-2), ahora)).toBe('terminado');
    expect(estadoCobertura(iso(-8), iso(0), ahora)).toBe('terminado');
  });

  it('sin fechas no bloquea', () => {
    expect(estadoCobertura(null, undefined, ahora)).toBe('cubrible');
  });
});
