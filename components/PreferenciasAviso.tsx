'use client';
import { BellRing, MessageCircle } from 'lucide-react';
import { useEffect, useState, useTransition } from 'react';
import { enviarAvisoPrueba, guardarPreferenciasAviso, quitarDispositivo, registrarDispositivo } from '@/app/panel/cuenta/actions';
import { FormAccion } from './FormAccion';
import { Aviso, Badge } from './ui';

type EstadoPush = 'cargando' | 'no-soportado' | 'ios-instalar' | 'bloqueado' | 'inactivo' | 'activo';

function claveServidor(b64: string) {
  const s = b64.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function registro() {
  return (await navigator.serviceWorker.getRegistration('/')) ?? navigator.serviceWorker.register('/sw.js');
}

/** Activar push en este dispositivo y elegir si también llegan por WhatsApp. */
export function PreferenciasAviso({ push, whatsapp, numero, whatsappHabilitado }: {
  push: boolean; whatsapp: boolean; numero: string; whatsappHabilitado: boolean;
}) {
  const clave = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const [estado, setEstado] = useState<EstadoPush>('cargando');
  const [msj, setMsj] = useState<{ tono: 'ok' | 'error'; texto: string } | null>(null);
  const [pendiente, iniciar] = useTransition();

  useEffect(() => {
    (async () => {
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
      const instalada = window.matchMedia('(display-mode: standalone)').matches;
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
        setEstado(ios && !instalada ? 'ios-instalar' : 'no-soportado');
        return;
      }
      if (Notification.permission === 'denied') { setEstado('bloqueado'); return; }
      const reg = await registro();
      const sus = await reg.pushManager.getSubscription();
      setEstado(sus ? 'activo' : 'inactivo');
    })().catch(() => setEstado('no-soportado'));
  }, []);

  const activar = () => iniciar(async () => {
    setMsj(null);
    try {
      if (!clave) throw new Error('El servidor no tiene configuradas las notificaciones push');
      const permiso = await Notification.requestPermission();
      if (permiso !== 'granted') { setEstado(permiso === 'denied' ? 'bloqueado' : 'inactivo'); return; }
      const reg = await registro();
      await navigator.serviceWorker.ready;
      const sus = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: claveServidor(clave) });
      const j = sus.toJSON();
      const r = await registrarDispositivo({
        endpoint: sus.endpoint, p256dh: j.keys?.p256dh ?? '', auth: j.keys?.auth ?? '',
        dispositivo: navigator.userAgent.slice(0, 200),
      });
      if (!r.ok) { await sus.unsubscribe(); throw new Error(r.error); }
      setEstado('activo');
      setMsj({ tono: 'ok', texto: r.mensaje ?? 'Activado' });
    } catch (e) {
      setMsj({ tono: 'error', texto: (e as Error).message || 'No se pudo activar' });
    }
  });

  const desactivar = () => iniciar(async () => {
    setMsj(null);
    const reg = await registro();
    const sus = await reg.pushManager.getSubscription();
    if (sus) { await quitarDispositivo(sus.endpoint); await sus.unsubscribe(); }
    setEstado('inactivo');
  });

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <div className="flex items-center gap-2 font-medium"><BellRing className="size-4 text-marca-600 dark:text-marca-400" />Notificaciones en este dispositivo</div>
        {estado === 'cargando' && <p className="muted text-sm">Revisando…</p>}
        {estado === 'no-soportado' && <p className="muted text-sm">Este navegador no admite notificaciones push.</p>}
        {estado === 'ios-instalar' && <p className="muted text-sm">En iPhone primero agregá Jornix a la pantalla de inicio (Compartir → Agregar a inicio), abrila desde ahí y volvé a esta pantalla.</p>}
        {estado === 'bloqueado' && <p className="muted text-sm">Bloqueaste las notificaciones para este sitio. Habilitalas desde la configuración del navegador (ícono del candado) y recargá.</p>}
        {estado === 'inactivo' && <button type="button" className="btn-primario" onClick={activar} disabled={pendiente}>{pendiente ? 'Activando…' : 'Activar notificaciones'}</button>}
        {estado === 'activo' && (
          <div className="flex flex-wrap items-center gap-3">
            <Badge tono="verde" punto>Activadas</Badge>
            <button type="button" className="btn-secundario btn-chico" onClick={desactivar} disabled={pendiente}>Desactivar en este dispositivo</button>
          </div>
        )}
        {msj && <Aviso tono={msj.tono}>{msj.texto}</Aviso>}
      </div>

      <FormAccion accion={guardarPreferenciasAviso} boton="Guardar" className="space-y-3 border-t border-zinc-100 pt-4 dark:border-zinc-800">
        <label className="flex items-center gap-2 font-normal">
          <input type="checkbox" name="push" defaultChecked={push} />
          Recibir avisos por notificación push (en los dispositivos donde la activé)
        </label>
        {whatsappHabilitado ? (
          <>
            <label className="flex items-center gap-2 font-normal">
              <input type="checkbox" name="whatsapp" defaultChecked={whatsapp} />
              <MessageCircle className="size-4 text-emerald-600" />Recibir avisos por WhatsApp
            </label>
            <div>
              <label htmlFor="whatsapp_numero">Número de WhatsApp</label>
              <input id="whatsapp_numero" name="whatsapp_numero" inputMode="tel" defaultValue={numero} placeholder="11 2345 6789" className="input max-w-64" />
              <p className="muted mt-1 text-xs">Con código de área, sin 0 ni 15. Para otro país, empezá con + y el código del país.</p>
            </div>
          </>
        ) : (
          <input type="hidden" name="whatsapp_numero" value={numero} />
        )}
      </FormAccion>

      <FormAccion accion={enviarAvisoPrueba} boton="Enviarme un aviso de prueba" botonClase="btn-secundario btn-chico" className="space-y-2 border-t border-zinc-100 pt-4 dark:border-zinc-800">
        <p className="muted text-xs">Guardá primero los cambios. El aviso aparece en la campana y sale por cada canal activo.</p>
      </FormAccion>
    </div>
  );
}
