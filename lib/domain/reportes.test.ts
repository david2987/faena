import { describe, expect, it } from 'vitest';
import { ROLES_POR_DEFECTO, TODOS_LOS_PERMISOS } from './permisos';
import {
  agrupar, buscarReporte, diasSolapados, horasEntre, normalizarPeriodo, PERMISOS_REPORTES, pct, periodosRapidos,
  promedio, REPORTES, reportesVisibles,
} from './reportes';

const visiblesDe = (rol: string) =>
  reportesVisibles(new Set(ROLES_POR_DEFECTO.find((r) => r.clave === rol)!.permisos)).map((r) => r.clave);

describe('catálogo de reportes', () => {
  it('claves únicas y permisos existentes', () => {
    expect(new Set(REPORTES.map((r) => r.clave)).size).toBe(REPORTES.length);
    for (const p of PERMISOS_REPORTES) expect(TODOS_LOS_PERMISOS).toContain(p);
  });

  it('dirección ve todo', () => {
    expect(visiblesDe('direccion')).toHaveLength(REPORTES.length);
  });

  it('cada sector ve lo suyo', () => {
    const comercial = visiblesDe('comercial');
    expect(comercial).toEqual(expect.arrayContaining(['embudo', 'cotizaciones', 'reclamos-sitio']));
    expect(comercial).not.toContain('horas-persona');
    expect(comercial).not.toContain('ausentismo');
    expect(comercial).not.toContain('consumo-materiales');

    const deposito = visiblesDe('deposito');
    expect(deposito).toEqual(expect.arrayContaining(['mas-pedidos', 'stock-critico', 'compras-proveedor']));
    expect(deposito).not.toContain('horas-persona');
    expect(deposito).not.toContain('embudo');

    const rrhh = visiblesDe('administracion');
    expect(rrhh).toEqual(expect.arrayContaining(['horas-persona', 'puntualidad', 'ausentismo', 'licencias']));
    expect(rrhh).not.toContain('embudo');
  });

  it('roles de campo y cliente no tienen reportes de panel', () => {
    expect(visiblesDe('operario')).toEqual([]);
    expect(visiblesDe('cliente')).toEqual(['reclamos-sitio']); // el portal no entra al panel igual
  });

  it('buscarReporte', () => {
    expect(buscarReporte('embudo')?.area).toBe('comercial');
    expect(buscarReporte('nada')).toBeUndefined();
    expect(buscarReporte(undefined)).toBeUndefined();
  });
});

describe('períodos', () => {
  it('rápidos', () => {
    const p = Object.fromEntries(periodosRapidos('2026-03-10').map((x) => [x.clave, x]));
    expect(p['7d']).toMatchObject({ desde: '2026-03-04', hasta: '2026-03-10' });
    expect(p.mes).toMatchObject({ desde: '2026-03-01', hasta: '2026-03-10' });
    expect(p['mes-ant']).toMatchObject({ desde: '2026-02-01', hasta: '2026-02-28' });
    expect(periodosRapidos('2026-01-15').find((x) => x.clave === 'mes-ant')).toMatchObject({ desde: '2025-12-01', hasta: '2025-12-31' });
  });

  it('normaliza', () => {
    expect(normalizarPeriodo(undefined, undefined, '2026-03-30')).toEqual({ desde: '2026-03-01', hasta: '2026-03-30' });
    expect(normalizarPeriodo('2026-03-10', '2026-03-01', '2026-03-30')).toEqual({ desde: '2026-03-01', hasta: '2026-03-10' });
    expect(normalizarPeriodo('basura', '2026-03-10', '2026-03-30').hasta).toBe('2026-03-10');
    expect(normalizarPeriodo('2020-01-01', '2026-03-10', '2026-03-30').desde).toBe('2025-03-10');
  });
});

describe('agregados', () => {
  it('pct y promedio', () => {
    expect(pct(1, 3)).toBe(33.3);
    expect(pct(1, 0)).toBeNull();
    expect(promedio([2, 4])).toBe(3);
    expect(promedio([])).toBeNull();
  });

  it('horasEntre', () => {
    expect(horasEntre('2026-01-01T10:00:00Z', '2026-01-01T13:30:00Z')).toBe(3.5);
    expect(horasEntre(null, '2026-01-01T13:30:00Z')).toBeNull();
    expect(horasEntre('2026-01-02T00:00:00Z', '2026-01-01T00:00:00Z')).toBeNull();
  });

  it('agrupar', () => {
    const m = agrupar([{ k: 'a', v: 1 }, { k: 'b', v: 2 }, { k: 'a', v: 3 }], (x) => x.k, () => ({ n: 0, s: 0 }), (a, x) => { a.n++; a.s += x.v; });
    expect([...m.entries()]).toEqual([['a', { n: 2, s: 4 }], ['b', { n: 1, s: 2 }]]);
  });

  it('diasSolapados', () => {
    expect(diasSolapados('2026-03-01', '2026-03-10', '2026-03-05', '2026-03-31')).toBe(6);
    expect(diasSolapados('2026-03-01', '2026-03-01', '2026-03-01', '2026-03-01')).toBe(1);
    expect(diasSolapados('2026-02-01', '2026-02-10', '2026-03-01', '2026-03-31')).toBe(0);
  });
});
