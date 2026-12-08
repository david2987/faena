import { AlertTriangle, Camera, Fingerprint, MapPin, MessageSquareWarning, PackageCheck, QrCode } from 'lucide-react';
import Link from 'next/link';
import { Fichar, type Sitio } from '@/app/campo/(app)/Fichar';
import { SyncCola } from '@/app/campo/(app)/SyncCola';
import { FormAccion } from '@/components/FormAccion';
import { Isotipo } from '@/components/Logo';
import { getPerfil } from '@/lib/auth';
import { modoSelfie } from '@/lib/domain/fichaje';
import { hora } from '@/lib/formato';
import { createClient } from '@/lib/supabase/server';
import { enviarReclamoQR } from './actions';

export const metadata = { title: 'Reportar un problema', robots: { index: false } };

/**
 * QR único pegado en el sitio:
 *  - personal de campo con sesión → marcar entrada/salida en ESE sitio (QR + GPS + selfie al entrar);
 *  - cualquier otra persona → formulario público de reclamos, sin instalar nada.
 */
export default async function QRSitio({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ reclamo?: string }> }) {
  const { token } = await params;
  const { reclamo } = await searchParams;
  const supabase = await createClient();
  const perfil = await getPerfil();
  if (perfil?.empleado_id && perfil.permisos.has('fichaje.marcar') && !reclamo) {
    const { data: s } = await supabase.from('sitios').select('id, codigo, nombre, lat, lng, radio_m, poligono').eq('qr_token', token).eq('activo', true).maybeSingle();
    if (s) return <FicharEnSitio token={token} sitio={s as Sitio} empleadoId={perfil.empleado_id} perfil={perfil} />;
  }
  const { data } = await supabase.rpc('sitio_por_qr', { p_token: token });
  const sitio = (data as { sitio: string; empresa: string; codigo: string }[] | null)?.[0];
  if (!sitio) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-50 p-6 dark:bg-zinc-950">
        <div className="card max-w-sm text-center">
          <span className="mx-auto grid size-12 place-items-center rounded-full bg-amber-50 text-amber-600 dark:bg-amber-400/10 dark:text-amber-300"><QrCode className="size-6" /></span>
          <h1 className="mt-4 text-lg">Código no válido</h1>
          <p className="muted mt-1 text-sm">Este código QR no es válido o el sitio ya no está activo.</p>
        </div>
      </main>
    );
  }
  return (
    <main className="min-h-screen bg-zinc-50 dark:bg-zinc-950">
      <header className="relative isolate overflow-hidden bg-zinc-950 px-5 pb-16 pt-8 text-white">
        <div className="fondo-malla absolute inset-0 -z-10" />
        <div className="mx-auto max-w-md">
          <div className="eyebrow text-marca-300">{sitio.empresa}</div>
          <h1 className="mt-2 text-3xl text-white">¿Algo no está bien?</h1>
          <p className="mt-2 flex items-center gap-1.5 text-sm text-zinc-400"><MapPin className="size-4 text-marca-400" />{sitio.sitio}<span className="font-mono text-xs text-zinc-500">· {sitio.codigo}</span></p>
          <p className="mt-1 text-sm text-zinc-400">Contanos y lo resolvemos. No hace falta instalar nada.</p>
        </div>
      </header>
      <div className="mx-auto -mt-10 max-w-md space-y-4 px-4 pb-10">
        <FormAccion accion={enviarReclamoQR} boton="Enviar reporte" botonClase="btn-primario w-full py-3" resetear className="card space-y-4 shadow-flotante">
          <input type="hidden" name="token" value={token} />
          <div><label htmlFor="descripcion">¿Qué pasó?</label><textarea id="descripcion" name="descripcion" required minLength={5} maxLength={2000} rows={4} className="input" placeholder="Describí el problema" /></div>
          <div><label htmlFor="ubicacion">¿Dónde?</label><input id="ubicacion" name="ubicacion" placeholder="Ej.: baño del 2º piso" className="input" /></div>
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-zinc-700 dark:text-zinc-300">Urgencia</legend>
            <div className="grid grid-cols-3 gap-2">
              {[['baja', 'Puede esperar'], ['media', 'Normal'], ['alta', 'Urgente']].map(([v, n]) => (
                <label key={v} className="m-0 cursor-pointer">
                  <input type="radio" name="urgencia" value={v} defaultChecked={v === 'media'} className="peer sr-only" />
                  <span className="flex items-center justify-center gap-1 rounded-xl px-2 py-2.5 text-center text-xs font-medium ring-1 ring-inset ring-zinc-200 transition peer-checked:bg-marca-50 peer-checked:text-marca-700 peer-checked:ring-marca-500 dark:ring-white/10 dark:peer-checked:bg-marca-400/10 dark:peer-checked:text-marca-300">
                    {v === 'alta' && <AlertTriangle className="size-3.5" />}{n}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label htmlFor="foto" className="flex items-center gap-1.5"><Camera className="size-4" />Foto (opcional)</label>
            <input id="foto" type="file" name="foto" accept="image/*" capture="environment" className="input" />
          </div>
          <details className="rounded-xl bg-zinc-50 p-3 dark:bg-white/5"><summary className="cursor-pointer text-sm font-medium">Dejar mis datos de contacto (opcional)</summary>
            <div className="mt-3 grid grid-cols-2 gap-2"><input name="contacto_nombre" placeholder="Nombre" className="input" /><input name="contacto_telefono" type="tel" placeholder="Teléfono" className="input" /></div>
          </details>
        </FormAccion>
        {!perfil && (
          <Link href={`/campo/login?next=${encodeURIComponent(`/r/${token}`)}`} className="card card-hover flex items-center gap-3 text-sm">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-marca-50 text-marca-600 dark:bg-marca-400/10 dark:text-marca-300"><Fingerprint className="size-5" /></span>
            <span><span className="block font-medium">¿Sos del personal?</span><span className="text-zinc-500">Ingresá con tu celular y PIN para marcar entrada o salida</span></span>
          </Link>
        )}
        <p className="flex items-center justify-center gap-1.5 text-xs text-zinc-400"><MessageSquareWarning className="size-3.5" />Reporte seguro con <Isotipo className="size-4" /><span className="font-semibold text-zinc-500">Jornix</span></p>
      </div>
    </main>
  );
}

/** Pantalla de fichaje al escanear el QR del sitio. */
async function FicharEnSitio({ token, sitio, empleadoId, perfil }: {
  token: string; sitio: Sitio; empleadoId: string; perfil: NonNullable<Awaited<ReturnType<typeof getPerfil>>>;
}) {
  const supabase = await createClient();
  const { data: ultimos } = await supabase.from('fichajes').select('tipo, hora').eq('empleado_id', empleadoId).neq('estado', 'rechazado')
    .gte('hora', new Date(Date.now() - 18 * 3600000).toISOString()).order('hora', { ascending: false }).limit(1);
  const ultimo = ultimos?.[0] ?? null;
  const c = perfil.empresa.config;
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col bg-zinc-50 dark:bg-zinc-950">
      <header className="relative overflow-hidden bg-zinc-950 px-4 pb-4 pt-[max(1rem,env(safe-area-inset-top))] text-white">
        <div className="fondo-malla pointer-events-none absolute inset-0 opacity-90" />
        <div className="relative flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="eyebrow text-marca-300">{perfil.empresa.nombre}</div>
            <h1 className="mt-1 flex items-center gap-1.5 truncate text-xl text-white"><MapPin className="size-5 shrink-0 text-marca-400" />{sitio.nombre}</h1>
            <div className="truncate text-xs text-zinc-400"><span className="font-mono">{(sitio as Sitio & { codigo?: string }).codigo}</span> · {perfil.nombre}</div>
          </div>
          <SyncCola empresaId={perfil.empresa_id} />
        </div>
      </header>
      <div className="flex-1 space-y-4 px-4 py-4">
        <Fichar ultimo={(ultimo?.tipo as never) ?? null} sitioTurno={null} sitios={[sitio]} empresaId={perfil.empresa_id}
          precisionMax={c.precision_max_m ?? 100} selfieModo={modoSelfie(c)} exigirQr={!!c.exigir_qr} qr={{ token, sitio }} />
        {ultimo && <p className="text-center text-xs text-zinc-500">Último fichaje: {String(ultimo.tipo).replace('_', ' ')} a las {hora(ultimo.hora, perfil.empresa.zona_horaria)}</p>}
        {perfil.permisos.has('pedidos.crear') && (
          <Link href={`/campo/pedidos?sitio=${sitio.id}`} className="card card-hover flex items-center gap-3 text-sm">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-marca-50 text-marca-600 dark:bg-marca-400/10 dark:text-marca-300"><PackageCheck className="size-5" /></span>
            <span><span className="block font-medium">Pedir materiales para {sitio.nombre}</span><span className="text-zinc-500">Armá el listado y le llega a la oficina</span></span>
          </Link>
        )}
        <div className="flex justify-center gap-4 text-sm">
          <Link href="/campo" className="enlace">Ir a la app</Link>
          <Link href={`/r/${token}?reclamo=1`} className="enlace">Reportar un problema en este sitio</Link>
        </div>
      </div>
    </main>
  );
}
