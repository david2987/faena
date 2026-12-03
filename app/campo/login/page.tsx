import { MapPin, WifiOff } from 'lucide-react';
import Link from 'next/link';
import { FormAccion } from '@/components/FormAccion';
import { Isotipo } from '@/components/Logo';
import { ingresarCampo } from '../../login/actions';

export const metadata = { title: 'Ingresar · Campo' };

export default async function LoginCampo({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <main className="relative isolate flex min-h-screen flex-col bg-zinc-950">
      <div className="fondo-malla absolute inset-0 -z-10" />
      <div className="fondo-grilla absolute inset-0 -z-10 [mask-image:radial-gradient(ellipse_at_top,black_20%,transparent_70%)]" />
      <div className="flex flex-1 flex-col items-center justify-center px-6 pb-10 pt-16">
        <Isotipo className="size-16 drop-shadow-[0_10px_30px_rgba(24,173,136,0.45)]" />
        <h1 className="mt-6 text-3xl text-white">Jornix Campo</h1>
        <p className="mt-2 text-center text-sm text-zinc-400">Ingresá con tu número de celular y tu PIN de 6 dígitos</p>

        <div className="mt-10 w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl ring-1 ring-white/10 dark:bg-zinc-900">
          <FormAccion accion={ingresarCampo} boton="Entrar" botonClase="btn-primario w-full py-3.5 text-base" className="space-y-5">
            <input type="hidden" name="next" value={next ?? ''} />
            <div>
              <label htmlFor="celular">Celular</label>
              <input id="celular" name="celular" inputMode="tel" autoComplete="tel" required className="input py-3 text-lg" placeholder="11 2345 6789" />
            </div>
            <div>
              <label htmlFor="pin">PIN</label>
              <input id="pin" name="pin" inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="current-password" required
                className="input py-3 text-center font-mono text-2xl tracking-[0.6em]" placeholder="••••••" />
            </div>
          </FormAccion>
        </div>

        <div className="mt-8 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-zinc-400">
          <span className="inline-flex items-center gap-1.5"><MapPin className="size-3.5 text-marca-400" />Fichaje con ubicación</span>
          <span className="inline-flex items-center gap-1.5"><WifiOff className="size-3.5 text-marca-400" />Funciona sin señal</span>
        </div>
      </div>
      <p className="pb-6 text-center text-xs text-zinc-500">¿Sos de la oficina? <Link href="/login" className="font-medium text-zinc-300 hover:text-white">Ingresá al panel</Link></p>
    </main>
  );
}
