import { describe, expect, it } from 'vitest';
import { contenidoPush, estadoWhatsapp, mostrarNumero, numeroWhatsapp, parametrosPlantilla, parametroWhatsapp } from './avisos';

describe('numeroWhatsapp (Argentina)', () => {
  it.each([
    ['11 2345-6789', '5491123456789'],
    ['1123456789', '5491123456789'],
    ['011 2345-6789', '5491123456789'],
    ['011 15 2345-6789', '5491123456789'],
    ['11 15 2345 6789', '5491123456789'],
    ['351 15 234-5678', '5493512345678'],
    ['0351 234-5678', '5493512345678'],
    ['+54 9 11 2345 6789', '5491123456789'],
    ['+54 11 2345 6789', '5491123456789'],
    ['54 11 2345 6789', '5491123456789'],
    ['5491123456789', '5491123456789'],
    ['0054 9 11 2345 6789', '5491123456789'],
  ])('%s → %s', (entrada, esperado) => {
    expect(numeroWhatsapp(entrada)).toBe(esperado);
  });

  it('deja los números de otros países', () => {
    expect(numeroWhatsapp('+598 99 123 456')).toBe('59899123456');
  });

  it('rechaza lo que no es un número', () => {
    expect(numeroWhatsapp('')).toBeNull();
    expect(numeroWhatsapp(null)).toBeNull();
    expect(numeroWhatsapp('1234')).toBeNull();
    expect(numeroWhatsapp('11 2345 6789 999')).toBeNull();
  });

  it('se muestra con el prefijo', () => {
    expect(mostrarNumero('5491123456789')).toBe('+54 9 1123456789');
    expect(mostrarNumero('59899123456')).toBe('+59899123456');
  });
});

describe('textos de WhatsApp', () => {
  it('saca saltos de línea, tabulaciones y espacios repetidos', () => {
    expect(parametroWhatsapp('Hola\n\nmundo\t  y     más')).toBe('Hola · mundo · y más');
  });
  it('nunca manda un parámetro vacío', () => {
    expect(parametroWhatsapp('   ')).toBe('-');
    expect(parametroWhatsapp(null)).toBe('-');
  });
  it('recorta los textos largos', () => {
    expect(parametroWhatsapp('x'.repeat(50), 10)).toBe('xxxxxxxxx…');
  });
  it('arma la plantilla con el enlace completo', () => {
    const a = { id: '1', tipo: 'pedido', titulo: 'Pedido #4 aprobado', cuerpo: 'Sitio Centro', enlace: '/pedido/abc' };
    expect(parametrosPlantilla(a, 'LIMSUR', 'https://app.jornix.app/')).toEqual(['LIMSUR', 'Pedido #4 aprobado', 'Sitio Centro · https://app.jornix.app/pedido/abc']);
    expect(parametrosPlantilla({ ...a, enlace: '//malo.com' }, 'LIMSUR', 'https://x')[2]).toBe('Sitio Centro');
  });
});

describe('contenido push', () => {
  it('sólo abre enlaces internos', () => {
    const a = { id: '1', tipo: 'falta', titulo: 'Falta', cuerpo: null, enlace: 'https://otro.com' };
    expect(contenidoPush(a, 'LIMSUR')).toEqual({ titulo: 'Falta', cuerpo: 'LIMSUR', enlace: '/', tag: 'falta-1' });
    expect(contenidoPush({ ...a, enlace: '/panel/ausencias' }, 'X').enlace).toBe('/panel/ausencias');
  });
});

describe('estados del webhook', () => {
  it('traduce los estados de Meta', () => {
    expect(estadoWhatsapp('delivered')).toBe('entregado');
    expect(estadoWhatsapp('read')).toBe('leido');
    expect(estadoWhatsapp('failed')).toBe('error');
    expect(estadoWhatsapp('otro')).toBeNull();
  });
});
