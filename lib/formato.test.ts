import { describe, expect, it } from 'vitest';
import { esRutaInterna } from './formato';

describe('esRutaInterna', () => {
  it('acepta rutas de la app', () => {
    expect(esRutaInterna('/panel')).toBe(true);
    expect(esRutaInterna('/panel/ausencias?falta=1')).toBe(true);
    expect(esRutaInterna('/')).toBe(true);
  });
  it('rechaza destinos externos o raros', () => {
    for (const v of ['//malo.com', '/\\malo.com', 'https://malo.com', 'javascript:alert(1)', 'panel', '', null, undefined, 42]) {
      expect(esRutaInterna(v)).toBe(false);
    }
  });
});
