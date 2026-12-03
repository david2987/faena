import Link from 'next/link';
import { FormAccion } from '@/components/FormAccion';
import { Encabezado, Vacio } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { guardarCliente } from './actions';

export const metadata = { title: 'Clientes y sitios' };

export default async function Clientes() {
  await requirePermiso('clientes.gestionar');
  const supabase = await createClient();
  const [{ data: clientes }, { data: sinCliente }] = await Promise.all([
    supabase.from('clientes').select('*, sitios(id, nombre, activo)').order('nombre'),
    supabase.from('sitios').select('id, nombre').is('cliente_id', null).order('nombre'),
  ]);
  return (
    <div>
      <Encabezado titulo="Clientes y sitios" descripcion="Cada cliente con sus sitios, geocercas, zona horaria y QR de reclamos." />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          {(clientes ?? []).length === 0 && <Vacio>Todavía no hay clientes.</Vacio>}
          {(clientes ?? []).map((c) => (
            <div key={c.id} className="card">
              <div className="flex items-center justify-between"><Link href={`/panel/clientes/${c.id}`} className="font-medium text-marca-600">{c.nombre}</Link><span className="muted">{c.contacto} {c.telefono}</span></div>
              <div className="mt-2 flex flex-wrap gap-2">
                {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                {(c.sitios as any[]).map((s) => <Link key={s.id} href={`/panel/clientes/sitio/${s.id}`} className={`rounded-lg border border-zinc-200 px-2 py-1 text-sm hover:border-marca-500 dark:border-zinc-700 ${s.activo ? '' : 'opacity-50'}`}>⌂ {s.nombre}</Link>)}
                <Link href={`/panel/clientes/${c.id}#nuevo-sitio`} className="rounded-lg border border-dashed border-zinc-300 px-2 py-1 text-sm text-zinc-500">+ sitio</Link>
              </div>
            </div>
          ))}
          {(sinCliente ?? []).length > 0 && (
            <div className="card"><div className="muted mb-2">Sitios propios (sin cliente)</div>
              <div className="flex flex-wrap gap-2">{sinCliente!.map((s) => <Link key={s.id} href={`/panel/clientes/sitio/${s.id}`} className="rounded-lg border px-2 py-1 text-sm">⌂ {s.nombre}</Link>)}</div></div>
          )}
        </div>
        <div className="card h-fit"><h2 className="mb-3">Nuevo cliente</h2>
          <FormAccion accion={guardarCliente} boton="Crear cliente">
            <div><label>Razón social / nombre</label><input name="nombre" required className="input" /></div>
            <div><label>CUIT</label><input name="cuit" className="input" /></div>
            <div><label>Contacto</label><input name="contacto" className="input" /></div>
            <div><label>Email</label><input name="email" type="email" className="input" /></div>
            <div><label>Teléfono</label><input name="telefono" className="input" /></div>
          </FormAccion>
        </div>
      </div>
    </div>
  );
}
