import { describe, expect, it } from 'vitest';
import type { ResumenHoras } from './horas';
import { calcularItem, rangoPeriodo, valorHora, CONFIG_PRENOMINA_POR_DEFECTO as CFG, type EmpleadoPrenomina } from './prenomina';

const horas = (x: Partial<ResumenHoras> = {}): ResumenHoras => ({
  jornadas: 10, trabajadosMin: 4800, normalesMin: 4800, extraMin: 0, nocturnosMin: 0,
  feriadoMin: 0, retardoMin: 0, salidaAnticipadaMin: 0, incompletas: 0, ...x,
});
const emp = (x: Partial<EmpleadoPrenomina>): EmpleadoPrenomina => ({
  id: 'e', modalidad: 'hora', valor_hora: 0, valor_jornal: 0, sueldo_mensual: 0,
  recargo_extra_pct: null, recargo_nocturno_pct: null, recargo_feriado_pct: null, ...x,
});

describe('prenómina', () => {
  it('por hora: básico + extras con recargo + nocturno + feriado', () => {
    const it = calcularItem({
      empleado: emp({ modalidad: 'hora', valor_hora: 1000 }),
      horas: horas({ normalesMin: 4800, extraMin: 120, nocturnosMin: 60, feriadoMin: 60 }),
      faltasInjustificadas: 0, diasPeriodo: 15, tipoPeriodo: 'quincenal',
    });
    expect(it.basico).toBe(80000);
    expect(it.importeExtra).toBe(3000); // 2 h × 1000 × 1.5
    expect(it.importeNocturno).toBe(200); // 1 h × 1000 × 20 %
    expect(it.importeFeriado).toBe(1000); // 1 h × 1000 × 100 %
    expect(it.total).toBe(84200);
  });

  it('recargo propio de la persona', () => {
    const it = calcularItem({
      empleado: emp({ valor_hora: 1000, recargo_extra_pct: 100 }),
      horas: horas({ normalesMin: 0, extraMin: 60 }), faltasInjustificadas: 0, diasPeriodo: 7, tipoPeriodo: 'semanal',
    });
    expect(it.importeExtra).toBe(2000);
  });

  it('por jornal', () => {
    const it = calcularItem({
      empleado: emp({ modalidad: 'jornal', valor_jornal: 16000 }),
      horas: horas({ jornadas: 6, extraMin: 60 }), faltasInjustificadas: 0, diasPeriodo: 7, tipoPeriodo: 'semanal',
    });
    expect(it.basico).toBe(96000);
    expect(it.valorHora).toBe(2000);
    expect(it.importeExtra).toBe(3000);
  });

  it('mensual: proporcional, descuenta retardos y faltas injustificadas', () => {
    const e = emp({ modalidad: 'mensual', sueldo_mensual: 900000 });
    const it = calcularItem({
      empleado: e, horas: horas({ retardoMin: 60 }), faltasInjustificadas: 1, diasPeriodo: 15, tipoPeriodo: 'quincenal',
    });
    expect(it.basico).toBe(450000);
    expect(it.descuentoFaltas).toBe(30000);
    expect(it.descuentoRetardos).toBe(Math.round(valorHora(e, CFG) * 100) / 100);
    expect(it.total).toBeCloseTo(450000 - 30000 - it.descuentoRetardos, 2);
  });

  it('mensual: una falta con licencia paga no se descuenta (llega como 0 injustificadas)', () => {
    const it = calcularItem({
      empleado: emp({ modalidad: 'mensual', sueldo_mensual: 900000 }),
      horas: horas(), faltasInjustificadas: 0, diasPeriodo: 30, tipoPeriodo: 'mensual',
    });
    expect(it.total).toBe(900000);
  });

  it('bonos y descuentos manuales', () => {
    const it = calcularItem({
      empleado: emp({ valor_hora: 1000 }), horas: horas({ normalesMin: 600 }),
      faltasInjustificadas: 0, diasPeriodo: 7, tipoPeriodo: 'semanal', bonos: 5000, descuentos: 1500,
    });
    expect(it.total).toBe(10000 + 5000 - 1500);
  });

  it('rangos de período', () => {
    expect(rangoPeriodo('quincenal', '2026-03-10')).toEqual({ desde: '2026-03-01', hasta: '2026-03-15' });
    expect(rangoPeriodo('quincenal', '2026-02-20')).toEqual({ desde: '2026-02-16', hasta: '2026-02-28' });
    expect(rangoPeriodo('mensual', '2026-04-05')).toEqual({ desde: '2026-04-01', hasta: '2026-04-30' });
    expect(rangoPeriodo('semanal', '2026-12-03')).toEqual({ desde: '2026-11-30', hasta: '2026-12-06' });
  });
});
