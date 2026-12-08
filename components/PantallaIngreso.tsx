import { Check, CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import type { MarcaEmpresa } from '@/lib/subdominio';
import { Isotipo, Logo, LogoEmpresa } from './Logo';

/** Pantalla de ingreso dividida: panel de marca a la izquierda y formulario a la derecha. */
export function PantallaIngreso({ titulo, subtitulo, puntos, children, pie, marca }: {
  titulo: string; subtitulo: string; puntos: string[]; children: React.ReactNode; pie?: React.ReactNode;
  /** Empresa del subdominio: su logo reemplaza al isotipo sobre el formulario. */
  marca?: MarcaEmpresa | null;
}) {
  return (
    <main className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <section className="relative isolate hidden overflow-hidden bg-zinc-950 p-12 lg:flex lg:flex-col">
        <div className="fondo-malla absolute inset-0 -z-10" />
        <div className="fondo-grilla absolute inset-0 -z-10 [mask-image:radial-gradient(ellipse_at_top_left,black_25%,transparent_70%)]" />
        <Link href="/" aria-label="Inicio"><Logo claro /></Link>
        <div className="my-auto max-w-md">
          <h2 className="text-4xl font-semibold leading-tight tracking-tight text-white">
            La operación de tu empresa, <span className="texto-degrade">verificada en tiempo real.</span>
          </h2>
          <ul className="mt-10 space-y-4">
            {puntos.map((p) => (
              <li key={p} className="flex items-start gap-3 text-zinc-300">
                <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-marca-400" />{p}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-2xl bg-white/[0.04] p-5 ring-1 ring-inset ring-white/10 backdrop-blur">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-full bg-emerald-400/15 text-emerald-300"><Check className="size-5" /></span>
            <div>
              <div className="text-sm font-medium text-white">Entrada válida · Clínica San Martín</div>
              <div className="text-xs text-zinc-400">a 12 m del sitio · selfie verificada · 05:57</div>
            </div>
          </div>
        </div>
      </section>

      <section className="flex flex-col bg-white px-6 py-10 sm:px-12 dark:bg-zinc-950">
        <Link href="/" className="lg:hidden" aria-label="Inicio"><Logo /></Link>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
          {marca?.logo_path ? <LogoEmpresa path={marca.logo_path} nombre={marca.nombre} className="mb-8 h-14 max-w-56" />
            : <Isotipo className="mb-8 hidden size-11 lg:block" />}
          <h1 className="text-3xl">{titulo}</h1>
          <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">{subtitulo}</p>
          <div className="mt-8">{children}</div>
          {pie && <div className="mt-8 border-t border-zinc-100 pt-6 text-sm text-zinc-500 dark:border-white/5 dark:text-zinc-400">{pie}</div>}
        </div>
        <p className="text-center text-xs text-zinc-400">© {new Date().getFullYear()} Jornix · Conexión cifrada</p>
      </section>
    </main>
  );
}
