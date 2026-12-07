/**
 * Aislamiento entre empresas, suspensión y backoffice de la plataforma.
 * Corre las migraciones reales sobre PGlite con RLS (rol authenticated).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { cargarSeed, como, crearBase, crearEmpresa, crearUsuario, tablasConEmpresa, type Db } from './entorno';

let db: Db;
let A: { empresa: string; usuario: string };
let B: { empresa: string; usuario: string };
let admin: string;

const contar = async (sql: string, params: unknown[] = []) =>
  Number((await db.query<{ n: number }>(sql, params)).rows[0].n);

beforeAll(async () => {
  db = await crearBase();
  A = await crearEmpresa(db, 'Limpiezas del Sur', 'direccion@sur.test', 'LIMSUR');
  B = await crearEmpresa(db, 'Seguridad Norte', 'direccion@norte.test');
  await cargarSeed(db, 'Limpiezas del Sur');
  await cargarSeed(db, 'Seguridad Norte');
  admin = await crearUsuario(db, 'soporte@jornix.test');
  await db.query('insert into plataforma_admins (user_id, nombre) values ($1, $2)', [admin, 'Soporte']);
  await db.exec(`insert into storage.objects (bucket_id, name, owner) values
    ('evidencias', '${A.empresa}/selfies/a.jpg', '${A.usuario}'),
    ('evidencias', '${B.empresa}/selfies/b.jpg', '${B.usuario}')`);
}, 120_000);

describe('aislamiento entre empresas', () => {
  it('cada empresa tiene datos de demo propios', async () => {
    expect(await contar('select count(*)::int n from empleados where empresa_id = $1', [A.empresa])).toBeGreaterThan(0);
    expect(await contar('select count(*)::int n from empleados where empresa_id = $1', [B.empresa])).toBeGreaterThan(0);
  });

  it('ninguna tabla deja leer, editar ni borrar filas de otra empresa', async () => {
    const tablas = await tablasConEmpresa(db);
    expect(tablas.length).toBeGreaterThan(30);
    for (const [yo, otra] of [[A, B], [B, A]]) {
      await como(db, yo.usuario, async () => {
        for (const t of tablas) {
          const visibles = await contar(`select count(*)::int n from public.${t} where empresa_id = $1`, [otra.empresa]);
          expect(visibles, `${t}: lectura cruzada`).toBe(0);
          const editadas = await db.query(`update public.${t} set empresa_id = empresa_id where empresa_id = $1`, [otra.empresa]).catch(() => ({ affectedRows: 0 }));
          expect(editadas.affectedRows ?? 0, `${t}: edición cruzada`).toBe(0);
          const borradas = await db.query(`delete from public.${t} where empresa_id = $1`, [otra.empresa]).catch(() => ({ affectedRows: 0 }));
          expect(borradas.affectedRows ?? 0, `${t}: borrado cruzado`).toBe(0);
        }
        expect(await contar('select count(*)::int n from empresas where id = $1', [otra.empresa])).toBe(0);
      });
    }
    // Los datos siguen ahí
    expect(await contar('select count(*)::int n from empleados where empresa_id = $1', [B.empresa])).toBeGreaterThan(0);
  });

  it('la propia empresa sí ve sus datos', async () => {
    await como(db, A.usuario, async () => {
      expect(await contar('select count(*)::int n from empleados')).toBeGreaterThan(0);
      expect(await contar('select count(*)::int n from fichajes')).toBeGreaterThan(0);
    });
  });

  it('no se puede insertar en otra empresa', async () => {
    await como(db, A.usuario, async () => {
      await expect(db.query('insert into zonas (empresa_id, nombre) values ($1, $2)', [B.empresa, 'Intrusa'])).rejects.toThrow();
      await expect(db.query(`insert into feriados (empresa_id, fecha, nombre) values ($1, current_date, 'X')`, [B.empresa])).rejects.toThrow();
    });
  });

  it('las funciones no operan sobre registros de otra empresa', async () => {
    const pedido = (await db.query<{ id: string }>(`select id from pedidos where empresa_id = $1 and estado = 'pendiente' limit 1`, [B.empresa])).rows[0];
    expect(pedido).toBeTruthy();
    await como(db, A.usuario, async () => {
      await expect(db.query(`select resolver_pedido($1, false, '[]'::jsonb, 'x')`, [pedido.id])).rejects.toThrow();
    });
    expect((await db.query<{ estado: string }>('select estado from pedidos where id = $1', [pedido.id])).rows[0].estado).toBe('pendiente');
  });

  it('los archivos de otra empresa no se ven', async () => {
    await como(db, A.usuario, async () => {
      expect(await contar(`select count(*)::int n from storage.objects where name like $1`, [`${B.empresa}/%`])).toBe(0);
      expect(await contar(`select count(*)::int n from storage.objects where name like $1`, [`${A.empresa}/%`])).toBe(1);
    });
  });
});

describe('código de empresa', () => {
  it('se genera desde el nombre si no se indica', async () => {
    const r = await db.query<{ codigo: string }>('select codigo from empresas where id = $1', [B.empresa]);
    expect(r.rows[0].codigo).toBe('SEGURI');
  });

  it('no se repite', async () => {
    const otra = await crearEmpresa(db, 'Seguridad Norte', 'otra@norte.test');
    const r = await db.query<{ codigo: string }>('select codigo from empresas where id = $1', [otra.empresa]);
    expect(r.rows[0].codigo).toBe('SEGURI2');
    await expect(crearEmpresa(db, 'Copia', 'copia@x.test', 'limsur')).rejects.toThrow(/ya lo usa/);
  });
});

describe('suspensión', () => {
  it('la empresa no puede cambiar su estado ni su código', async () => {
    await como(db, A.usuario, async () => {
      await expect(db.query('update empresas set activa = false where id = $1', [A.empresa])).rejects.toThrow(/administración de Jornix/);
      await expect(db.query(`update empresas set codigo = 'OTRO' where id = $1`, [A.empresa])).rejects.toThrow(/administración de Jornix/);
      const r = await db.query(`update empresas set telefono = '1234' where id = $1`, [A.empresa]);
      expect(r.affectedRows).toBe(1);
    });
  });

  it('una empresa suspendida queda sin acceso y vuelve al reactivarla', async () => {
    await como(db, admin, () => db.query(`select plataforma_cambiar_estado($1, false, 'Falta de pago')`, [A.empresa]));
    await como(db, A.usuario, async () => {
      expect(await contar('select count(*)::int n from empleados')).toBe(0);
      expect((await db.query<{ ok: boolean }>(`select tiene_permiso('panel.ver') ok`)).rows[0].ok).toBe(false);
      expect((await db.query<{ e: string | null }>('select auth_empresa_id() e')).rows[0].e).toBeNull();
      const estado = (await db.query<{ activa: boolean; motivo: string }>('select * from estado_mi_empresa()')).rows[0];
      expect(estado).toMatchObject({ activa: false, motivo: 'Falta de pago' });
      await expect(db.query('insert into zonas (empresa_id, nombre) values ($1, $2)', [A.empresa, 'Z'])).rejects.toThrow();
    });
    // B sigue funcionando
    await como(db, B.usuario, async () => {
      expect(await contar('select count(*)::int n from empleados')).toBeGreaterThan(0);
    });
    await como(db, admin, () => db.query('select plataforma_cambiar_estado($1, true)', [A.empresa]));
    await como(db, A.usuario, async () => {
      expect(await contar('select count(*)::int n from empleados')).toBeGreaterThan(0);
    });
  });

  it('suspender exige motivo', async () => {
    await como(db, admin, async () => {
      await expect(db.query(`select plataforma_cambiar_estado($1, false, '  ')`, [A.empresa])).rejects.toThrow(/motivo/);
    });
  });

  it('los cambios de estado quedan en la auditoría de la empresa', async () => {
    expect(await contar(`select count(*)::int n from auditoria where empresa_id = $1 and tabla = 'empresas'`, [A.empresa])).toBeGreaterThan(0);
  });
});

describe('backoffice de la plataforma', () => {
  it('sólo los administradores de la plataforma listan empresas', async () => {
    await como(db, A.usuario, async () => {
      await expect(db.query('select * from plataforma_empresas()')).rejects.toThrow(/plataforma/);
      await expect(db.query('select plataforma_cambiar_estado($1, false, $2)', [B.empresa, 'x'])).rejects.toThrow(/plataforma/);
      expect((await db.query<{ ok: boolean }>('select es_plataforma_admin() ok')).rows[0].ok).toBe(false);
    });
    await como(db, admin, async () => {
      const r = await db.query<{ codigo: string; empleados_activos: number; fichajes_30d: number }>('select * from plataforma_empresas()');
      const sur = r.rows.find((x) => x.codigo === 'LIMSUR');
      expect(sur?.empleados_activos).toBeGreaterThan(0);
      expect(sur?.fichajes_30d).toBeGreaterThan(0);
    });
  });

  it('la tabla de administradores no se lee directamente', async () => {
    await como(db, A.usuario, async () => {
      await expect(db.query('select * from plataforma_admins')).rejects.toThrow();
    });
  });

  it('un administrador de la plataforma no ve datos de las empresas', async () => {
    await como(db, admin, async () => {
      expect(await contar('select count(*)::int n from empleados')).toBe(0);
      expect(await contar('select count(*)::int n from empresas')).toBe(0);
    });
  });
});
