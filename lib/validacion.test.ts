import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { enteroOpc, fechaOpc, id, idOpc, idsDe, itemsConPrefijo, leer, numero, rutaInterna, texto, textoOpc } from './validacion';

const UUID = '3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c';
const fd = (campos: Record<string, string | string[]>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) for (const x of Array.isArray(v) ? v : [v]) f.append(k, x);
  return f;
};

describe('validacion', () => {
  it('lee un FormData válido y normaliza opcionales', () => {
    const r = leer(z.object({ id: id(), sitio: idOpc(), nombre: texto('Nombre'), nota: textoOpc(), hasta: fechaOpc() }), fd({ id: UUID, sitio: '', nombre: '  Ana  ', hasta: '' }));
    expect(r).toEqual({ ok: true, data: { id: UUID, sitio: null, nombre: 'Ana', nota: null, hasta: null } });
  });

  it('devuelve el primer mensaje de error', () => {
    const r = leer(z.object({ nombre: texto('Nombre obligatorio'), id: id('Id malo') }), fd({ nombre: '   ', id: 'x' }));
    expect(r).toEqual({ ok: false, error: 'Nombre obligatorio' });
  });

  it('números: vacío es 0; rechaza negativos y no numéricos', () => {
    expect(numero().parse('')).toBe(0);
    expect(numero().parse('2.5')).toBe(2.5);
    expect(numero().safeParse('-1').success).toBe(false);
    expect(numero().safeParse('abc').success).toBe(false);
    expect(numero().safeParse('Infinity').success).toBe(false);
  });

  it('rutaInterna bloquea destinos externos', () => {
    expect(rutaInterna().safeParse('/panel/recorridos').success).toBe(true);
    expect(rutaInterna().safeParse('https://otro.sitio').success).toBe(false);
    expect(rutaInterna().safeParse('//otro.sitio').success).toBe(false);
    expect(rutaInterna('/panel').parse(undefined)).toBe('/panel');
  });

  it('itemsConPrefijo valida id y cantidad', () => {
    expect(itemsConPrefijo(fd({ [`entr_${UUID}`]: '3', otro: 'x' }), 'entr_')).toEqual({ ok: true, data: [{ id: UUID, valor: 3 }] });
    expect(itemsConPrefijo(fd({ entr_123: '3' }), 'entr_').ok).toBe(false);
    expect(itemsConPrefijo(fd({ [`entr_${UUID}`]: '-2' }), 'entr_').ok).toBe(false);
  });

  it('idsDe valida campos repetidos', () => {
    expect(idsDe(fd({ zonas: [UUID, UUID] }), 'zonas')).toEqual({ ok: true, data: [UUID, UUID] });
    expect(idsDe(fd({ zonas: [UUID, 'mal'] }), 'zonas').ok).toBe(false);
  });
});

describe('enteroOpc', () => {
  it('vacío es null; enteros no negativos pasan', () => {
    expect(enteroOpc().parse('')).toBeNull();
    expect(enteroOpc().parse(undefined)).toBeNull();
    expect(enteroOpc().parse('25')).toBe(25);
    expect(enteroOpc().safeParse('2.5').success).toBe(false);
    expect(enteroOpc().safeParse('-1').success).toBe(false);
  });
});
