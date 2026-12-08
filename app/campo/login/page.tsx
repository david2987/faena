import { MapPin, WifiOff } from 'lucide-react';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { FormAccion } from '@/components/FormAccion';
import { Isotipo, LogoEmpresa } from '@/components/Logo';
import { Aviso } from '@/components/ui';
import { COOKIE_EMPRESA } from '@/lib/auth';
import { normalizarCodigoEmpresa } from '@/lib/domain/campo';
import { empresaDelHost } from '@/lib/subdominio';
import { ingresarCampo } from '../../login/actions';

export const metadata = { title: 'Ingresar · Campo' };

export default async function LoginCampo({ searchParams }: { searchParams: Promise<{ next?: string; empresa?: string; suspendida?: string; motivo?: string }> }) {
  const { next, empresa, suspendida, motivo } = await searchParams;
  // El código llega en el enlace que comparte la oficina (?empresa=LIMSUR), en el subdominio
  // (limsur.jornix.app) o queda recordado del último ingreso
  const marca = await empresaDelHost();
  const codigo = normalizarCodigoEmpresa(empresa ?? marca?.codigo ?? (await cookies()).get(COOKIE_EMPRESA)?.value ?? '');
  return (
    <main className="relative isolate flex min-h-screen flex-col bg-zinc-950">
      <div className="fondo-malla absolute inset-0 -z-10" />
      <div className="fondo-grilla absolute inset-0 -z-10 [mask-image:radial-gradient(ellipse_at_top,black_20%,transparent_70%)]" />
      <div className="flex flex-1 flex-col items-center justify-center px-6 pb-10 pt-16">
        {marca?.logo_path ? (
          <div className="rounded-2xl bg-white px-5 py-3 shadow-2xl"><LogoEmpresa path={marca.logo_path} nombre={marca.nombre} className="h-12 max-w-48 object-center" /></div>
        ) : <Isotipo className="size-16 drop-shadow-[0_10px_30px_rgba(24,173,136,0.45)]" />}
        <h1 className="mt-6 text-center text-3xl text-white">{marca ? marca.nombre : 'Jornix Campo'}</h1>
        <p className="mt-2 text-center text-sm text-zinc-400">Ingresá con el código de tu empresa, tu celular y tu PIN</p>

        <div className="mt-10 w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl ring-1 ring-white/10 dark:bg-zinc-900">
{suspendida && <div className="mb-5"><Aviso tono="error">La cuenta de tu empresa está suspendida. Comunicate con la administración de tu empresa.</Aviso></div>}
          {motivo === 'inactividad' && !suspendida && <div className="mb-5"><Aviso>Por seguridad se cerró tu sesión tras 12 horas sin uso. Volvé a ingresar.</Aviso></div>}
          <FormAccion accion={ingresarCampo} boton="Entrar" botonClase="btn-primario w-full py-3.5 text-base" className="space-y-5">
            <input type="hidden" name="next" value={next ?? ''} />
            <div>
              <label htmlFor="empresa">Código de empresa</label>
              <input id="empresa" name="empresa" defaultValue={codigo} required autoCapitalize="characters" autoComplete="organization"
                pattern="[A-Za-z0-9]{3,10}" maxLength={10} className="input py-3 text-lg uppercase tracking-wider" placeholder="LIMSUR" />
              <p className="mt-1 text-xs text-zinc-500">Te lo da tu supervisor o la oficina. Queda guardado en este celular.</p>
            </div>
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
