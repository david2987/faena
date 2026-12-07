import { describe, expect, it } from 'vitest';
import { celularDeEmail, emailDeCelular, normalizarCodigoEmpresa } from './campo';

describe('identidad de campo', () => {
  it('arma el email con el código de empresa', () => {
    expect(emailDeCelular('11 2345-6789', 'LIMSUR')).toBe('1123456789.limsur@campo.jornix.app');
  });
  it('sin código usa el formato anterior', () => {
    expect(emailDeCelular('(11) 2345 6789')).toBe('1123456789@campo.jornix.app');
  });
  it('el mismo celular en dos empresas da dos emails distintos', () => {
    expect(emailDeCelular('1123456789', 'LIMSUR')).not.toBe(emailDeCelular('1123456789', 'SEGNOR'));
  });
  it('recupera el celular de ambos formatos, aunque el código tenga números', () => {
    expect(celularDeEmail('1123456789.sur2@campo.jornix.app')).toBe('1123456789');
    expect(celularDeEmail('1123456789@campo.jornix.app')).toBe('1123456789');
  });
  it('normaliza el código', () => {
    expect(normalizarCodigoEmpresa(' lim-sur ')).toBe('LIMSUR');
    expect(normalizarCodigoEmpresa('abcdefghijklmn')).toBe('ABCDEFGHIJ');
  });
});
