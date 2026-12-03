import { describe, expect, it } from 'vitest';
import { desdeHoraLocal, diasEntre, fechaLocal, horaLocal, offsetMinutos, sumarDias } from './tz';

describe('zonas horarias por sitio', () => {
  it('Buenos Aires es UTC-3', () => {
    expect(offsetMinutos(new Date('2026-06-01T12:00:00Z'), 'America/Argentina/Buenos_Aires')).toBe(-180);
  });

  it('la fecha local del sitio puede diferir de UTC', () => {
    const d = new Date('2026-03-02T01:30:00Z'); // 22:30 del 1/3 en Buenos Aires
    expect(fechaLocal(d, 'America/Argentina/Buenos_Aires')).toBe('2026-03-01');
    expect(horaLocal(d, 'America/Argentina/Buenos_Aires')).toBe('22:30');
    expect(fechaLocal(d, 'UTC')).toBe('2026-03-02');
  });

  it('convierte hora de pared del sitio a UTC', () => {
    expect(desdeHoraLocal('2026-03-01', '08:00', 'America/Argentina/Buenos_Aires').toISOString()).toBe(
      '2026-03-01T11:00:00.000Z',
    );
    expect(desdeHoraLocal('2026-03-01', '08:00', 'America/Mexico_City').toISOString()).toBe(
      '2026-03-01T14:00:00.000Z',
    );
  });

  it('maneja cambio de horario (Madrid, marzo)', () => {
    expect(desdeHoraLocal('2026-03-30', '09:00', 'Europe/Madrid').toISOString()).toBe('2026-03-30T07:00:00.000Z');
    expect(desdeHoraLocal('2026-03-20', '09:00', 'Europe/Madrid').toISOString()).toBe('2026-03-20T08:00:00.000Z');
  });

  it('aritmética de fechas', () => {
    expect(sumarDias('2026-02-28', 1)).toBe('2026-03-01');
    expect(diasEntre('2026-03-01', '2026-03-15')).toBe(15);
  });
});
