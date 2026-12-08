import { LogoEmpresa } from '@/components/Logo';
import { notFound } from 'next/navigation';
import QRCode from 'qrcode';
import { FormAccion } from '@/components/FormAccion';
import { HistorialPedidos } from '@/components/HistorialPedidos';
import { Imprimir } from '@/components/Imprimir';
import { Badge, Encabezado } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { fechaHora, numero } from '@/lib/formato';
import { createClient } from '@/lib/supabase/server';
import { guardarContratado, regenerarQr } from '../../actions';
import { FormSitio } from '../../FormSitio';

export default async function Sitio({ params }: { params: Promise<{ id: string }> }) {
  const perfil = await requirePermiso('clientes.gestionar');
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: s }, { data: zonas }, { data: materiales }, { data: cve }, { data: novedades }] = await Promise.all([
    supabase.from('sitios').select('*, clientes(nombre)').eq('id', id).maybeSingle(),
    supabase.from('zonas').select('id, nombre').order('nombre'),
    supabase.from('materiales').select('id, nombre, unidad').eq('activo', true).order('nombre'),
    supabase.rpc('contratado_vs_entregado', { p_sitio: id }),
    supabase.from('novedades').select('*, perfiles(nombre)').eq('sitio_id', id).order('created_at', { ascending: false }).limit(20),
  ]);
  if (!s) notFound();
  const url = `${process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000'}/r/${s.qr_token}`;
  const qr = await QRCode.toDataURL(url, { width: 512, margin: 1 });

  return (
    <div className="space-y-6">
      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
      <Encabezado titulo={s.nombre} descripcion={`${s.codigo} · ${(s.clientes as any)?.nombre ?? 'Sitio propio'} · ${s.zona_horaria}`} />
      <div className="no-print card"><h2 className="mb-3">Geocerca y datos</h2><FormSitio s={s} zonas={zonas ?? []} /></div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card text-center">
          <h2 className="no-print mb-2 text-left">QR del sitio: fichaje y reclamos</h2>
          <div className="print-area mx-auto max-w-xs">
            <LogoEmpresa path={perfil.empresa.logo_path} nombre={perfil.empresa.nombre} className="mx-auto mb-1 h-10 max-w-40 object-center" />
            <div className="text-lg font-semibold">{perfil.empresa.nombre}</div>
            <div className="text-sm">¿Algo no está bien en <strong>{s.nombre}</strong>?</div>
            <img src={qr} alt="QR" className="mx-auto my-3 w-56" />
            <div className="text-sm">Escaneá y contanos. Sin app ni contraseña.</div>
            <div className="mt-2 border-t pt-2 text-xs font-medium">Personal: escaneá para marcar entrada y salida</div>
            <div className="mt-2 font-mono text-sm font-semibold tracking-widest">{s.codigo}</div>
            <div className="muted mt-1 break-all text-[10px]">{url}</div>
          </div>
          <div className="no-print mt-3 flex justify-center gap-2">
            <Imprimir etiqueta="Imprimir QR" />
            <FormAccion accion={regenerarQr} boton="Regenerar" botonClase="btn-secundario" className="" confirmar="El QR impreso actual dejará de funcionar. ¿Continuar?"><input type="hidden" name="id" value={id} /></FormAccion>
          </div>
        </div>

        <div className="no-print card">
          <h2 className="mb-1">Contratado vs. entregado (este mes)</h2>
          <p className="muted mb-3">Lo pactado con el cliente por mes contra lo que salió realmente.</p>
          <table><thead><tr><th>Material</th><th className="text-right">Entregado / contratado</th><th className="text-right">%</th></tr></thead><tbody>
            {(cve ?? []).map((x: { material_id: string; material: string; unidad: string; contratado: number; entregado: number; porcentaje: number | null }) => (
              <tr key={x.material_id}><td>{x.material}</td><td className="text-right tabular-nums">{numero(x.entregado, 2)} de {numero(x.contratado, 2)} {x.unidad}</td>
                <td className="text-right"><Badge tono={(x.porcentaje ?? 0) > 100 ? 'rojo' : (x.porcentaje ?? 0) > 80 ? 'ambar' : 'verde'}>{x.porcentaje ?? 0}%</Badge></td></tr>
            ))}
          </tbody></table>
          <FormAccion accion={guardarContratado} className="mt-3 flex gap-2" boton="Guardar" botonClase="btn-secundario" resetear>
            <input type="hidden" name="sitio_id" value={id} />
            <select name="material_id" className="input">{(materiales ?? []).map((m) => <option key={m.id} value={m.id}>{m.nombre} ({m.unidad})</option>)}</select>
            <input name="cantidad_mensual" type="number" step="any" min={0} placeholder="Por mes (0 = quitar)" className="input w-40" />
          </FormAccion>
        </div>
      </div>

      <div className="no-print"><HistorialPedidos perfil={perfil} sitioId={id} /></div>

      <div className="no-print card"><h2 className="mb-2">Novedades del sitio (bitácora)</h2>
        {(novedades ?? []).length === 0 ? <p className="muted">Sin novedades.</p> : (
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          <ul className="space-y-2 text-sm">{novedades!.map((n) => <li key={n.id}><span className="muted">{fechaHora(n.created_at, s.zona_horaria)} · {(n.perfiles as any)?.nombre}:</span> {n.texto}</li>)}</ul>
        )}
      </div>
    </div>
  );
}
