import { describe, expect, it } from 'vitest';
import { cotizar, DATOS_EJEMPLO, PARAMETROS_POR_DEFECTO } from './cotizador';

describe('cotizador paramétrico', () => {
  it('ejemplo del dossier: 3 personas · 8 h · lun a vie ≈ 520 h/mes', () => {
    const r = cotizar(DATOS_EJEMPLO, PARAMETROS_POR_DEFECTO);
    expect(Math.round(r.horasMes)).toBe(520);
    // Del orden de $ 5.9 M con IVA (parámetros ilustrativos)
    expect(r.totalConIva).toBeGreaterThan(5_700_000);
    expect(r.totalConIva).toBeLessThan(6_100_000);
    expect(r.precioHoraNeto).toBeGreaterThan(9000);
    expect(r.precioHoraNeto).toBeLessThan(9800);
  });

  it('el desglose suma el total', () => {
    const r = cotizar({ ...DATOS_EJEMPLO, diasFinde: 1, pctNocturno: 30, materialesMes: 200000, equiposMes: 50000 }, PARAMETROS_POR_DEFECTO);
    const d = r.desglose;
    const suma = d.salariosYAdicionales + d.aguinaldoCargasArt + d.uniformesYTransporte + d.materialesYEquipos + d.supervisionYEstructura + d.margen + d.iva;
    expect(suma).toBeCloseTo(r.totalConIva, 0);
  });

  it('margen sobre precio de venta', () => {
    const r = cotizar(DATOS_EJEMPLO, { ...PARAMETROS_POR_DEFECTO, margen_pct: 20 });
    expect(r.desglose.margen / r.precioNeto).toBeCloseTo(0.2, 5);
  });

  it('fin de semana y nocturnidad encarecen', () => {
    const base = cotizar(DATOS_EJEMPLO, PARAMETROS_POR_DEFECTO);
    const noct = cotizar({ ...DATOS_EJEMPLO, pctNocturno: 50 }, PARAMETROS_POR_DEFECTO);
    expect(noct.totalConIva).toBeGreaterThan(base.totalConIva);
  });

  it('entradas inválidas no rompen', () => {
    const r = cotizar({ ...DATOS_EJEMPLO, personas: -3, horasDia: NaN }, PARAMETROS_POR_DEFECTO);
    expect(r.horasMes).toBe(0);
    expect(r.precioHoraNeto).toBe(0);
  });
});
