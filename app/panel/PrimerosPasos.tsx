import { ArrowRight, CheckCircle2, Circle, Rocket } from 'lucide-react';
import Link from 'next/link';
import { FormAccion } from '@/components/FormAccion';
import type { Perfil } from '@/lib/auth';
import { pasosOnboarding } from '@/lib/domain/plan';
import { createClient } from '@/lib/supabase/server';
import { ocultarPrimerosPasos } from './configuracion/actions';

/**
 * Alta guiada: los pasos para dejar la empresa funcionando, calculados con los datos
 * que ya cargó. Se muestra a quien gestiona la configuración hasta completarlos u ocultarla.
 */
export async function PrimerosPasos({ perfil }: { perfil: Perfil }) {
  if (!perfil.permisos.has('configuracion.gestionar') || perfil.empresa.config.onboarding_oculto) return null;
  const supabase = await createClient();
  const cuenta = (r: { count: number | null }) => r.count ?? 0;
  const [empresa, sitios, empleados, accesos, turnos, oficina] = await Promise.all([
    supabase.from('empresas').select('cuit, direccion').eq('id', perfil.empresa_id).single(),
    supabase.from('sitios').select('id', { count: 'exact', head: true }),
    supabase.from('empleados').select('id', { count: 'exact', head: true }),
    supabase.from('perfiles').select('id', { count: 'exact', head: true }).not('empleado_id', 'is', null),
    supabase.from('turnos').select('id', { count: 'exact', head: true }),
    supabase.from('perfiles').select('id, roles!inner(superficie)', { count: 'exact', head: true }).eq('activo', true).eq('roles.superficie', 'panel'),
  ]);
  const pasos = pasosOnboarding({
    datosEmpresa: !!(empresa.data?.cuit && empresa.data?.direccion),
    logo: !!perfil.empresa.logo_path,
    sitios: cuenta(sitios),
    empleados: cuenta(empleados),
    accesosCampo: cuenta(accesos),
    turnos: cuenta(turnos),
    usuariosOficina: cuenta(oficina),
  });
  const hechos = pasos.filter((p) => p.hecho).length;
  if (hechos === pasos.length) return null;
  const siguiente = pasos.find((p) => !p.hecho);

  return (
    <div className="card">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="grid size-9 place-items-center rounded-xl bg-marca-50 text-marca-600 dark:bg-marca-500/10 dark:text-marca-300"><Rocket className="size-5" /></div>
        <div className="min-w-0 flex-1">
          <h2>Primeros pasos</h2>
          <p className="muted text-sm">{hechos} de {pasos.length} listos para que {perfil.empresa.nombre} opere con Jornix.</p>
        </div>
        <FormAccion accion={ocultarPrimerosPasos} boton="Ocultar" botonClase="btn-fantasma btn-chico" className="" />
      </div>
      <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-white/10">
        <div className="h-full rounded-full bg-marca-500" style={{ width: `${Math.round((hechos / pasos.length) * 100)}%` }} />
      </div>
      <ol className="grid gap-1 md:grid-cols-2">
        {pasos.map((p) => (
          <li key={p.clave}>
            <Link href={p.href} className={`flex items-start gap-3 rounded-lg p-2 transition hover:bg-zinc-50 dark:hover:bg-white/5 ${p === siguiente ? 'bg-marca-50/60 dark:bg-marca-500/5' : ''}`}>
              {p.hecho ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-marca-500" /> : <Circle className="mt-0.5 size-5 shrink-0 text-zinc-300 dark:text-zinc-600" />}
              <span className="min-w-0 flex-1">
                <span className={`block text-sm font-medium ${p.hecho ? 'text-zinc-400 line-through dark:text-zinc-500' : ''}`}>{p.titulo}</span>
                {!p.hecho && <span className="muted block text-xs">{p.detalle}</span>}
              </span>
              {p === siguiente && <ArrowRight className="mt-0.5 size-4 shrink-0 text-marca-600" />}
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}
