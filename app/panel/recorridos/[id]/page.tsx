import { DetalleRecorrido } from '@/components/recorridos/Detalle';
import { requirePermiso } from '@/lib/auth';

export default async function Recorrido({ params }: { params: Promise<{ id: string }> }) {
  const perfil = await requirePermiso('recorridos.gestionar');
  const { id } = await params;
  return <DetalleRecorrido id={id} perfil={perfil} ruta={`/panel/recorridos/${id}`} />;
}
