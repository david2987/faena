import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MODULOS, PERMISOS, ROLES_POR_DEFECTO, TODOS_LOS_PERMISOS, permisosPorModulo } from './permisos';

describe('permisos y roles', () => {
  it('39 permisos en 13 módulos', () => {
    expect(TODOS_LOS_PERMISOS).toHaveLength(39);
    expect(MODULOS).toHaveLength(13);
    for (const m of MODULOS) expect(permisosPorModulo()[m].length).toBeGreaterThan(0);
  });

  it('10 roles de fábrica con permisos existentes', () => {
    expect(ROLES_POR_DEFECTO).toHaveLength(10);
    for (const r of ROLES_POR_DEFECTO) for (const p of r.permisos) expect(PERMISOS).toHaveProperty(p);
    expect(ROLES_POR_DEFECTO.find((r) => r.clave === 'direccion')?.permisos).toHaveLength(39);
  });

  it('la migración SQL está sincronizada con el catálogo', () => {
    const sql = readFileSync('supabase/migrations/0009_permisos.sql', 'utf8') + readFileSync('supabase/migrations/0015_recibos.sql', 'utf8');
    for (const p of TODOS_LOS_PERMISOS) expect(sql).toContain(`'${p}'`);
    // la última versión de crear_roles_por_defecto() está en 0019
    const roles = readFileSync('supabase/migrations/0019_pedidos_reparto.sql', 'utf8');
    for (const r of ROLES_POR_DEFECTO) {
      expect(roles).toContain(`('${r.clave}'`);
      if (r.clave !== 'direccion') for (const p of r.permisos) expect(roles).toContain(`'${p}'`);
    }
  });
});
