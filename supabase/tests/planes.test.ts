/**
 * Planes, límites, vencimientos, pagos y logos (migración 0017) sobre PGlite con RLS.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { como, crearBase, crearEmpresa, crearUsuario, type Db } from './entorno';

let db: Db;
let A: { empresa: string; usuario: string };
let B: { empresa: string; usuario: string };
let admin: string;
let zonaA: string;

const uno = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
const empleado = (emp: string, zona: string, legajo: string) =>
  db.query(`insert into empleados (empresa_id, legajo, nombre, apellido, zona_id) values ($1, $2, 'N', 'A', $3)`, [emp, legajo, zona]);

beforeAll(async () => {
  db = await crearBase();
  A = await crearEmpresa(db, 'Limpiezas del Sur', 'dir@sur.test', 'LIMSUR');
  B = await crearEmpresa(db, 'Seguridad Norte', 'dir@norte.test');
  admin = await crearUsuario(db, 'soporte@jornix.test');
  await db.query('insert into plataforma_admins (user_id, nombre) values ($1, $2)', [admin, 'Soporte']);
  zonaA = (await uno<{ id: string }>('select id from zonas where empresa_id = $1', [A.empresa])).id;
}, 120_000);

describe('planes', () => {
  it('sin plan explícito la empresa queda sin límites ni vencimiento', async () => {
    const e = await uno<{ plan: string; vence_el: string | null }>('select plan, vence_el from empresas where id = $1', [A.empresa]);
    expect(e).toMatchObject({ plan: 'empresa', vence_el: null });
  });

  it('el alta con plan de prueba vence a los 14 días', async () => {
    const uid = await crearUsuario(db, 'dir@prueba.test');
    const r = await uno<{ id: string }>(`select crear_empresa('Prueba SA', $1, 'Dir', 'dir@prueba.test', null, 'prueba') id`, [uid]);
    const e = await uno<{ plan: string; dias: number }>('select plan, vence_el - current_date as dias from empresas where id = $1', [r.id]);
    expect(e).toMatchObject({ plan: 'prueba', dias: 14 });
  });

  it('la empresa no puede cambiarse el plan ni el vencimiento', async () => {
    await como(db, A.usuario, async () => {
      await expect(db.query(`update empresas set plan = 'prueba' where id = $1`, [A.empresa])).rejects.toThrow(/administración de Jornix/);
      await expect(db.query(`update empresas set vence_el = '2099-01-01' where id = $1`, [A.empresa])).rejects.toThrow(/administración de Jornix/);
      await expect(db.query(`insert into planes (clave, nombre) values ('gratis', 'Gratis')`)).rejects.toThrow();
      await expect(db.query(`update planes set max_empleados = null`)).rejects.toThrow();
    });
  });

  it('el límite de empleados se controla en la base, para cualquier rol', async () => {
    await db.query(`insert into planes (clave, nombre, max_empleados, max_sitios, max_usuarios) values ('mini', 'Mini', 2, 1, 1)`);
    await como(db, admin, () => db.query(`select plataforma_cambiar_plan($1, 'mini')`, [A.empresa]));
    await como(db, A.usuario, async () => {
      await empleado(A.empresa, zonaA, 'L1');
      await empleado(A.empresa, zonaA, 'L2');
      await expect(empleado(A.empresa, zonaA, 'L3')).rejects.toThrow(/Mini permite hasta 2 empleados activos/);
      // Dar de baja libera el lugar; reactivar vuelve a controlar
      await db.query(`update empleados set estado = 'baja' where legajo = 'L2' and empresa_id = $1`, [A.empresa]);
      await empleado(A.empresa, zonaA, 'L3');
      await expect(db.query(`update empleados set estado = 'activo' where legajo = 'L2' and empresa_id = $1`, [A.empresa])).rejects.toThrow(/permite hasta 2/);
    });
    // También como superusuario / service role
    await expect(empleado(A.empresa, zonaA, 'L4')).rejects.toThrow(/permite hasta 2/);
    // La otra empresa no se ve afectada
    const zonaB = (await uno<{ id: string }>('select id from zonas where empresa_id = $1', [B.empresa])).id;
    for (const l of ['B1', 'B2', 'B3']) await empleado(B.empresa, zonaB, l);
  });

  it('el límite de usuarios de oficina cuenta sólo los perfiles de panel activos', async () => {
    const rol = await uno<{ id: string }>(`select id from roles where empresa_id = $1 and clave = 'operaciones'`, [A.empresa]);
    const u = await crearUsuario(db, 'ops@sur.test');
    await expect(db.query(`insert into perfiles (id, empresa_id, rol_id, nombre) values ($1, $2, $3, 'Ops')`, [u, A.empresa, rol.id]))
      .rejects.toThrow(/1 usuarios de oficina/);
    const campo = await uno<{ id: string }>(`select id from roles where empresa_id = $1 and clave = 'operario'`, [A.empresa]);
    await db.query(`insert into perfiles (id, empresa_id, rol_id, nombre) values ($1, $2, $3, 'Op')`, [u, A.empresa, campo.id]);
    await expect(db.query('update perfiles set rol_id = $1 where id = $2', [rol.id, u])).rejects.toThrow(/usuarios de oficina/);
  });

  it('mi_plan devuelve el uso de la propia empresa', async () => {
    await como(db, A.usuario, async () => {
      const p = await uno<{ plan: string; max_empleados: number; uso_empleados: number; uso_usuarios: number }>('select * from mi_plan()');
      expect(p).toMatchObject({ plan: 'mini', max_empleados: 2, uso_empleados: 2, uso_usuarios: 1 });
    });
    await como(db, admin, () => db.query(`select plataforma_cambiar_plan($1, 'empresa')`, [A.empresa]));
  });
});

describe('vencimientos y pagos', () => {
  it('avisa antes de vencer y suspende pasada la gracia', async () => {
    await como(db, admin, () => db.query(`select plataforma_cambiar_plan($1, 'basico', current_date + 7)`, [B.empresa]));
    await db.query('select revisar_vencimientos()');
    const aviso = await uno<{ n: number }>(`select count(*)::int n from notificaciones where empresa_id = $1 and tipo = 'plan'`, [B.empresa]);
    expect(aviso.n).toBe(1);
    // Dentro de la gracia (7 días del plan básico) sigue activa
    expect(await db.query('select revisar_vencimientos(current_date + 14)').then((r) => (r.rows[0] as { revisar_vencimientos: number }).revisar_vencimientos)).toBe(0);
    await db.query('select revisar_vencimientos(current_date + 15)');
    const e = await uno<{ activa: boolean; suspendida_auto: boolean; suspendida_motivo: string }>('select activa, suspendida_auto, suspendida_motivo from empresas where id = $1', [B.empresa]);
    expect(e).toMatchObject({ activa: false, suspendida_auto: true, suspendida_motivo: 'Venció el plan sin registrar el pago' });
    await como(db, B.usuario, async () => {
      expect((await uno<{ e: string | null }>('select auth_empresa_id() e')).e).toBeNull();
    });
  });

  it('registrar el pago extiende el vencimiento y reactiva la suspensión automática', async () => {
    await como(db, admin, () => db.query(`select plataforma_registrar_pago($1, 50, 'usd', current_date + 30, 'Transferencia')`, [B.empresa]));
    const e = await uno<{ activa: boolean; dias: number; suspendida_auto: boolean }>('select activa, vence_el - current_date dias, suspendida_auto from empresas where id = $1', [B.empresa]);
    expect(e).toMatchObject({ activa: true, dias: 30, suspendida_auto: false });
    await como(db, B.usuario, async () => {
      const pagos = await db.query<{ moneda: string; plan: string }>('select moneda, plan from pagos_empresa');
      expect(pagos.rows).toEqual([{ moneda: 'USD', plan: 'basico' }]);
      await expect(db.query(`insert into pagos_empresa (empresa_id, monto, cubre_hasta) values ($1, 1, '2099-01-01')`, [B.empresa])).rejects.toThrow();
    });
    await como(db, A.usuario, async () => {
      expect((await db.query('select * from pagos_empresa')).rows).toHaveLength(0);
    });
  });

  it('un pago no levanta una suspensión manual', async () => {
    await como(db, admin, async () => {
      await db.query(`select plataforma_cambiar_estado($1, false, 'Uso indebido')`, [B.empresa]);
      await db.query(`select plataforma_registrar_pago($1, 50, 'USD', current_date + 60)`, [B.empresa]);
    });
    expect((await uno<{ activa: boolean }>('select activa from empresas where id = $1', [B.empresa])).activa).toBe(false);
    await como(db, admin, () => db.query('select plataforma_cambiar_estado($1, true)', [B.empresa]));
  });

  it('sólo la plataforma registra pagos y cambia planes', async () => {
    await como(db, A.usuario, async () => {
      await expect(db.query(`select plataforma_registrar_pago($1, 0, 'USD', current_date + 365)`, [A.empresa])).rejects.toThrow(/plataforma/);
      await expect(db.query(`select plataforma_cambiar_plan($1, 'empresa')`, [A.empresa])).rejects.toThrow(/plataforma/);
      await expect(db.query(`select plataforma_guardar_plan('x', 'X', null, 0, 'USD', null, null, null, null, 7, 0, true)`)).rejects.toThrow(/plataforma/);
      await expect(db.query('select revisar_vencimientos()')).rejects.toThrow();
    });
  });

  it('el backoffice lista plan y vencimiento', async () => {
    await como(db, admin, async () => {
      const r = await db.query<{ codigo: string; plan_nombre: string; vence_el: string | null }>('select codigo, plan_nombre, vence_el from plataforma_empresas()');
      expect(r.rows.find((x) => x.codigo === 'SEGURI')?.plan_nombre).toBe('Básico');
      const pagos = await db.query('select * from plataforma_pagos($1)', [B.empresa]);
      expect(pagos.rows).toHaveLength(2);
    });
  });
});

describe('logo y login por subdominio', () => {
  it('empresa_publica da nombre y logo de empresas activas, también sin sesión', async () => {
    await db.exec('set role anon');
    try {
      const r = await db.query<{ nombre: string }>(`select nombre from empresa_publica(' limsur ')`);
      expect(r.rows).toEqual([{ nombre: 'Limpiezas del Sur' }]);
    } finally {
      await db.exec('reset role');
    }
  });

  it('cada empresa sube su logo sólo en su carpeta', async () => {
    await como(db, A.usuario, async () => {
      await db.query(`insert into storage.objects (bucket_id, name) values ('logos', $1)`, [`${A.empresa}/logo-1.png`]);
      await expect(db.query(`insert into storage.objects (bucket_id, name) values ('logos', $1)`, [`${B.empresa}/logo.png`])).rejects.toThrow();
      await db.query('update empresas set logo_path = $1 where id = $2', [`${A.empresa}/logo-1.png`, A.empresa]);
      await expect(db.query('update empresas set logo_path = $1 where id = $2', [`${B.empresa}/logo.png`, A.empresa])).rejects.toThrow(/Logo inválido/);
    });
  });
});
