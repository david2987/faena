import { BellRing, CalendarPlus, ChevronDown, ChevronRight, ClipboardCheck, FileSignature, LifeBuoy, LogOut, Megaphone, UserX } from 'lucide-react';
import Link from 'next/link';
import { FormAccion } from '@/components/FormAccion';
import { PreferenciasAviso } from '@/components/PreferenciasAviso';
import { TemaToggle } from '@/components/TemaToggle';
import { Avatar, Estado } from '@/components/ui';
import { salir } from '@/app/login/actions';
import { requirePerfil } from '@/lib/auth';
import { getPreferenciasAviso } from '@/lib/cuenta';
import { fecha } from '@/lib/formato';
import { createClient } from '@/lib/supabase/server';
import { cargarNovedad, solicitarLicencia } from './actions';

export const metadata = { title: 'Más' };

export default async function Mas() {
  const perfil = await requirePerfil('campo');
  const supabase = await createClient();
  const tz = perfil.empresa.zona_horaria;
  const [{ data: licencias }, { data: hab }, pref] = await Promise.all([
    supabase.from('licencias').select('id, tipo, desde, hasta, estado, motivo_rechazo').eq('empleado_id', perfil.empleado_id ?? '').order('created_at', { ascending: false }).limit(10),
    supabase.from('empleado_sitios').select('sitios(id, nombre)').eq('empleado_id', perfil.empleado_id ?? ''),
    getPreferenciasAviso(perfil),
  ]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sitios = (hab ?? []).map((h) => h.sitios as any).filter(Boolean) as { id: string; nombre: string }[];
  const p = perfil.permisos;
  return (
    <div className="space-y-4">
      <div className="card flex items-center gap-4">
        <Avatar nombre={perfil.nombre} className="size-14 text-lg" />
        <div><div className="text-lg font-semibold">{perfil.nombre}</div><div className="muted text-sm">{perfil.rol.nombre} · {perfil.empresa.nombre}</div></div>
      </div>
      {p.has('recibos.firmar') && perfil.empleado_id && (
        <Link href="/campo/recibos" className="card card-hover flex items-center gap-3 font-semibold">
          <FileSignature className="size-5 text-marca-600 dark:text-marca-400" /><span className="flex-1">Mis recibos</span><ChevronRight className="size-4 text-zinc-400" />
        </Link>
      )}
      {(p.has('recorridos.gestionar') || p.has('cobertura.asignar')) && (
        <div className="grid grid-cols-2 gap-2">
          {p.has('recorridos.gestionar') && <Link href="/campo/recorridos" className="card card-hover flex flex-col items-center gap-2 text-sm font-medium"><span className="grid size-10 place-items-center rounded-xl bg-marca-50 text-marca-600 dark:bg-marca-400/10 dark:text-marca-300"><ClipboardCheck className="size-5" /></span>Recorridos</Link>}
          {p.has('cobertura.asignar') && <Link href="/campo/cobertura" className="card card-hover flex flex-col items-center gap-2 text-sm font-medium"><span className="grid size-10 place-items-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-400/10 dark:text-amber-300"><UserX className="size-5" /></span>Cobertura</Link>}
        </div>
      )}
      {p.has('licencias.solicitar') && perfil.empleado_id && (
        <details className="card">
          <summary className="flex cursor-pointer items-center gap-3 font-semibold"><CalendarPlus className="size-5 text-marca-600 dark:text-marca-400" /><span className="flex-1">Pedir licencia</span><ChevronDown className="size-4 text-zinc-400" /></summary>
          <FormAccion accion={solicitarLicencia} boton="Enviar" resetear className="mt-3 space-y-3">
            <div><label>Tipo</label><select name="tipo" className="input"><option value="enfermedad">Enfermedad</option><option value="vacaciones">Vacaciones</option><option value="estudio">Estudio</option><option value="familiar">Familiar</option><option value="otra">Otra</option></select></div>
            <div className="grid grid-cols-2 gap-2"><div><label>Desde</label><input type="date" name="desde" required className="input" /></div><div><label>Hasta</label><input type="date" name="hasta" className="input" /></div></div>
            <div><label>Certificado (foto o PDF)</label><input type="file" name="certificado" accept="image/*,application/pdf" capture="environment" className="input" /></div>
            <textarea name="observaciones" placeholder="Observaciones" className="input" rows={2} />
          </FormAccion>
          <ul className="mt-3 space-y-1 text-sm">
            {(licencias ?? []).map((l) => (
              <li key={l.id} className="flex justify-between"><span>{l.tipo} · {fecha(l.desde + 'T12:00:00Z', tz)}–{fecha(l.hasta + 'T12:00:00Z', tz)}{l.motivo_rechazo && <span className="text-red-600"> ({l.motivo_rechazo})</span>}</span><Estado valor={l.estado} /></li>
            ))}
          </ul>
        </details>
      )}
      {perfil.empleado_id && sitios.length > 0 && (
        <details className="card">
          <summary className="flex cursor-pointer items-center gap-3 font-semibold"><Megaphone className="size-5 text-marca-600 dark:text-marca-400" /><span className="flex-1">Informar novedad</span><ChevronDown className="size-4 text-zinc-400" /></summary>
          <FormAccion accion={cargarNovedad} boton="Registrar" resetear className="mt-3 space-y-3">
            <div><label>Sitio</label><select name="sitio_id" className="input">{sitios.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></div>
            <textarea name="texto" required placeholder="¿Qué pasó? (rotura, faltante, incidente…)" className="input" rows={3} />
            <div><label>Foto</label><input type="file" name="foto" accept="image/*" capture="environment" className="input" /></div>
          </FormAccion>
        </details>
      )}
      <details className="card">
        <summary className="flex cursor-pointer items-center gap-3 font-semibold"><BellRing className="size-5 text-marca-600 dark:text-marca-400" /><span className="flex-1">Notificaciones</span><ChevronDown className="size-4 text-zinc-400" /></summary>
        <div className="mt-3"><PreferenciasAviso {...pref} /></div>
      </details>
      <Link href="/campo/ayuda" className="card card-hover flex items-center gap-3 font-semibold">
        <LifeBuoy className="size-5 text-marca-600 dark:text-marca-400" /><span className="flex-1">Ayuda y soporte</span><ChevronRight className="size-4 text-zinc-400" />
      </Link>
      <div className="card flex items-center justify-between"><span className="font-medium">Apariencia</span><TemaToggle /></div>
      <form action={salir}><button className="btn-secundario w-full py-3 text-red-600 dark:text-red-400"><LogOut className="size-4" />Cerrar sesión</button></form>
    </div>
  );
}
