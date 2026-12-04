import { describe, expect, it } from 'vitest';
import { avanceFirmas, horasRecibo, legajoDeArchivo, lineasRecibo, puedeAprobar, puedeCambiarPdf, puedeFirmar, puedeReemitir, type ContenidoRecibo } from './recibos';

const base: ContenidoRecibo = {
  empresa: 'Limpiezas del Sur', moneda: 'ARS',
  periodo: { nombre: 'Marzo 2026', tipo: 'mensual', desde: '2026-03-01', hasta: '2026-03-31' },
  empleado: { legajo: 'D001', nombre: 'Ana', apellido: 'Pérez' },
  liquidacion: {
    modalidad: 'hora', jornadas: 20, min_trabajados: 9690, min_normales: 9600, min_extra: 90, min_nocturnos: 0, min_feriado: 0,
    min_retardo: 12, faltas_injustificadas: 0, basico: 100000, importe_extra: 2812.5, importe_nocturno: 0, importe_feriado: 0,
    descuento_retardos: 0, descuento_faltas: 0, bonos: 5000, descuentos: 1000, total: 106812.5,
  },
};

describe('lineasRecibo', () => {
  it('lista sólo conceptos con importe y suma', () => {
    const r = lineasRecibo(base);
    expect(r.lineas.map((l) => l.concepto)).toEqual(['Horas normales', 'Horas extra', 'Bonos', 'Otros descuentos']);
    expect(r.lineas[0].cantidad).toBe('160:00 h');
    expect(r.lineas[1].cantidad).toBe('1:30 h');
    expect(r.haberes).toBe(107812.5);
    expect(r.descuentos).toBe(1000);
    expect(r.total).toBe(106812.5);
    expect(r.haberes - r.descuentos).toBe(r.total);
  });

  it('mensual y jornal', () => {
    expect(lineasRecibo({ ...base, liquidacion: { ...base.liquidacion, modalidad: 'mensual' } }).lineas[0]).toMatchObject({ concepto: 'Sueldo básico', cantidad: undefined });
    expect(lineasRecibo({ ...base, liquidacion: { ...base.liquidacion, modalidad: 'jornal' } }).lineas[0].concepto).toBe('Jornales (20)');
  });

  it('el básico aparece aunque sea cero; valores raros cuentan como cero', () => {
    const r = lineasRecibo({ ...base, liquidacion: { modalidad: 'hora', basico: null, total: 'x' } });
    expect(r.lineas).toHaveLength(1);
    expect(r.total).toBe(0);
  });

  it('horas', () => {
    expect(horasRecibo(base)).toEqual([
      { etiqueta: 'Jornadas', valor: '20' }, { etiqueta: 'Trabajadas', valor: '161:30 h' },
      { etiqueta: 'Extra', valor: '1:30 h' }, { etiqueta: 'Nocturnas', valor: '0:00 h' },
    ]);
  });
});

describe('estados', () => {
  it('transiciones', () => {
    expect(puedeFirmar('publicado')).toBe(true);
    expect(puedeFirmar('borrador')).toBe(false);
    expect(puedeAprobar('observado')).toBe(true);
    expect(puedeAprobar('publicado')).toBe(false);
    expect(puedeReemitir('aprobado')).toBe(false);
    expect(puedeReemitir('observado')).toBe(true);
    expect(puedeCambiarPdf('publicado', false)).toBe(true);
    expect(puedeCambiarPdf('publicado', true)).toBe(false);
    expect(puedeCambiarPdf('firmado', true)).toBe(false);
  });

  it('avance', () => {
    expect(avanceFirmas(['borrador', 'publicado', 'firmado', 'observado', 'aprobado', 'anulado'])).toEqual({
      total: 5, borradores: 1, pendientes: 1, firmados: 3, disconformes: 1, aprobados: 1, pct: 75,
    });
    expect(avanceFirmas([]).pct).toBe(0);
  });
});

describe('legajoDeArchivo', () => {
  it('toma el legajo del principio', () => {
    expect(legajoDeArchivo('D001.pdf')).toBe('D001');
    expect(legajoDeArchivo('d001 - Pérez.pdf')).toBe('D001');
    expect(legajoDeArchivo('1234_marzo.pdf')).toBe('1234');
    expect(legajoDeArchivo('  D002-marzo.pdf')).toBe('D002');
    expect(legajoDeArchivo('ñandú.pdf')).toBeNull();
  });
});
