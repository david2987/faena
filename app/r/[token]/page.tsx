import { FormAccion } from '@/components/FormAccion';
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
    return <main className="flex min-h-screen items-center justify-center p-6"><div className="card max-w-sm text-center">Este código QR no es válido o el sitio ya no está activo.</div></main>;
  }
  return (
    <main className="mx-auto min-h-screen max-w-md space-y-4 p-4">
      <header>
        <div className="text-sm font-semibold uppercase tracking-widest text-marca-600">{sitio.empresa}</div>
        <h1>¿Algo no está bien?</h1>
        <p className="muted">{sitio.sitio} · Contanos y lo resolvemos.</p>
      </header>
      <FormAccion accion={enviarReclamoQR} boton="Enviar" botonClase="btn-primario w-full py-3" resetear className="card space-y-3">
        <input type="hidden" name="token" value={token} />
        <div><label>¿Qué pasó?</label><textarea name="descripcion" required minLength={5} maxLength={2000} rows={4} className="input" /></div>
        <div><label>¿Dónde?</label><input name="ubicacion" placeholder="Ej.: baño del 2º piso" className="input" /></div>
        <div><label>Urgencia</label><select name="urgencia" defaultValue="media" className="input"><option value="baja">Puede esperar</option><option value="media">Normal</option><option value="alta">Urgente</option></select></div>
        <div><label>Foto (opcional)</label><input type="file" name="foto" accept="image/*" capture="environment" className="input" /></div>
        <details><summary className="cursor-pointer text-sm">Dejar mis datos de contacto (opcional)</summary>
          <div className="mt-2 grid grid-cols-2 gap-2"><input name="contacto_nombre" placeholder="Nombre" className="input" /><input name="contacto_telefono" type="tel" placeholder="Teléfono" className="input" /></div>
        </details>
      </FormAccion>
      <p className="muted text-center text-xs">Powered by Jornix</p>
    </main>
  );
}
