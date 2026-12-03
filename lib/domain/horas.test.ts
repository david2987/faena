import { describe, expect, it } from 'vitest';
import { agruparJornadas, calcularJornada, fichajesVigentes, resumir, type ConfigHoras, type FichajeHoras } from './horas';

const TZ = 'America/Argentina/Buenos_Aires';
const cfg = (extra: Partial<ConfigHoras> = {}): ConfigHoras => ({
  zonaHoraria: TZ,
  toleranciaMin: 5,
  jornadaNormalMin: 480,
  nocturnaInicio: '21:00',
  nocturnaFin: '06:00',
  feriados: new Set(),
  ...extra,
});
// Hora local de Buenos Aires (UTC-3) → Date
const L = (s: string) => new Date(s + ':00-03:00');
let n = 0;
const f = (tipo: FichajeHoras['tipo'], hora: string, extra: Partial<FichajeHoras> = {}): FichajeHoras => ({
  id: `f${++n}`, tipo, hora: L(hora), estado: 'valido', ...extra,
});
const turno = (ini: string, fin: string, pausa = 0) => ({ id: 't1', inicio: L(ini), fin: L(fin), pausa_min: pausa });

describe('cálculo de horas', () => {
  it('jornada exacta sin pausa', () => {
    const r = calcularJornada([f('entrada', '2026-03-02T08:00'), f('salida', '2026-03-02T16:00')], turno('2026-03-02T08:00', '2026-03-02T16:00'), cfg());
    expect(r.trabajadosMin).toBe(480);
    expect(r.extraMin).toBe(0);
    expect(r.retardoMin).toBe(0);
    expect(r.salidaAnticipadaMin).toBe(0);
    expect(r.incompleta).toBe(false);
    expect(r.fecha).toBe('2026-03-02');
  });

  it('descuenta pausas fichadas', () => {
    const r = calcularJornada(
      [f('entrada', '2026-03-02T08:00'), f('pausa_inicio', '2026-03-02T12:00'), f('pausa_fin', '2026-03-02T12:45'), f('salida', '2026-03-02T16:00')],
      turno('2026-03-02T08:00', '2026-03-02T16:00', 30), cfg());
    expect(r.pausaFichada).toBe(true);
    expect(r.pausaMin).toBe(45);
    expect(r.trabajadosMin).toBe(435);
  });

  it('si no se fichó la pausa, descuenta la planificada', () => {
    const r = calcularJornada([f('entrada', '2026-03-02T08:00'), f('salida', '2026-03-02T16:00')], turno('2026-03-02T08:00', '2026-03-02T16:00', 30), cfg());
    expect(r.trabajadosMin).toBe(450);
    expect(r.extraMin).toBe(0);
  });

  it('extra = por encima de la duración del turno', () => {
    const r = calcularJornada([f('entrada', '2026-03-02T08:00'), f('salida', '2026-03-02T18:00')], turno('2026-03-02T08:00', '2026-03-02T16:00'), cfg());
    expect(r.extraMin).toBe(120);
    expect(r.normalesMin).toBe(480);
  });

  it('sin turno usa la jornada normal configurada', () => {
    const r = calcularJornada([f('entrada', '2026-03-02T08:00'), f('salida', '2026-03-02T17:00')], null, cfg({ jornadaNormalMin: 480 }));
    expect(r.extraMin).toBe(60);
    expect(r.retardoMin).toBe(0);
  });

  it('retardo sólo si supera la tolerancia', () => {
    const t = turno('2026-03-02T08:00', '2026-03-02T16:00');
    expect(calcularJornada([f('entrada', '2026-03-02T08:04'), f('salida', '2026-03-02T16:00')], t, cfg()).retardoMin).toBe(0);
    expect(calcularJornada([f('entrada', '2026-03-02T08:05'), f('salida', '2026-03-02T16:00')], t, cfg()).retardoMin).toBe(0);
    expect(calcularJornada([f('entrada', '2026-03-02T08:12'), f('salida', '2026-03-02T16:00')], t, cfg()).retardoMin).toBe(12);
  });

  it('salida anticipada', () => {
    const r = calcularJornada([f('entrada', '2026-03-02T08:00'), f('salida', '2026-03-02T15:40')], turno('2026-03-02T08:00', '2026-03-02T16:00'), cfg());
    expect(r.salidaAnticipadaMin).toBe(20);
  });

  it('nocturnas cruzando medianoche (22:00 → 06:00)', () => {
    const r = calcularJornada([f('entrada', '2026-03-02T22:00'), f('salida', '2026-03-03T06:00')], turno('2026-03-02T22:00', '2026-03-03T06:00'), cfg());
    expect(r.trabajadosMin).toBe(480);
    expect(r.nocturnosMin).toBe(480);
    expect(r.fecha).toBe('2026-03-02');
  });

  it('nocturnas parciales (14:00 → 22:00 = 60 min nocturnos)', () => {
    const r = calcularJornada([f('entrada', '2026-03-02T14:00'), f('salida', '2026-03-02T22:00')], turno('2026-03-02T14:00', '2026-03-02T22:00'), cfg());
    expect(r.nocturnosMin).toBe(60);
  });

  it('feriado: sólo los minutos dentro del día feriado (hora del sitio)', () => {
    const r = calcularJornada([f('entrada', '2026-03-23T20:00'), f('salida', '2026-03-24T04:00')], null, cfg({ feriados: new Set(['2026-03-24']) }));
    expect(r.feriadoMin).toBe(240);
  });

  it('entrada sin salida = jornada incompleta', () => {
    const r = calcularJornada([f('entrada', '2026-03-02T08:00')], turno('2026-03-02T08:00', '2026-03-02T16:00'), cfg());
    expect(r.incompleta).toBe(true);
    expect(r.trabajadosMin).toBe(0);
  });

  it('la zona horaria es la del sitio', () => {
    // Turno 08:00 en Ciudad de México (UTC-6)
    const mx = cfg({ zonaHoraria: 'America/Mexico_City' });
    const e = new Date('2026-03-02T14:20:00Z'); // 08:20 en CDMX
    const s = new Date('2026-03-02T22:00:00Z'); // 16:00 en CDMX
    const t = { id: 't', inicio: new Date('2026-03-02T14:00:00Z'), fin: new Date('2026-03-02T22:00:00Z'), pausa_min: 0 };
    const r = calcularJornada([{ id: 'a', tipo: 'entrada', hora: e, estado: 'valido' }, { id: 'b', tipo: 'salida', hora: s, estado: 'valido' }], t, mx);
    expect(r.retardoMin).toBe(20);
    expect(r.nocturnosMin).toBe(0);
  });
});

describe('fichajes vigentes y jornadas', () => {
  it('descarta rechazados y originales corregidos', () => {
    const orig = f('salida', '2026-03-02T12:00');
    const corr = f('salida', '2026-03-02T16:00', { corrige_id: orig.id });
    const rech = f('entrada', '2026-03-02T07:00', { estado: 'rechazado' });
    const vig = fichajesVigentes([f('entrada', '2026-03-02T08:00'), orig, corr, rech]);
    expect(vig.map((x) => x.id)).not.toContain(orig.id);
    expect(vig.map((x) => x.id)).not.toContain(rech.id);
    expect(vig).toHaveLength(2);
  });

  it('agrupa por turno y por entrada/salida', () => {
    const js = agruparJornadas([
      f('entrada', '2026-03-02T08:00', { turno_id: 'T1' }),
      f('salida', '2026-03-02T16:00', { turno_id: 'T1' }),
      f('entrada', '2026-03-03T08:00'),
      f('salida', '2026-03-03T16:00'),
      f('entrada', '2026-03-04T08:00'),
    ]);
    expect(js).toHaveLength(3);
    expect(js[0].turnoId).toBe('T1');
  });

  it('resumen del período', () => {
    const t = turno('2026-03-02T08:00', '2026-03-02T16:00');
    const r = resumir([
      calcularJornada([f('entrada', '2026-03-02T08:10'), f('salida', '2026-03-02T17:00')], t, cfg()),
      calcularJornada([f('entrada', '2026-03-02T08:00')], t, cfg()),
    ]);
    expect(r.jornadas).toBe(2);
    expect(r.incompletas).toBe(1);
    expect(r.retardoMin).toBe(10);
    expect(r.extraMin).toBe(50);
  });
});
