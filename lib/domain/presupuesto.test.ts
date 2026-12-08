import { describe, expect, it } from 'vitest';
import {
  alcanceSugerido, fechaLarga, introduccionSugerida, lineas, personalAsignado, serviciosIncluidos,
  tituloPresupuesto, totalesPresupuesto, validezEnLetras,
} from './presupuesto';

describe('presupuesto por trabajo', () => {
  it('+ IVA suma el 21 % al monto cargado', () => {
    expect(totalesPresupuesto({ monto: 100000, masIva: true })).toEqual({ importe: 100000, iva: 21000, total: 121000 });
  });

  it('sin IVA el total es el monto cargado', () => {
    expect(totalesPresupuesto({ monto: 85000, masIva: false })).toEqual({ importe: 85000, iva: 0, total: 85000 });
  });

  it('redondea a centavos y no acepta negativos', () => {
    expect(totalesPresupuesto({ monto: 333.33, masIva: true }).iva).toBe(70);
    expect(totalesPresupuesto({ monto: -5, masIva: true }).total).toBe(0);
  });

  it('el título incluye el inmueble salvo en limpieza por hora', () => {
    expect(tituloPresupuesto({ tipo: 'final_obra', inmueble: 'galpon' })).toBe('Final de obra · Galpón');
    expect(tituloPresupuesto({ tipo: 'limpieza_profunda', inmueble: 'departamento' })).toBe('Limpieza profunda · Departamento');
    expect(tituloPresupuesto({ tipo: 'por_hora', inmueble: 'casa' })).toBe('Limpieza por hora');
  });

  it('personal asignado: personas, horas y total', () => {
    expect(personalAsignado(2, 3)).toBe('2 operarios · 3 hs cada uno (6 hs totales)');
    expect(personalAsignado(3, 4.5)).toBe('3 operarios · 4,5 hs cada uno (13,5 hs totales)');
    expect(personalAsignado(1, 4)).toBe('1 operario · 4 hs');
    expect(personalAsignado(2, 0)).toBe('2 operarios');
    expect(personalAsignado(0, 4)).toBe('');
  });

  it('el alcance sugerido cambia según tipo e inmueble', () => {
    expect(alcanceSugerido({ tipo: 'final_obra', inmueble: 'departamento' }).join(' ')).toContain('Balcón');
    expect(alcanceSugerido({ tipo: 'final_obra', inmueble: 'galpon' }).join(' ')).toContain('máquina rotativa');
    expect(alcanceSugerido({ tipo: 'limpieza_profunda', inmueble: 'galpon' }).join(' ')).toContain('Hidrolavado');
    expect(alcanceSugerido({ tipo: 'limpieza_profunda', inmueble: 'casa' }).join(' ')).toContain('Galerías');
    expect(alcanceSugerido({ tipo: 'por_hora' })[0]).toContain('horas contratadas');
  });

  it('textos de presentación e inclusiones', () => {
    expect(introduccionSugerida({ tipo: 'limpieza_profunda', inmueble: 'departamento' }, 'Rosario'))
      .toBe('Tenemos el agrado de presentar nuestra propuesta de servicio de limpieza profunda correspondiente al departamento ubicado en Rosario, diseñada para realizar el acondicionamiento integral del lugar.');
    expect(serviciosIncluidos('Prodium', { tipo: 'final_obra', inmueble: 'casa' })[0]).toContain('PRODIUM');
    expect(serviciosIncluidos('Prodium', { tipo: 'final_obra', inmueble: 'galpon' }).join(' ')).toContain('cemento alisado');
    expect(serviciosIncluidos('Prodium', { tipo: 'limpieza_profunda', inmueble: 'galpon' }).join(' ')).toContain('andamios');
  });

  it('lineas: una viñeta por línea', () => {
    expect(lineas('• Baños\n\n- Cocina\n  3 dormitorios ')).toEqual(['Baños', 'Cocina', '3 dormitorios']);
  });

  it('fecha y validez en letras', () => {
    expect(fechaLarga('2026-12-01')).toBe('1 de diciembre de 2026');
    expect(validezEnLetras(5)).toBe('cinco (5) días corridos');
    expect(validezEnLetras(1)).toBe('un (1) día corrido');
  });
});
