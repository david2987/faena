import { redirect } from 'next/navigation';
import { requirePerfil } from '@/lib/auth';

/** Enlace de los avisos de pedidos: abre el pedido en el panel o en la app de campo, según quién sea. */
export default async function IrAPedido({ params }: { params: Promise<{ id: string }> }) {
  const perfil = await requirePerfil();
  const { id } = await params;
  const seguro = /^[0-9a-f-]{36}$/i.test(id) ? id : '';
  if (perfil.rol.superficie === 'panel' || perfil.rol.clave === 'direccion') redirect(`/panel/pedidos?estado=todos${seguro ? `&id=${seguro}` : ''}`);
  redirect('/campo/pedidos');
}
