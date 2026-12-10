import { createHash } from 'node:crypto';
import { CheckCircle2, CircleAlert, MessageCircle, Send, BellRing } from 'lucide-react';
import { FormAccion } from '@/components/FormAccion';
import { Encabezado, TituloTarjeta } from '@/components/ui';
import { clavesVapid } from '@/lib/avisos';
import { requireAdminPlataforma } from '@/lib/plataforma';
import { createClient } from '@/lib/supabase/server';
import { encabezadoVapid } from '@/lib/webpush';
import { chequearWhatsapp, configWhatsapp } from '@/lib/whatsapp';
import { probarWhatsapp } from '../actions';

export const metadata = { title: 'Canales de aviso · Administración' };
export const dynamic = 'force-dynamic';

function Fila({ ok, titulo, detalle }: { ok: boolean; titulo: string; detalle?: string }) {
  return (
    <li className="flex items-start gap-2 py-1.5 text-sm">
      {ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-marca-600" /> : <CircleAlert className="mt-0.5 size-4 shrink-0 text-amber-500" />}
      <div><div className="font-medium">{titulo}</div>{detalle && <div className="muted text-xs">{detalle}</div>}</div>
    </li>
  );
}

export default async function Canales() {
  await requireAdminPlataforma();
  const supabase = await createClient();
  const [{ data: despacho }, { data: estados }, wa] = await Promise.all([
    supabase.rpc('plataforma_estado_despacho'),
    supabase.rpc('plataforma_estado_avisos'),
    chequearWhatsapp(),
  ]);
  const d = (despacho as { url: string | null; secreto_md5: string | null; pg_net: boolean; pg_cron: boolean; pendientes: number }[] | null)?.[0];
  const secreto = process.env.AVISOS_SECRETO ?? '';
  const secretoOk = secreto.length >= 24 && !!d?.secreto_md5 && createHash('md5').update(secreto).digest('hex') === d.secreto_md5;
  const urlEsperada = `${(process.env.NEXT_PUBLIC_APP_URL ?? '').replace(/\/$/, '')}/api/avisos/despachar`;

  const vapid = clavesVapid();
  let vapidOk = false;
  let vapidDetalle = 'Faltan NEXT_PUBLIC_VAPID_PUBLIC_KEY y/o VAPID_PRIVATE_KEY (generalas con npm run vapid)';
  if (vapid) {
    try { await encabezadoVapid('https://fcm.googleapis.com/x', vapid); vapidOk = true; vapidDetalle = `Sujeto: ${vapid.sujeto}`; }
    catch (e) { vapidDetalle = `Claves inválidas: ${(e as Error).message}`; }
  }
  const filas = (estados ?? []) as { canal: string; estado: string; cantidad: number; ultimo: string }[];

  return (
    <div className="space-y-6">
      <Encabezado titulo="Canales de aviso" descripcion="Estado de las notificaciones push y de WhatsApp en toda la plataforma." />

      <section className="card">
        <TituloTarjeta titulo="Despacho (base → app)" descripcion="Cuando se crea un aviso, la base llama a la app para que lo envíe" icono={Send} />
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
          <Fila ok={!!d?.pg_net} titulo="Extensión pg_net" detalle={d?.pg_net ? 'Instalada' : 'Habilitala en Supabase → Database → Extensions'} />
          <Fila ok={!!d?.pg_cron} titulo="Extensión pg_cron (reintentos cada 2 minutos)" detalle={d?.pg_cron ? 'Instalada' : 'Habilitala y volvé a correr la migración 0021'} />
          <Fila ok={!!d?.url && d.url === urlEsperada} titulo="URL de despacho en sistema_parametros"
            detalle={d?.url ? (d.url === urlEsperada ? d.url : `Cargada: ${d.url} · esperada: ${urlEsperada}`) : `Falta: insert into sistema_parametros values ('avisos_url', '${urlEsperada}')`} />
          <Fila ok={secretoOk} titulo="Secreto compartido (AVISOS_SECRETO = sistema_parametros.avisos_secreto)"
            detalle={secretoOk ? 'Coinciden' : secreto.length < 24 ? 'AVISOS_SECRETO falta en el servidor o tiene menos de 24 caracteres' : 'No coincide con el cargado en la base'} />
          <Fila ok={(d?.pendientes ?? 0) < 20} titulo="Envíos pendientes" detalle={`${d?.pendientes ?? 0} en cola`} />
        </ul>
      </section>

      <section className="card">
        <TituloTarjeta titulo="Notificaciones push" icono={BellRing} />
        <ul><Fila ok={vapidOk} titulo="Claves VAPID" detalle={vapidDetalle} /></ul>
      </section>

      <section className="card">
        <TituloTarjeta titulo="WhatsApp Cloud API" descripcion="Se verifica contra Meta en cada carga de esta página" icono={MessageCircle} />
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
          <Fila ok={wa.configurado} titulo="Credenciales" detalle={wa.configurado ? 'WHATSAPP_TOKEN y WHATSAPP_PHONE_ID cargados' : `Faltan: ${wa.faltan.join(', ')}`} />
          {wa.numero && <Fila ok={wa.numero.ok} titulo="Número que envía" detalle={wa.numero.detalle} />}
          {wa.plantilla && <Fila ok={wa.plantilla.ok} titulo={`Plantilla «${configWhatsapp()?.plantilla ?? 'aviso_jornix'}»`} detalle={wa.plantilla.detalle} />}
          <Fila ok={wa.webhook.ok} titulo="Webhook de estados" detalle={wa.webhook.detalle} />
        </ul>
        <FormAccion accion={probarWhatsapp} boton="Enviar prueba" className="mt-4 flex flex-wrap items-start gap-2 border-t border-zinc-100 pt-4 dark:border-zinc-800">
          <input name="numero" inputMode="tel" required placeholder="11 2345 6789" className="input max-w-52" />
          <select name="plantilla" className="input max-w-64">
            <option value="aviso">Plantilla de avisos</option>
            <option value="hello_world">hello_world (plantilla de ejemplo de Meta)</option>
          </select>
        </FormAccion>
      </section>

      <section className="card">
        <TituloTarjeta titulo="Envíos de los últimos 7 días" />
        {filas.length === 0 ? <p className="muted text-sm">Sin envíos.</p> : (
          <div className="tabla-wrap"><table>
            <thead><tr><th>Canal</th><th>Estado</th><th className="text-right">Cantidad</th><th>Último</th></tr></thead>
            <tbody>{filas.map((f) => (
              <tr key={f.canal + f.estado}><td>{f.canal}</td><td>{f.estado}</td><td className="text-right tabular-nums">{f.cantidad}</td><td>{new Date(f.ultimo).toLocaleString('es-AR')}</td></tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </div>
  );
}
