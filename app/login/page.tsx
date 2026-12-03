import { FormAccion } from '@/components/FormAccion';
import { ingresarEmail } from './actions';

export const metadata = { title: 'Ingresar' };

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; portal?: string }> }) {
  const sp = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="card w-full max-w-sm">
        <div className="mb-4">
          <div className="text-sm font-semibold uppercase tracking-widest text-marca-600">Jornix</div>
          <h1 className="mt-1">{sp.portal ? 'Portal de clientes' : 'Panel de oficina'}</h1>
        </div>
        <FormAccion accion={ingresarEmail} boton="Ingresar">
          <input type="hidden" name="next" value={sp.next ?? ''} />
          <div><label>Email</label><input name="email" type="email" required autoComplete="username" className="input" /></div>
          <div><label>Contraseña</label><input name="password" type="password" required autoComplete="current-password" className="input" /></div>
        </FormAccion>
        <p className="muted mt-4">¿Trabajás en campo? <a href="/campo/login" className="text-marca-600 underline">Ingresá con tu celular</a></p>
      </div>
    </main>
  );
}
