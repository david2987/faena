import { Smartphone } from 'lucide-react';
import Link from 'next/link';
import { FormAccion } from '@/components/FormAccion';
import { PantallaIngreso } from '@/components/PantallaIngreso';
import { Aviso } from '@/components/ui';
import { empresaDelHost } from '@/lib/subdominio';
import { ingresarEmail } from './actions';

export const metadata = { title: 'Ingresar' };

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; portal?: string; suspendida?: string }> }) {
  const sp = await searchParams;
  const portal = !!sp.portal;
  const suspendida = !!sp.suspendida;
  const marca = await empresaDelHost();
  return (
    <PantallaIngreso
      marca={marca}
      titulo={portal ? 'Portal de clientes' : marca ? marca.nombre : 'Bienvenido de nuevo'}
      subtitulo={portal ? `Seguí tus reclamos${marca ? ` con ${marca.nombre}` : ''} y cargá nuevos pedidos de servicio.` : marca ? 'Ingresá al panel de gestión.' : 'Ingresá al panel de gestión de tu empresa.'}
      puntos={portal
        ? ['Reclamos con su estado y la respuesta del equipo', 'Tiempos de respuesta y solución medidos', 'Alta de reclamos con foto en segundos']
        : ['Asistencia, faltas y cobertura en vivo', 'Materiales, stock y compras con trazabilidad', 'Prenómina calculada desde los fichajes']}
      pie={
        <Link href={marca ? `/campo/login?empresa=${marca.codigo}` : '/campo/login'} className="flex items-center gap-3 rounded-xl p-3 ring-1 ring-inset ring-zinc-200 transition hover:bg-zinc-50 dark:ring-zinc-800 dark:hover:bg-white/5">
          <span className="grid size-9 place-items-center rounded-lg bg-marca-50 text-marca-600 dark:bg-marca-400/10 dark:text-marca-400"><Smartphone className="size-4" /></span>
          <span><span className="block font-medium text-zinc-900 dark:text-white">¿Trabajás en campo?</span>Ingresá con tu celular y PIN</span>
        </Link>
      }
    >
      {suspendida && <div className="mb-5"><Aviso tono="error">La cuenta de tu empresa está suspendida. Comunicate con la administración de tu empresa.</Aviso></div>}
      <FormAccion accion={ingresarEmail} boton="Ingresar" botonClase="btn-primario w-full py-2.5" className="space-y-5">
        <input type="hidden" name="next" value={sp.next ?? ''} />
        <div><label htmlFor="email">Email</label><input id="email" name="email" type="email" required autoComplete="username" placeholder="nombre@empresa.com" className="input py-2.5" /></div>
        <div><label htmlFor="password">Contraseña</label><input id="password" name="password" type="password" required autoComplete="current-password" placeholder="••••••••" className="input py-2.5" /></div>
      </FormAccion>
    </PantallaIngreso>
  );
}
