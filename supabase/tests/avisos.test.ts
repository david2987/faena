/**
 * Avisos por push/WhatsApp (0021) y doble factor (0022).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { cargarSeed, como, crearBase, crearEmpresa, crearUsuario, type Db } from './entorno';

let db: Db;
let A: { empresa: string; usuario: string };
let B: { empresa: string; usuario: string };

const n = async (sql: string, params: unknown[] = []) => Number((await db.query<{ n: number }>(sql, params)).rows[0].n);
const P256DH = 'B' + 'x'.repeat(86);
const AUTH = 'y'.repeat(22);

beforeAll(async () => {
  db = await crearBase();
  A = await crearEmpresa(db, 'Limpiezas del Sur', 'direccion@sur.test', 'LIMSUR');
  B = await crearEmpresa(db, 'Seguridad Norte', 'direccion@norte.test');
  await cargarSeed(db, 'Limpiezas del Sur');
}, 120_000);

describe('suscripciones push', () => {
  it('cada usuario registra su dispositivo; el mismo navegador pasa de un usuario a otro', async () => {
    await como(db, A.usuario, () => db.query(`select registrar_suscripcion_push('https://push.test/1', $1, $2, 'Chrome')`, [P256DH, AUTH]));
    expect(await n(`select count(*)::int n from suscripciones_push where perfil_id = $1`, [A.usuario])).toBe(1);
    await como(db, B.usuario, () => db.query(`select registrar_suscripcion_push('https://push.test/1', $1, $2)`, [P256DH, AUTH]));
    expect(await n(`select count(*)::int n from suscripciones_push where perfil_id = $1`, [A.usuario])).toBe(0);
    expect(await n(`select count(*)::int n from suscripciones_push where perfil_id = $1 and empresa_id = $2`, [B.usuario, B.empresa])).toBe(1);
    await como(db, A.usuario, async () => {
      expect(await n(`select count(*)::int n from suscripciones_push`)).toBe(0); // no ve la de B
      await db.query(`select quitar_suscripcion_push('https://push.test/1')`); // no la puede borrar
    });
    expect(await n(`select count(*)::int n from suscripciones_push`)).toBe(1);
    await como(db, A.usuario, () => db.query(`select registrar_suscripcion_push('https://push.test/a', $1, $2)`, [P256DH, AUTH]));
  });

  it('nadie llama a las funciones internas de la cola', async () => {
    await como(db, A.usuario, async () => {
      await expect(db.query(`select * from tomar_avisos_pendientes(10)`)).rejects.toThrow();
      await expect(db.query(`select reintentar_avisos()`)).rejects.toThrow();
      await expect(db.query(`select * from sistema_parametros`)).rejects.toThrow();
    });
  });
});

describe('cola de envíos', () => {
  it('un aviso con permiso llega por push a quien lo tiene y tiene el dispositivo activo', async () => {
    const id = (await db.query<{ id: string }>(
      `insert into notificaciones (empresa_id, permiso, tipo, titulo) values ($1, 'pedidos.aprobar', 'pedido', 'Pedido nuevo') returning id`, [A.empresa])).rows[0].id;
    expect(await n(`select count(*)::int n from avisos_envios where notificacion_id = $1 and perfil_id = $2 and canal = 'push'`, [id, A.usuario])).toBe(1);
    expect(await n(`select count(*)::int n from avisos_envios where notificacion_id = $1 and canal = 'whatsapp'`, [id])).toBe(0);
  });

  it('WhatsApp sólo si la empresa lo habilitó y el usuario lo activó con su número', async () => {
    await como(db, A.usuario, () => db.query(
      `insert into preferencias_aviso (perfil_id, empresa_id, whatsapp, whatsapp_numero) values ($1, $2, true, '5491123456789')`, [A.usuario, A.empresa]));
    const avisar = async () => (await db.query<{ id: string }>(
      `insert into notificaciones (empresa_id, perfil_id, tipo, titulo) values ($1, $2, 'falta', 'Falta') returning id`, [A.empresa, A.usuario])).rows[0].id;
    let id = await avisar();
    expect(await n(`select count(*)::int n from avisos_envios where notificacion_id = $1 and canal = 'whatsapp'`, [id])).toBe(0);
    await db.query(`update empresas set config = config || '{"whatsapp_activo": true}' where id = $1`, [A.empresa]);
    id = await avisar();
    expect(await n(`select count(*)::int n from avisos_envios where notificacion_id = $1 and canal = 'whatsapp'`, [id])).toBe(1);
  });

  it('respeta si el usuario apagó el push', async () => {
    await como(db, A.usuario, () => db.query(`update preferencias_aviso set push = false where perfil_id = $1`, [A.usuario]));
    const id = (await db.query<{ id: string }>(
      `insert into notificaciones (empresa_id, perfil_id, tipo, titulo) values ($1, $2, 'x', 'X') returning id`, [A.empresa, A.usuario])).rows[0].id;
    expect(await n(`select count(*)::int n from avisos_envios where notificacion_id = $1 and canal = 'push'`, [id])).toBe(0);
  });

  it('las preferencias no se pueden cargar para otro usuario ni otra empresa', async () => {
    await como(db, A.usuario, async () => {
      await expect(db.query(`insert into preferencias_aviso (perfil_id, empresa_id) values ($1, $2)`, [B.usuario, B.empresa])).rejects.toThrow();
    });
  });

  it('el despacho toma cada envío una sola vez', async () => {
    const total = await n(`select count(*)::int n from avisos_envios where estado = 'pendiente'`);
    expect(total).toBeGreaterThan(0);
    const primero = await db.query(`select * from tomar_avisos_pendientes(200)`);
    const segundo = await db.query(`select * from tomar_avisos_pendientes(200)`);
    expect(primero.rows.length).toBe(total);
    expect(segundo.rows.length).toBe(0);
  });

  it('la Dirección ve los envíos de su empresa', async () => {
    await como(db, A.usuario, async () => {
      expect(await n(`select count(*)::int n from avisos_envios`)).toBeGreaterThan(0);
    });
    await como(db, B.usuario, async () => {
      expect(await n(`select count(*)::int n from avisos_envios`)).toBe(0);
    });
  });
});

describe('doble factor', () => {
  it('con un factor verificado no se ve nada hasta ingresar el código (aal2)', async () => {
    const uid = A.usuario;
    await como(db, uid, async () => expect(await n(`select count(*)::int n from empleados`)).toBeGreaterThan(0));
    await db.query(`insert into auth.mfa_factors (user_id, status) values ($1, 'unverified')`, [uid]);
    await como(db, uid, async () => expect(await n(`select count(*)::int n from empleados`)).toBeGreaterThan(0));
    await db.query(`update auth.mfa_factors set status = 'verified' where user_id = $1`, [uid]);
    await como(db, uid, async () => {
      expect(await n(`select count(*)::int n from empleados`)).toBe(0);
      expect((await db.query<{ ok: boolean }>(`select tiene_permiso('personal.ver') as ok`)).rows[0].ok).toBe(false);
    });
    await como(db, uid, async () => {
      expect(await n(`select count(*)::int n from empleados`)).toBeGreaterThan(0);
      expect(await n(`select count(*)::int n from usuarios_con_2fa()`)).toBe(1);
    }, 'aal2');
  });

  it('también protege el backoffice de la plataforma', async () => {
    const admin = await crearUsuario(db, 'soporte@jornix.test');
    await db.query('insert into plataforma_admins (user_id, nombre) values ($1, $2)', [admin, 'Soporte']);
    await db.query(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified')`, [admin]);
    await como(db, admin, async () => expect((await db.query<{ ok: boolean }>(`select es_plataforma_admin() as ok`)).rows[0].ok).toBe(false));
    await como(db, admin, async () => expect((await db.query<{ ok: boolean }>(`select es_plataforma_admin() as ok`)).rows[0].ok).toBe(true), 'aal2');
  });
});

describe('aviso de prueba', () => {
  it('cada usuario se manda hasta 3 por hora', async () => {
    const u = await crearUsuario(db, 'prueba@norte.test');
    const rol = (await db.query<{ id: string }>(`select id from roles where empresa_id = $1 and clave = 'direccion'`, [B.empresa])).rows[0].id;
    await db.query(`insert into perfiles (id, empresa_id, rol_id, nombre) values ($1, $2, $3, 'Prueba')`, [u, B.empresa, rol]);
    await como(db, u, async () => {
      for (let i = 0; i < 3; i++) await db.query(`select aviso_de_prueba()`);
      await expect(db.query(`select aviso_de_prueba()`)).rejects.toThrow(/3 avisos/);
    });
    expect(await n(`select count(*)::int n from notificaciones where perfil_id = $1 and tipo = 'prueba'`, [u])).toBe(3);
  });
});
