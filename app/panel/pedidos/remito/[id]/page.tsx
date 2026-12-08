import { LogoEmpresa } from '@/components/Logo';
import { notFound } from 'next/navigation';
import { Imprimir } from '@/components/Imprimir';
import { requirePermiso } from '@/lib/auth';
import { fechaHora, numero } from '@/lib/formato';
import { urlsFirmadas } from '@/lib/storage';
import { createClient } from '@/lib/supabase/server';

export default async function Remito({ params }: { params: Promise<{ id: string }> }) {
  const perfil = await requirePermiso('pedidos.ver', 'pedidos.entregar');
  const { id } = await params;
  const supabase = await createClient();
  const { data: e } = await supabase.from('entregas')
    .select('*, depositos(nombre), pedidos(numero, sitios(nombre, direccion, clientes(nombre))), entrega_items(cantidad, materiales(codigo, nombre, unidad))')
    .eq('id', id).maybeSingle();
  if (!e) notFound();
  const firmas = await urlsFirmadas([e.firma_path]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const p = e.pedidos as any;
  return (
    <div className="mx-auto max-w-3xl">
      <div className="no-print mb-4 flex justify-end"><Imprimir /></div>
      <div className="card space-y-6 p-8">
        <div className="flex justify-between border-b pb-4">
          <div><LogoEmpresa path={perfil.empresa.logo_path} nombre={perfil.empresa.nombre} className="mb-2 h-12 max-w-48" /><div className="text-xl font-bold">{perfil.empresa.nombre}</div><div className="muted">Remito de entrega de materiales</div></div>
          <div className="text-right"><div className="text-2xl font-semibold">N° {String(e.numero).padStart(6, '0')}</div><div className="muted">{fechaHora(e.created_at, perfil.empresa.zona_horaria)}</div></div>
        </div>
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div><div className="muted">Sitio</div>{p?.sitios?.nombre}<div className="muted">{p?.sitios?.direccion}</div></div>
          {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
          <div><div className="muted">Cliente</div>{p?.sitios?.clientes?.nombre ?? '—'}<div className="muted">Pedido #{p?.numero} · Depósito {(e.depositos as any)?.nombre}</div></div>
        </div>
        <table><thead><tr><th>Código</th><th>Material</th><th className="text-right">Cantidad</th></tr></thead><tbody>
          {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
          {(e.entrega_items ?? []).map((i: any, k: number) => <tr key={k}><td>{i.materiales?.codigo}</td><td>{i.materiales?.nombre}</td><td className="text-right">{numero(i.cantidad, 2)} {i.materiales?.unidad}</td></tr>)}
        </tbody></table>
        <div className="flex items-end justify-between pt-8">
          <div className="text-sm"><div className="muted">Recibió</div><div className="font-medium">{e.recibe_nombre}</div></div>
          {e.firma_path && firmas[e.firma_path] && <img src={firmas[e.firma_path]} alt="Firma" className="h-24 border-b" />}
        </div>
      </div>
    </div>
  );
}
