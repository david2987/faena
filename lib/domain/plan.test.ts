import { describe, expect, it } from 'vitest';
import { codigoDeHost, resolverDominioBase, diasEntre, estadoVencimiento, pasosOnboarding, porcentajeUso } from './plan';

describe('codigoDeHost', () => {
  it('toma el subdominio como código de empresa', () => {
    expect(codigoDeHost('limsur.jornix.app', 'jornix.app')).toBe('LIMSUR');
    expect(codigoDeHost('LimSur.Jornix.App:443', 'jornix.app')).toBe('LIMSUR');
    expect(codigoDeHost('seguri2.jornix.app.', '.jornix.app')).toBe('SEGURI2');
  });

  it('ignora el dominio raíz, reservados, niveles extra y otros dominios', () => {
    expect(codigoDeHost('jornix.app', 'jornix.app')).toBeNull();
    expect(codigoDeHost('www.jornix.app', 'jornix.app')).toBeNull();
    expect(codigoDeHost('admin.jornix.app', 'jornix.app')).toBeNull();
    expect(codigoDeHost('a.b.jornix.app', 'jornix.app')).toBeNull();
    expect(codigoDeHost('limsur.otrojornix.app', 'jornix.app')).toBeNull();
    expect(codigoDeHost('ab.jornix.app', 'jornix.app')).toBeNull();
    expect(codigoDeHost('lim-sur.jornix.app', 'jornix.app')).toBeNull();
    expect(codigoDeHost('localhost:3000', 'jornix.app')).toBeNull();
    expect(codigoDeHost('limsur.jornix.app', undefined)).toBeNull();
    expect(codigoDeHost(null, 'jornix.app')).toBeNull();
  });
});

describe('resolverDominioBase', () => {
  it('usa el dominio configurado o el host de la URL de la app', () => {
    expect(resolverDominioBase('jornix.app', 'https://otro.com')).toBe('jornix.app');
    expect(resolverDominioBase(undefined, 'https://jornix.app/panel')).toBe('jornix.app');
    expect(resolverDominioBase('', 'no es url')).toBeNull();
    expect(resolverDominioBase(undefined, undefined)).toBeNull();
  });
});

describe('vencimiento', () => {
  it('cuenta días calendario', () => {
    expect(diasEntre('2026-12-07', '2026-12-21')).toBe(14);
    expect(diasEntre('2026-12-31', '2027-01-01')).toBe(1);
  });

  it('avisa desde 7 días antes y marca vencido', () => {
    expect(estadoVencimiento(null, '2026-12-07')).toEqual({ nivel: 'sin_vencimiento', dias: null });
    expect(estadoVencimiento('2026-12-30', '2026-12-07').nivel).toBe('ok');
    expect(estadoVencimiento('2026-12-14', '2026-12-07')).toEqual({ nivel: 'aviso', dias: 7 });
    expect(estadoVencimiento('2026-12-07', '2026-12-07')).toEqual({ nivel: 'aviso', dias: 0 });
    expect(estadoVencimiento('2026-12-06', '2026-12-07')).toEqual({ nivel: 'vencido', dias: -1 });
  });
});

describe('porcentajeUso', () => {
  it('redondea, tope 100 y null sin límite', () => {
    expect(porcentajeUso(5, 20)).toBe(25);
    expect(porcentajeUso(30, 20)).toBe(100);
    expect(porcentajeUso(3, null)).toBeNull();
    expect(porcentajeUso(0, 0)).toBe(0);
  });
});

describe('pasosOnboarding', () => {
  it('marca cada paso según los datos cargados', () => {
    const p = pasosOnboarding({ datosEmpresa: true, logo: false, sitios: 2, empleados: 0, accesosCampo: 0, turnos: 0, usuariosOficina: 1 });
    expect(p.map((x) => x.clave)).toEqual(['empresa', 'logo', 'sitios', 'empleados', 'acceso', 'turnos', 'usuarios']);
    expect(p.filter((x) => x.hecho).map((x) => x.clave)).toEqual(['empresa', 'sitios']);
  });

  it('el equipo de oficina cuenta a partir del segundo usuario', () => {
    const base = { datosEmpresa: false, logo: false, sitios: 0, empleados: 0, accesosCampo: 0, turnos: 0 };
    expect(pasosOnboarding({ ...base, usuariosOficina: 1 }).at(-1)?.hecho).toBe(false);
    expect(pasosOnboarding({ ...base, usuariosOficina: 2 }).at(-1)?.hecho).toBe(true);
  });
});
