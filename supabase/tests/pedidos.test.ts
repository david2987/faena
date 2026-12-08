/**
 * Circuito de pedidos (migración 0019) sobre PGlite con RLS: el personal pide, la oficina
 * aprueba con cambios y fecha estimada, el repartidor despacha, el personal recibe y firma.
 * Un pedido por encima de los 3 meses anteriores queda observado.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { como, crearBase, crearEmpresa, crearUsuario, type Db } from './entorno';

let db: Db;
let A: { empresa: string; usuario: string };
let sitio: string;
let operario: string;
let repartidor: string;
let deposito: string;
let lavandina: string;
let trapo: string;
let detergente: string;

const uno = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];

async function perfil(email: string, rol: string, nombre: string, apellido: string) {
  const uid = await crearUsuario(db, email);
  const emp = await uno<{ id: string }>(
    `insert into empleados (empresa_id, legajo, nombre, apellido) values ($1, $2, $3, $4) returning id`, [A.empresa, email, nombre, apellido]);
  await db.query(
    `insert into perfiles (id, empresa_id, rol_id, nombre, empleado_id)
     values ($1, $2, (select id from roles where empresa_id = $2 and clave = $3), $4, $5)`, [uid, A.empresa, rol, `${nombre} ${apellido}`, emp.id]);
  return { uid, empleado: emp.id };
}

const material = async (codigo: string, nombre: string, costo: number) =>
  (await uno<{ id: string }>(`insert into materiales (empresa_id, codigo, nombre, costo_unitario) values ($1, $2, $3, $4) returning id`,
    [A.empresa, codigo, nombre, costo])).id;

/** Consumo histórico del sitio, hace `meses` meses calendario. */
const consumoHace = (mat: string, cantidad: number, meses: number) => db.query(
  `insert into stock_movimientos (empresa_id, tipo, material_id, deposito_id, cantidad, costo_unitario, sitio_id, created_at)
   values ($1, 'consumo', $2, $3, $4, 100, $5, date_trunc('month', now()) - make_interval(months => $6) + interval '10 days')`,
  [A.empresa, mat, deposito, cantidad, sitio, meses]);

const pedir = (items: { material_id: string; cantidad: number }[]) => como(db, operario, async () =>
  (await uno<{ id: string }>(`select crear_pedido($1, 'normal', null, null, $2::jsonb) as id`, [sitio, JSON.stringify(items)])).id);

const avisos = async (titulo: string) =>
  (await db.query<{ titulo: string; permiso: string | null; perfil_id: string | null; cuerpo: string }>(
    `select titulo, permiso, perfil_id, cuerpo from notificaciones where empresa_id = $1 and titulo like $2 order by created_at`,
    [A.empresa, `%${titulo}%`])).rows;

beforeAll(async () => {
  db = await crearBase();
  A = await crearEmpresa(db, 'Limpiezas del Sur', 'dir@sur.test', 'LIMSUR');
  sitio = (await uno<{ id: string }>(`insert into sitios (empresa_id, nombre, lat, lng) values ($1, 'Torre Norte', -34.6, -58.4) returning id`, [A.empresa])).id;
  deposito = (await uno<{ id: string }>(`insert into depositos (empresa_id, nombre) values ($1, 'Central') returning id`, [A.empresa])).id;
  lavandina = await material('LAV', 'Lavandina', 1000);
  trapo = await material('TRA', 'Trapo', 500);
  detergente = await material('DET', 'Detergente', 800);
  for (const m of [lavandina, trapo, detergente]) {
    await db.query(`insert into stock_movimientos (empresa_id, tipo, material_id, deposito_id, cantidad, costo_unitario) values ($1, 'ingreso', $2, $3, 500, 100)`, [A.empresa, m, deposito]);
  }
  operario = (await perfil('op@sur.test', 'operario', 'Luis', 'Pololo')).uid;
  repartidor = (await perfil('rep@sur.test', 'repartidor', 'Rita', 'Ruedas')).uid;
  // Historia: 10 lavandinas por mes en los 3 meses anteriores
  for (const m of [1, 2, 3]) await consumoHace(lavandina, 10, m);
}, 120_000);

describe('rol repartidor', () => {
  it('existe en la empresa, en el campo, con alcance de empresa y sólo pedidos', async () => {
    const r = await uno<{ superficie: string; alcance: string; permisos: string[] }>(
      `select r.superficie, r.alcance, array_agg(rp.permiso order by rp.permiso) as permisos
         from roles r join rol_permisos rp on rp.rol_id = r.id where r.empresa_id = $1 and r.clave = 'repartidor' group by 1, 2`, [A.empresa]);
    expect(r).toEqual({ superficie: 'campo', alcance: 'empresa', permisos: ['fichaje.marcar', 'pedidos.entregar', 'pedidos.ver', 'recibos.firmar'] });
  });
});

describe('circuito completo', () => {
  let pedido: string;

  it('el personal pide: aviso a la oficina con quién y qué, y copia al repartidor', async () => {
    pedido = await pedir([{ material_id: lavandina, cantidad: 4 }, { material_id: trapo, cantidad: 6 }]);
    const p = await uno<{ estado: string; solicitante_nombre: string; observado: boolean }>('select estado, solicitante_nombre, observado from pedidos where id = $1', [pedido]);
    expect(p).toEqual({ estado: 'pendiente', solicitante_nombre: 'Luis Pololo', observado: false });
    const [oficina] = await avisos('por aprobar');
    expect(oficina.permiso).toBe('pedidos.aprobar');
    expect(oficina.cuerpo).toContain('Luis Pololo pidió: 4 × Lavandina, 6 × Trapo');
    expect((await avisos('(en revisión)'))[0].permiso).toBe('pedidos.entregar');
    // El repartidor lo ve (sólo lectura) y no puede aprobarlo
    expect(await como(db, repartidor, async () => (await db.query('select id from pedidos where id = $1', [pedido])).rows.length)).toBe(1);
    await expect(como(db, repartidor, () => db.query('select aprobar_pedido($1)', [pedido]))).rejects.toThrow();
  });

  it('el personal no puede tocar su pedido salvo para cancelarlo', async () => {
    await expect(como(db, operario, () => db.query(`update pedidos set observado = true where id = $1`, [pedido]))).rejects.toThrow(/permission denied/);
  });

  it('la oficina modifica, agrega un material y aprueba en 48 hs', async () => {
    const item = await uno<{ id: string }>('select id from pedido_items where pedido_id = $1 and material_id = $2', [pedido, trapo]);
    await como(db, A.usuario, () => db.query('select aprobar_pedido($1, $2::jsonb, 48)', [pedido,
      JSON.stringify([{ id: item.id, cantidad_aprobada: 5 }, { material_id: detergente, cantidad_aprobada: 2 }])]));
    const p = await uno<{ estado: string; modificado: boolean; dias: number }>(
      `select estado, modificado, entrega_estimada - (now() at time zone 'America/Argentina/Buenos_Aires')::date as dias from pedidos where id = $1`, [pedido]);
    expect(p).toEqual({ estado: 'aprobado', modificado: true, dias: 2 });
    const [rep] = await avisos('aprobado: listo para entregar');
    expect(rep.permiso).toBe('pedidos.entregar');
    expect(rep.cuerpo).toContain('Pidió Luis Pololo · entrega en 48 hs');
    const [mio] = await avisos('Tu pedido');
    expect(mio).toMatchObject({ perfil_id: operario, titulo: expect.stringContaining('aprobado con cambios') });
  });

  it('el repartidor despacha: baja el stock y queda en camino', async () => {
    const items = (await db.query<{ id: string; c: number }>('select id, cantidad_aprobada::float as c from pedido_items where pedido_id = $1', [pedido])).rows;
    await como(db, repartidor, () => db.query('select despachar_pedido($1, $2, $3::jsonb)', [pedido, deposito,
      JSON.stringify(items.map((i) => ({ id: i.id, cantidad: i.c })))]));
    expect((await uno<{ estado: string }>('select estado from pedidos where id = $1', [pedido])).estado).toBe('en_camino');
    expect((await avisos('está en camino'))[0].perfil_id).toBe(operario);
  });

  it('el personal lo ve para recibir, controla, firma y queda la fecha', async () => {
    const lista = await como(db, operario, async () => (await uno<{ x: { entrega_id: string; items: { id: string; material: string; despachado: number }[] }[] }>('select pedidos_por_recibir() as x')).x);
    expect(lista).toHaveLength(1);
    const r = lista[0];
    const trapoIt = r.items.find((i) => i.material === 'Trapo')!;
    // Falta un trapo: sin explicar no se puede
    await expect(como(db, operario, () => db.query('select confirmar_recepcion($1, $2::jsonb, $3)', [r.entrega_id,
      JSON.stringify([{ id: trapoIt.id, cantidad: 4 }]), 'firmas/x.png']))).rejects.toThrow(/Contá qué pasó/);
    await como(db, operario, () => db.query('select confirmar_recepcion($1, $2::jsonb, $3, $4)', [r.entrega_id,
      JSON.stringify([{ id: trapoIt.id, cantidad: 4 }]), 'firmas/x.png', 'Vino un trapo menos']));
    const en = await uno<{ estado: string; conforme: boolean; recibe_nombre: string; con_fecha: boolean }>(
      'select estado, recepcion_conforme as conforme, recibe_nombre, recibido_en is not null as con_fecha from entregas where id = $1', [r.entrega_id]);
    expect(en).toEqual({ estado: 'recibida', conforme: false, recibe_nombre: 'Luis Pololo', con_fecha: true });
    expect((await uno<{ estado: string }>('select estado from pedidos where id = $1', [pedido])).estado).toBe('entregado');
    const [dif] = await avisos('recibido con diferencias');
    expect(dif.permiso).toBe('pedidos.aprobar');
    expect(dif.cuerpo).toContain('1 × Trapo');
    // Ya no figura para recibir y no se firma dos veces
    expect(await como(db, operario, async () => (await uno<{ x: unknown[] }>('select pedidos_por_recibir() as x')).x)).toHaveLength(0);
    await expect(como(db, operario, () => db.query('select confirmar_recepcion($1, $2::jsonb, $3)', [r.entrega_id, '[]', 'f']))).rejects.toThrow(/ya fue recibido/);
  });

  it('otra persona que no trabaja en el sitio no puede recibir', async () => {
    const otro = (await perfil('otro@sur.test', 'operario', 'Ana', 'Otra')).uid;
    expect(await como(db, otro, async () => (await uno<{ x: unknown[] }>('select pedidos_por_recibir() as x')).x)).toHaveLength(0);
  });
});

describe('control contra los 3 meses anteriores', () => {
  it('si con el pedido el mes supera el promedio, queda observado y avisa', async () => {
    // Este mes ya se entregaron 4 lavandinas; con 9 más son 13 > 10 + 20 %
    const p = await pedir([{ material_id: lavandina, cantidad: 9 }]);
    const r = await uno<{ observado: boolean; motivo: string }>('select observado, observado_motivo as motivo from pedidos where id = $1', [p]);
    expect(r.observado).toBe(true);
    expect(r.motivo).toContain('Lavandina: 13 u en el mes con este pedido, promedio 10');
    expect((await avisos('observado'))[0].permiso).toBe('pedidos.aprobar');
    const a = await como(db, A.usuario, async () => (await db.query<{ material: string; mes_actual: string; promedio_3m: string; excede: boolean }>(
      'select material, mes_actual, promedio_3m, excede from analisis_consumo_pedido($1)', [p])).rows);
    expect(a).toEqual([{ material: 'Lavandina', mes_actual: '4.000', promedio_3m: '10.000', excede: true }]);
    // La oficina deja constancia del motivo
    await como(db, A.usuario, () => db.query(`select revisar_observado($1, 'Se sumó un piso al servicio')`, [p]));
    expect((await uno<{ nota: string }>('select observado_nota as nota from pedidos where id = $1', [p])).nota).toBe('Se sumó un piso al servicio');
  });

  it('dentro de lo habitual no se observa; un sitio sin historia tampoco', async () => {
    const p = await pedir([{ material_id: lavandina, cantidad: 3 }]);
    expect((await uno<{ observado: boolean }>('select observado from pedidos where id = $1', [p])).observado).toBe(false);
    const p2 = await pedir([{ material_id: detergente, cantidad: 50 }]);
    expect((await uno<{ observado: boolean }>('select observado from pedidos where id = $1', [p2])).observado).toBe(false);
  });

  it('la oficina puede bajar la cantidad al aprobar y deja de estar observado', async () => {
    const p = await pedir([{ material_id: lavandina, cantidad: 20 }]);
    expect((await uno<{ observado: boolean }>('select observado from pedidos where id = $1', [p])).observado).toBe(true);
    const it = await uno<{ id: string }>('select id from pedido_items where pedido_id = $1', [p]);
    await como(db, A.usuario, () => db.query(`select aprobar_pedido($1, $2::jsonb, null, current_date + 3)`, [p, JSON.stringify([{ id: it.id, cantidad_aprobada: 5 }])]));
    expect((await uno<{ observado: boolean }>('select observado from pedidos where id = $1', [p])).observado).toBe(false);
  });

  it('rechazar avisa a quien pidió', async () => {
    const p = await pedir([{ material_id: trapo, cantidad: 1 }]);
    await como(db, A.usuario, () => db.query(`select resolver_pedido($1, false, null, 'Ya se entregó ayer')`, [p]));
    expect((await avisos('fue rechazado'))[0]).toMatchObject({ perfil_id: operario, cuerpo: 'Ya se entregó ayer' });
  });
});

describe('plazo máximo de reparto (0020)', () => {
  let p: string;

  beforeAll(async () => {
    p = await pedir([{ material_id: trapo, cantidad: 2 }]);
    await como(db, A.usuario, () => db.query('select aprobar_pedido($1)', [p]));
  });

  it('al aprobarse arranca el plazo de 7 días', async () => {
    const r = await uno<{ dias: number }>(`select round(extract(epoch from limite_entrega - aprobado_en) / 86400) as dias from pedidos where id = $1`, [p]);
    expect(Number(r.dias)).toBe(7);
  });

  it('el repartidor elige cuándo lo lleva y avisa a quien pidió', async () => {
    await como(db, repartidor, () => db.query('select fijar_plazo_reparto($1, 72)', [p]));
    const r = await uno<{ plazo_horas: number; por: string }>('select plazo_horas, plazo_fijado_por as por from pedidos where id = $1', [p]);
    expect(r).toEqual({ plazo_horas: 72, por: repartidor });
    expect((await avisos('llega en 72 hs'))[0].perfil_id).toBe(operario);
  });

  it('no puede pasarse del plazo máximo', async () => {
    await expect(como(db, repartidor, () => db.query('select fijar_plazo_reparto($1, null, current_date + 10)', [p]))).rejects.toThrow(/plazo máximo/);
    await expect(como(db, operario, () => db.query('select fijar_plazo_reparto($1, 24)', [p]))).rejects.toThrow();
  });

  it('un día antes avisa al repartidor y a la oficina', async () => {
    await db.query(`update pedidos set limite_entrega = now() + interval '5 hours', entrega_estimada = null where id = $1`, [p]);
    await db.query('select revisar_repartos()');
    const a = await avisos('queda 1 día');
    expect(a.map((x) => x.permiso)).toEqual(['pedidos.entregar']);
    expect((await avisos('vence mañana'))[0].permiso).toBe('pedidos.aprobar');
    await db.query('select revisar_repartos()');
    expect(await avisos('queda 1 día')).toHaveLength(1); // no repite
  });

  it('vencido: queda urgente de reparto y avisa a ambos', async () => {
    await db.query(`update pedidos set limite_entrega = now() - interval '1 hour' where id = $1`, [p]);
    await db.query('select revisar_repartos()');
    const r = await uno<{ prioridad: string; vencido: boolean }>('select prioridad, vencido_en is not null as vencido from pedidos where id = $1', [p]);
    expect(r).toEqual({ prioridad: 'urgente', vencido: true });
    const u = await avisos('URGENTE');
    expect(u.map((x) => x.permiso).sort()).toEqual(['pedidos.aprobar', 'pedidos.entregar']);
  });
});
