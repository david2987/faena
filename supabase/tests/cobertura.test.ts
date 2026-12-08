/**
 * Asignar cubrefaltas (migración 0018) sobre PGlite con RLS: turnos que ya terminaron o a
 * los que les queda menos de 1 hora se rechazan con un mensaje claro en vez de romper
 * las restricciones de `turnos`.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { como, crearBase, crearEmpresa, type Db } from './entorno';

let db: Db;
let A: { empresa: string; usuario: string };
let sitio: string;
let ausente: string;
let cubre: string;

const uno = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];

/** Turno de `ausente` desplazado `desdeH`/`hastaH` horas de ahora, con su falta abierta. */
async function falta(desdeH: number, hastaH: number): Promise<string> {
  const t = await uno<{ id: string }>(
    `insert into turnos (empresa_id, sitio_id, empleado_id, inicio, fin, estado)
     values ($1, $2, $3, now() + make_interval(mins => $4), now() + make_interval(mins => $5), 'ausente') returning id`,
    [A.empresa, sitio, ausente, Math.round(desdeH * 60), Math.round(hastaH * 60)]);
  const f = await uno<{ id: string }>(
    `insert into faltas (empresa_id, turno_id, sitio_id, empleado_id, estado) values ($1, $2, $3, $4, 'sin_cubrir') returning id`,
    [A.empresa, t.id, sitio, ausente]);
  return f.id;
}

const asignar = (f: string) => como(db, A.usuario, () => db.query('select asignar_cubrefaltas($1, $2)', [f, cubre]));

beforeAll(async () => {
  db = await crearBase();
  A = await crearEmpresa(db, 'Limpiezas del Sur', 'dir@sur.test', 'LIMSUR');
  sitio = (await uno<{ id: string }>(`insert into sitios (empresa_id, nombre, lat, lng) values ($1, 'Torre', -34.6, -58.4) returning id`, [A.empresa])).id;
  const emp = (legajo: string) => uno<{ id: string }>(
    `insert into empleados (empresa_id, legajo, nombre, apellido) values ($1, $2, 'N', 'A') returning id`, [A.empresa, legajo]);
  ausente = (await emp('1')).id;
  cubre = (await emp('2')).id;
}, 120_000);

describe('asignar_cubrefaltas', () => {
  it('turno que ya terminó: mensaje claro, la falta sigue abierta', async () => {
    const f = await falta(-10, -2);
    await expect(asignar(f)).rejects.toThrow(/El turno ya terminó/);
    expect((await uno<{ estado: string }>('select estado from faltas where id = $1', [f])).estado).toBe('sin_cubrir');
  });

  it('turno en curso con menos de 1 hora: mensaje claro', async () => {
    await expect(asignar(await falta(-7, 0.5))).rejects.toThrow(/menos de una hora/);
  });

  it('turno en curso: la cobertura arranca ahora y cierra la falta', async () => {
    const f = await falta(-2, 6);
    await asignar(f);
    const r = await uno<{ estado: string; desde_ahora: boolean; mismo_fin: boolean; es_cobertura: boolean }>(
      `select fa.estado, abs(extract(epoch from (c.inicio - date_trunc('minute', now())))) < 120 as desde_ahora,
              c.fin = o.fin as mismo_fin, c.es_cobertura
         from faltas fa join turnos c on c.id = fa.turno_cobertura_id join turnos o on o.id = fa.turno_id
        where fa.id = $1`, [f]);
    expect(r).toMatchObject({ estado: 'cubierta', desde_ahora: true, mismo_fin: true, es_cobertura: true });
  });

  it('turno futuro: la cobertura conserva el horario original', async () => {
    const f = await falta(3, 11);
    await asignar(f);
    const r = await uno<{ igual: boolean }>(
      `select c.inicio = o.inicio and c.fin = o.fin as igual
         from faltas fa join turnos c on c.id = fa.turno_cobertura_id join turnos o on o.id = fa.turno_id where fa.id = $1`, [f]);
    expect(r.igual).toBe(true);
  });
});
