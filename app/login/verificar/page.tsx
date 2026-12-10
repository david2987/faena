import { redirect } from 'next/navigation';
import { FormAccion } from '@/components/FormAccion';
import { PantallaIngreso } from '@/components/PantallaIngreso';
import { esRutaInterna } from '@/lib/formato';
import { createClient } from '@/lib/supabase/server';
import { salir, verificarSegundoFactor } from '../actions';

export const metadata = { title: 'Código de verificación' };

export default async function Verificar({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const next = esRutaInterna(sp.next) ? sp.next : '';
  return (
    <PantallaIngreso
      titulo="Verificá que sos vos"
      subtitulo="Tu cuenta tiene la autenticación de doble factor activada."
      puntos={['Abrí tu app de autenticación', 'Buscá la cuenta Jornix', 'Ingresá el código de 6 dígitos']}
      pie={<form action={salir}><button className="enlace text-sm">Ingresar con otra cuenta</button></form>}
    >
      <FormAccion accion={verificarSegundoFactor} boton="Verificar" botonClase="btn-primario w-full py-2.5" className="space-y-5">
        <input type="hidden" name="next" value={next} />
        <div>
          <label htmlFor="codigo">Código de verificación</label>
          <input id="codigo" name="codigo" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7}
            required autoFocus placeholder="123 456" className="input py-2.5 text-center font-mono text-xl tracking-[0.3em]" />
          <p className="muted mt-1.5 text-xs">El código cambia cada 30 segundos. Si perdiste el celular, pedile a la Dirección de tu empresa que te quite el doble factor.</p>
        </div>
      </FormAccion>
    </PantallaIngreso>
  );
}
