import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FormAccion } from '@/components/FormAccion';
import { Encabezado } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { crearUsuarioPortal, guardarCliente } from '../actions';
import { FormSitio } from '../FormSitio';

export default async function Cliente({ params }: { params: Promise<{ id: string }> }) {
  await requirePermiso('clientes.gestionar');
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: c }, { data: sitios }, { data: zonas }, { data: usuarios }] = await Promise.all([
    supabase.from('clientes').select('*').eq('id', id).maybeSingle(),
    supabase.from('sitios').select('id, codigo, nombre, direccion, radio_m, activo').eq('cliente_id', id).order('nombre'),
    supabase.from('zonas').select('id, nombre').order('nombre'),
    supabase.from('perfiles').select('id, nombre, email, activo').eq('cliente_id', id),
  ]);
  if (!c) notFound();
  return (
    <div className="space-y-6">
      <Encabezado titulo={c.nombre} descripcion={`${sitios?.length ?? 0} sitios`} />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card"><h2 className="mb-3">Datos</h2>
          <FormAccion accion={guardarCliente} className="grid grid-cols-2 gap-3" boton="Guardar">
            <input type="hidden" name="id" value={id} />
            <div className="col-span-2"><label>Nombre</label><input name="nombre" defaultValue={c.nombre} required className="input" /></div>
            <div><label>CUIT</label><input name="cuit" defaultValue={c.cuit ?? ''} className="input" /></div>
            <div><label>Contacto</label><input name="contacto" defaultValue={c.contacto ?? ''} className="input" /></div>
            <div><label>Email</label><input name="email" defaultValue={c.email ?? ''} className="input" /></div>
            <div><label>Teléfono</label><input name="telefono" defaultValue={c.telefono ?? ''} className="input" /></div>
            <div className="col-span-2"><label>Dirección</label><input name="direccion" defaultValue={c.direccion ?? ''} className="input" /></div>
            <div className="col-span-2"><label>Notas</label><textarea name="notas" defaultValue={c.notas ?? ''} className="input" /></div>
          </FormAccion>
        </div>
        <div className="space-y-4">
          <div className="card"><h2 className="mb-2">Sitios</h2>
            <ul className="space-y-1">{(sitios ?? []).map((s) => <li key={s.id}><Link className="text-marca-600" href={`/panel/clientes/sitio/${s.id}`}>⌂ {s.nombre}</Link> <span className="font-mono text-xs text-zinc-500">{s.codigo}</span> <span className="muted">· {s.direccion} · {s.radio_m} m{s.activo ? '' : ' · inactivo'}</span></li>)}</ul>
          </div>
          <div className="card"><h2 className="mb-2">Acceso al portal de cliente</h2>
            <ul className="mb-3 text-sm">{(usuarios ?? []).map((u) => <li key={u.id}>{u.nombre} · {u.email}</li>)}{!usuarios?.length && <li className="muted">Sin usuarios.</li>}</ul>
            <FormAccion accion={crearUsuarioPortal} className="grid grid-cols-3 gap-2" boton="Crear usuario" resetear>
              <input type="hidden" name="cliente_id" value={id} />
              <input name="nombre" placeholder="Nombre" className="input" /><input name="email" type="email" placeholder="Email" required className="input" /><input name="password" type="password" placeholder="Contraseña" required minLength={8} className="input" />
            </FormAccion>
          </div>
        </div>
      </div>
      <div id="nuevo-sitio" className="card"><h2 className="mb-3">Nuevo sitio</h2><FormSitio clienteId={id} zonas={zonas ?? []} /></div>
    </div>
  );
}
