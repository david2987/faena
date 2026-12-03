import { AlertTriangle, Camera, MapPin, MessageSquareWarning, QrCode } from 'lucide-react';
import { FormAccion } from '@/components/FormAccion';
import { Isotipo } from '@/components/Logo';
import { createClient } from '@/lib/supabase/server';
import { enviarReclamoQR } from './actions';

export const metadata = { title: 'Reportar un problema', robots: { index: false } };

/** Formulario público del QR pegado en el sitio: cualquiera reporta sin instalar nada. */
export default async function ReclamoQR({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const supabase = await createClient();
  const { data } = await supabase.rpc('sitio_por_qr', { p_token: token });
  const sitio = (data as { sitio: string; empresa: string }[] | null)?.[0];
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
          <p className="mt-2 flex items-center gap-1.5 text-sm text-zinc-400"><MapPin className="size-4 text-marca-400" />{sitio.sitio}</p>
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
        <p className="flex items-center justify-center gap-1.5 text-xs text-zinc-400"><MessageSquareWarning className="size-3.5" />Reporte seguro con <Isotipo className="size-4" /><span className="font-semibold text-zinc-500">Jornix</span></p>
      </div>
    </main>
  );
}
