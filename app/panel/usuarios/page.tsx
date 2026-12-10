import { FormAccion } from '@/components/FormAccion';
import { Badge, Encabezado, Pestanas } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { q } from '@/lib/consultas';
import { MODULOS, NOMBRE_MODULO, PERMISOS, permisosPorModulo } from '@/lib/domain/permisos';
import { createClient } from '@/lib/supabase/server';
import { actualizarUsuario, quitarDobleFactor, crearRol, crearUsuarioOficina, guardarPermisosRol } from './actions';

export const metadata = { title: 'Usuarios y roles' };

export default async function Usuarios({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requirePermiso('usuarios.gestionar');
  const sp = await searchParams;
  const vista = q(sp, 'vista') ?? 'usuarios';
  const supabase = await createClient();
  const [{ data: usuarios }, { data: roles }, { data: zonas }, { data: con2fa }] = await Promise.all([
    supabase.from('perfiles').select('*, roles(id, nombre, superficie, alcance), perfil_zonas(zona_id)').order('nombre'),
    supabase.from('roles').select('*, rol_permisos(permiso)').order('superficie').order('nombre'),
    supabase.from('zonas').select('id, nombre').order('nombre'),
    supabase.rpc('usuarios_con_2fa'),
  ]);
  const tiene2fa = new Set(((con2fa ?? []) as { perfil_id: string }[]).map((x) => x.perfil_id));
  const porModulo = permisosPorModulo();
  return (
    <div>
      <Encabezado titulo="Usuarios, roles y alcance" descripcion="39 permisos en 13 módulos, asignables por rol sin tocar código." />
      <Pestanas activa={vista} items={[{ clave: 'usuarios', label: 'Usuarios', href: '/panel/usuarios' }, { clave: 'roles', label: 'Roles y permisos', href: '/panel/usuarios?vista=roles' }]} />
      {vista === 'usuarios' ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="tabla-wrap lg:col-span-2"><table>
            <thead><tr><th>Usuario</th><th>Rol, zonas y acceso</th></tr></thead>
            <tbody>{(usuarios ?? []).map((u) => {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const rol = u.roles as any; const zs = new Set((u.perfil_zonas ?? []).map((z: { zona_id: string }) => z.zona_id));
              return (
                <tr key={u.id} className={u.activo ? '' : 'opacity-50'}>
                  <td><div className="font-medium">{u.nombre}</div><div className="muted text-xs">{u.email?.endsWith('@campo.jornix.app') ? `celular ${u.telefono}` : u.email}</div><Badge tono={rol?.superficie === 'campo' ? 'azul' : rol?.superficie === 'portal' ? 'violeta' : 'gris'}>{rol?.superficie}</Badge>
                    {tiene2fa.has(u.id) && (
                      <span className="ml-1 inline-flex items-center gap-1">
                        <Badge tono="verde">doble factor</Badge>
                        <FormAccion accion={quitarDobleFactor} boton="Quitar" botonClase="enlace text-xs" className="inline" confirmar={`¿Quitar el doble factor de ${u.nombre}? Usalo sólo si perdió el celular.`}>
                          <input type="hidden" name="id" value={u.id} />
                        </FormAccion>
                      </span>
                    )}</td>
                  <td>
                    <FormAccion accion={actualizarUsuario} className="flex flex-wrap items-center gap-2" boton="Guardar" botonClase="btn-secundario btn-chico">
                      <input type="hidden" name="id" value={u.id} />
                      <select name="rol_id" defaultValue={rol?.id} className="input w-48">{(roles ?? []).filter((r) => !rol?.superficie || r.superficie === rol.superficie).map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}</select>
                      <label className="flex items-center gap-1 font-normal"><input type="checkbox" name="activo" defaultChecked={u.activo} /> Activo</label>
                      {rol?.alcance === 'zona' && <span className="flex flex-wrap gap-2">{(zonas ?? []).map((z) => <label key={z.id} className="flex items-center gap-1 text-xs font-normal"><input type="checkbox" name="zonas" value={z.id} defaultChecked={zs.has(z.id)} />{z.nombre}</label>)}</span>}
                    </FormAccion>
                  </td>
                </tr>
              );
            })}</tbody>
          </table></div>
          <div className="card h-fit"><h2 className="mb-3">Nuevo usuario de oficina</h2>
            <FormAccion accion={crearUsuarioOficina} boton="Crear" resetear>
              <div><label>Nombre</label><input name="nombre" required className="input" /></div>
              <div><label>Email</label><input name="email" type="email" required className="input" /></div>
              <div><label>Contraseña inicial</label><input name="password" type="password" minLength={8} required className="input" /></div>
              <div><label>Rol</label><select name="rol_id" className="input">{(roles ?? []).filter((r) => r.superficie === 'panel').map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}</select></div>
            </FormAccion>
            <p className="muted mt-3 text-xs">El personal de campo recibe acceso desde su legajo (celular + PIN). Los clientes, desde su ficha.</p>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {(roles ?? []).map((r) => {
            const tiene = new Set((r.rol_permisos ?? []).map((x: { permiso: string }) => x.permiso));
            return (
              <details key={r.id} className="card">
                <summary className="flex cursor-pointer items-center justify-between"><span><strong>{r.nombre}</strong> <span className="muted">· {r.superficie} · alcance {r.alcance}</span></span><Badge>{tiene.size} permisos</Badge></summary>
                <FormAccion accion={guardarPermisosRol} className="mt-3 space-y-3" boton="Guardar permisos">
                  <input type="hidden" name="rol_id" value={r.id} />
                  <div className="grid gap-3 md:grid-cols-3">
                    {MODULOS.map((mod) => (
                      <fieldset key={mod} className="rounded-lg border border-zinc-200 p-2 dark:border-zinc-800">
                        <legend className="px-1 text-xs font-semibold uppercase text-zinc-500">{NOMBRE_MODULO[mod]}</legend>
                        {porModulo[mod].map((p) => <label key={p} className="flex items-center gap-2 text-sm font-normal" title={p}><input type="checkbox" name="permisos" value={p} defaultChecked={tiene.has(p)} />{PERMISOS[p].descripcion}</label>)}
                      </fieldset>
                    ))}
                  </div>
                </FormAccion>
              </details>
            );
          })}
          <div className="card max-w-xl"><h2 className="mb-3">Nuevo rol</h2>
            <FormAccion accion={crearRol} className="grid grid-cols-3 gap-3" boton="Crear rol" resetear>
              <div><label>Nombre</label><input name="nombre" required className="input" /></div>
              <div><label>Dónde</label><select name="superficie" className="input"><option value="panel">Panel</option><option value="campo">Campo</option><option value="portal">Portal</option></select></div>
              <div><label>Alcance</label><select name="alcance" className="input"><option value="empresa">Toda la empresa</option><option value="zona">Sus zonas</option><option value="propio">Sólo lo propio</option></select></div>
            </FormAccion>
          </div>
        </div>
      )}
    </div>
  );
}
