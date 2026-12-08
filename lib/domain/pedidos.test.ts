import { describe, expect, it } from 'vitest';
import { diasParaEntrega, diferenciasRecepcion, evaluarConsumo, proximoPaso, textoEntrega } from './pedidos';

describe('control contra los 3 meses anteriores', () => {
  it('supera el promedio más la tolerancia → excede', () => {
    expect(evaluarConsumo({ mesActual: 4, pedido: 9, promedio3m: 10, toleranciaPct: 20 }))
      .toEqual({ proyectado: 13, limite: 12, variacionPct: 30, excede: true });
  });

  it('dentro de la tolerancia no excede', () => {
    expect(evaluarConsumo({ mesActual: 4, pedido: 8, promedio3m: 10, toleranciaPct: 20 }).excede).toBe(false);
  });

  it('sin historia no se observa', () => {
    expect(evaluarConsumo({ mesActual: 0, pedido: 50, promedio3m: 0, toleranciaPct: 20 })).toMatchObject({ excede: false, variacionPct: null });
  });

  it('tolerancia 0: cualquier exceso cuenta', () => {
    expect(evaluarConsumo({ mesActual: 10, pedido: 0.5, promedio3m: 10, toleranciaPct: 0 }).excede).toBe(true);
  });
});

describe('entrega', () => {
  it('texto de la fecha estimada', () => {
    expect(textoEntrega('2026-12-10', 48)).toMatch(/^en 48 hs · jue 10\/12$/);
    expect(textoEntrega('2026-12-14')).toMatch(/^el lun 14\/12$/);
    expect(textoEntrega(null)).toBe('sin fecha estimada');
  });

  it('días para la entrega', () => {
    expect(diasParaEntrega('2026-12-10', '2026-12-08')).toBe(2);
    expect(diasParaEntrega('2026-12-07', '2026-12-08')).toBe(-1);
    expect(diasParaEntrega(null, '2026-12-08')).toBeNull();
  });

  it('diferencias al recibir', () => {
    expect(diferenciasRecepcion([{ despachado: 5, recibido: 5 }, { despachado: 2, recibido: 2 }])).toEqual({ conforme: true, faltantes: 0 });
    expect(diferenciasRecepcion([{ despachado: 5, recibido: 4 }, { despachado: 2, recibido: 1.5 }])).toEqual({ conforme: false, faltantes: 1.5 });
  });

  it('próximo paso según el estado', () => {
    expect(proximoPaso('en_camino')).toContain('firma');
    expect(proximoPaso('pendiente', true)).toContain('3 meses');
  });
});
