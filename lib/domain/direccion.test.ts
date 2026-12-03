import { describe, expect, it } from 'vitest';
import { variantesDireccion } from './direccion';

describe('variantes de dirección para el mapa', () => {
  it('saca "bis" e iniciales y termina sin número como último recurso', () => {
    expect(variantesDireccion('J. Maradona 725 bis, rosario')).toEqual([
      'J. Maradona 725 bis, rosario',
      'Maradona 725, rosario',
      'Maradona 725, rosario, Argentina',
      'Maradona, rosario, Argentina',
    ]);
  });
  it('expande abreviaturas y quita piso/depto', () => {
    expect(variantesDireccion('Av. Pellegrini 1500 piso 3, Rosario')[1]).toBe('Avenida Pellegrini 1500, Rosario');
    expect(variantesDireccion('Gral. Paz 200')[1]).toBe('General Paz 200');
  });
  it('no repite variantes ni agrega el país dos veces', () => {
    expect(variantesDireccion('Corrientes, Argentina')).toEqual(['Corrientes, Argentina']);
    expect(variantesDireccion('  ')).toEqual([]);
  });
});
