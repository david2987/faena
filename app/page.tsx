import {
  ArrowRight, BarChart3, Boxes, Building2, Calculator, CalendarClock, Check, CheckCircle2, ClipboardCheck, Fingerprint,
  History, Lock, MapPin, MapPinned, MessageSquareWarning, PackageCheck, QrCode, ShieldCheck, Smartphone, Sparkles,
  Truck, UserX, Users, Wallet, WifiOff, Wrench, X,
} from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Isotipo, Logo } from '@/components/Logo';
import { destinoPorSuperficie, getPerfil } from '@/lib/auth';

export const metadata = { title: { absolute: 'Jornix · La operación de tu empresa de servicios, verificada' } };

export default async function Inicio() {
  if (process.env.NEXT_PUBLIC_SUPABASE_URL) {
    const perfil = await getPerfil();
    if (perfil) redirect(destinoPorSuperficie(perfil.rol.superficie));
  }
  return (
    <div className="bg-white text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <Navegacion />
      <Hero />
      <Rubros />
      <Cifras />
      <Modulos />
      <ComoFunciona />
      <AppCampo />
      <AntesDespues />
      <Seguridad />
      <LlamadoFinal />
      <Pie />
    </div>
  );
}

/* ------------------------------------------------------------------ */

function Navegacion() {
  return (
    <header className="absolute inset-x-0 top-0 z-30">
      <div className="mx-auto flex h-20 max-w-7xl items-center justify-between px-6 lg:px-8">
        <Link href="/" aria-label="Jornix"><Logo claro /></Link>
        <nav className="hidden items-center gap-8 text-sm font-medium text-zinc-300 md:flex">
          <a href="#modulos" className="transition hover:text-white">Módulos</a>
          <a href="#como-funciona" className="transition hover:text-white">Cómo funciona</a>
          <a href="#campo" className="transition hover:text-white">App de campo</a>
          <a href="#seguridad" className="transition hover:text-white">Seguridad</a>
        </nav>
        <div className="flex items-center gap-2">
          <Link href="/campo/login" className="hidden rounded-lg px-3 py-2 text-sm font-medium text-zinc-300 transition hover:text-white sm:block">Soy de campo</Link>
          <Link href="/login" className="btn bg-white text-zinc-950 shadow-lg shadow-black/20 hover:bg-zinc-100">Ingresar <ArrowRight className="size-4" /></Link>
        </div>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section className="relative isolate overflow-hidden bg-zinc-950 pb-24 pt-36 sm:pb-32 sm:pt-44">
      <div className="fondo-malla absolute inset-0 -z-10" />
      <div className="fondo-grilla absolute inset-0 -z-10 [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_75%)]" />
      <div className="mx-auto max-w-7xl px-6 lg:px-8">
        <div className="mx-auto max-w-3xl text-center">
          <a href="#modulos" className="inline-flex items-center gap-2 rounded-full bg-white/[0.06] px-3 py-1 text-xs font-medium text-zinc-300 ring-1 ring-inset ring-white/10 transition hover:bg-white/10">
            <Sparkles className="size-3.5 text-marca-400" /> Fichaje, materiales, calidad y prenómina en una sola plataforma
          </a>
          <h1 className="mt-7 text-4xl font-semibold tracking-tight text-white sm:text-6xl sm:leading-[1.05]">
            Cada entrada verificada en el sitio.<br className="hidden sm:block" /> <span className="texto-degrade">Cada material, rendido.</span>
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg leading-8 text-zinc-400">
            Jornix es la plataforma operativa para empresas de servicios: tu equipo ficha con geocerca y selfie desde el celular,
            vos ves la operación en vivo, cubrís faltas en minutos y cerrás la quincena sin planillas.
          </p>
          <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link href="/login" className="btn-primario px-6 py-3 text-base shadow-marca">Ingresar al panel <ArrowRight className="size-4" /></Link>
            <a href="#modulos" className="btn px-6 py-3 text-base text-white ring-1 ring-inset ring-white/15 hover:bg-white/5">Conocer los módulos</a>
          </div>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-zinc-500">
            {['Geocerca + selfie', 'Funciona sin señal', 'Datos aislados por empresa'].map((t) => (
              <span key={t} className="inline-flex items-center gap-1.5"><CheckCircle2 className="size-4 text-marca-500" />{t}</span>
            ))}
          </div>
        </div>
        <MockupProducto />
      </div>
    </section>
  );
}

/** Captura estilizada del panel, construida en HTML (sin imágenes). */
function MockupProducto() {
  const barras = [72, 88, 91, 64, 95, 98, 86, 90, 93, 79, 96, 99, 92, 94];
  return (
    <div className="relative mx-auto mt-16 max-w-6xl sm:mt-20">
      <div className="absolute -inset-x-10 -top-10 bottom-0 -z-10 bg-[radial-gradient(closest-side,rgb(24_173_136/0.25),transparent)] blur-2xl" />
      <div className="overflow-hidden rounded-2xl bg-zinc-900/80 p-2 shadow-2xl ring-1 ring-white/10 backdrop-blur">
        <div className="flex items-center gap-2 px-3 py-2">
          <span className="size-3 rounded-full bg-red-400/80" /><span className="size-3 rounded-full bg-amber-400/80" /><span className="size-3 rounded-full bg-emerald-400/80" />
          <div className="mx-auto hidden rounded-md bg-white/5 px-24 py-1 text-[11px] text-zinc-500 sm:block">app.jornix · Panel de dirección</div>
        </div>
        <div className="flex overflow-hidden rounded-xl bg-zinc-50 text-left dark:bg-zinc-950">
          <div className="hidden w-48 shrink-0 bg-zinc-950 p-4 md:block">
            <div className="mb-6 flex items-center gap-2"><Isotipo className="size-7" /><span className="text-sm font-semibold text-white">Jornix</span></div>
            {[[BarChart3, 'Dirección', true], [MapPinned, 'Mapa en vivo'], [Fingerprint, 'Asistencia'], [CalendarClock, 'Turnos'], [UserX, 'Ausencias'], [Wallet, 'Prenómina'], [PackageCheck, 'Pedidos'], [ClipboardCheck, 'Recorridos']].map(([I, t, a]) => {
              const Icono = I as typeof BarChart3;
              return (
                <div key={t as string} className={`mb-1 flex items-center gap-2 rounded-md px-2 py-1.5 text-[11px] ${a ? 'bg-white/10 text-white' : 'text-zinc-400'}`}>
                  <Icono className="size-3.5" />{t as string}
                </div>
              );
            })}
          </div>
          <div className="min-w-0 flex-1 p-4 sm:p-6">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-marca-600">miércoles 3 de diciembre</div>
            <div className="mt-1 text-lg font-semibold text-zinc-950 dark:text-white">Buenos días, Ana</div>
            <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[['Servicios de hoy', '48', 'text-zinc-950 dark:text-white'], ['Presentes', '45', 'text-marca-600'], ['Retardos', '2', 'text-amber-600'], ['Ausentes', '1', 'text-red-600']].map(([e, v, c]) => (
                <div key={e} className="rounded-xl bg-white p-3 shadow-sm ring-1 ring-zinc-950/5 dark:bg-zinc-900 dark:ring-white/10">
                  <div className="text-[10px] text-zinc-500">{e}</div>
                  <div className={`mt-1 text-2xl font-semibold tabular-nums ${c}`}>{v}</div>
                </div>
              ))}
            </div>
            <div className="mt-3 grid gap-3 lg:grid-cols-5">
              <div className="rounded-xl bg-white p-3 shadow-sm ring-1 ring-zinc-950/5 lg:col-span-3 dark:bg-zinc-900 dark:ring-white/10">
                <div className="text-[11px] font-semibold text-zinc-800 dark:text-zinc-100">Asistencia · 14 días</div>
                <div className="mt-3 flex h-28 items-end gap-1.5">
                  {barras.map((b, i) => (
                    <div key={i} className="relative h-full flex-1 overflow-hidden rounded bg-zinc-100 dark:bg-white/5">
                      <div className={`absolute inset-x-0 bottom-0 rounded bg-gradient-to-t ${i === barras.length - 1 ? 'from-sky-500 to-sky-300' : 'from-marca-600 to-marca-400'}`} style={{ height: `${b}%` }} />
                    </div>
                  ))}
                </div>
              </div>
              <div className="rounded-xl bg-white p-3 shadow-sm ring-1 ring-zinc-950/5 lg:col-span-2 dark:bg-zinc-900 dark:ring-white/10">
                <div className="text-[11px] font-semibold text-zinc-800 dark:text-zinc-100">Faltas sin cubrir</div>
                {[['Clínica · Palermo', 'quedan 42 min'], ['Torre Alem · Hall', 'cubierta']].map(([s, e], i) => (
                  <div key={s} className="mt-2.5 flex items-center justify-between gap-2 text-[11px]">
                    <span className="truncate text-zinc-600 dark:text-zinc-300">{s}</span>
                    <span className={`rounded-full px-2 py-0.5 font-medium ${i === 0 ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}`}>{e}</span>
                  </div>
                ))}
                <div className="mt-3 rounded-lg bg-marca-600 py-1.5 text-center text-[11px] font-medium text-white">Asignar cubrefaltas</div>
              </div>
            </div>
          </div>
        </div>
      </div>
      {/* Celular flotante */}
      <div className="absolute -bottom-10 -right-2 hidden w-52 animate-flotar sm:block lg:-right-10">
        <div className="rounded-[2rem] bg-zinc-900 p-2 shadow-2xl ring-1 ring-white/15">
          <div className="overflow-hidden rounded-[1.6rem] bg-white">
            <div className="bg-gradient-to-br from-marca-500 to-marca-800 px-4 pb-4 pt-5 text-white">
              <div className="text-[10px] opacity-80">Turno en curso</div>
              <div className="text-sm font-semibold">Clínica San Martín</div>
              <div className="text-xs tabular-nums opacity-90">06:00 – 14:00</div>
            </div>
            <div className="p-3 text-center">
              <div className="mx-auto grid size-12 place-items-center rounded-full bg-emerald-50 text-emerald-600 ring-8 ring-emerald-50/50"><Check className="size-6" strokeWidth={3} /></div>
              <div className="mt-2 text-xs font-semibold text-zinc-900">Entrada válida</div>
              <div className="text-[10px] text-zinc-500">a 12 m del sitio · 05:57</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Rubros() {
  const rubros: [typeof Building2, string][] = [
    [Sparkles, 'Limpieza'], [ShieldCheck, 'Seguridad'], [Wrench, 'Mantenimiento'], [Building2, 'Facility management'], [Truck, 'Logística'],
  ];
  return (
    <section className="border-b border-zinc-100 py-12 dark:border-white/5">
      <div className="mx-auto max-w-7xl px-6 lg:px-8">
        <p className="text-center text-sm font-medium text-zinc-500">Pensado para empresas con personal distribuido en muchos sitios</p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {rubros.map(([I, t]) => (
            <span key={t} className="inline-flex items-center gap-2 rounded-full bg-zinc-50 px-4 py-2 text-sm font-medium text-zinc-700 ring-1 ring-inset ring-zinc-950/5 dark:bg-white/5 dark:text-zinc-300 dark:ring-white/10">
              <I className="size-4 text-marca-600" />{t}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

function Cifras() {
  const cifras = [['22', 'secciones de gestión'], ['9', 'roles listos para usar'], ['37', 'permisos granulares'], ['3', 'superficies: oficina, campo y cliente']];
  return (
    <section className="py-16">
      <div className="mx-auto grid max-w-7xl grid-cols-2 gap-px overflow-hidden rounded-3xl bg-zinc-200/70 px-0 ring-1 ring-zinc-200/70 md:grid-cols-4 dark:bg-white/5 dark:ring-white/5">
        {cifras.map(([n, t]) => (
          <div key={t} className="bg-white px-6 py-8 text-center dark:bg-zinc-950">
            <div className="text-4xl font-semibold tracking-tight text-zinc-950 dark:text-white">{n}</div>
            <div className="mt-1 text-sm text-zinc-500">{t}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Modulos() {
  const modulos: [typeof Building2, string, string][] = [
    [CalendarClock, 'Turnos y cobertura', 'Planificación semanal por sitio. Si alguien no ficha, la falta se detecta sola y te sugerimos quién puede cubrirla.'],
    [PackageCheck, 'Materiales y stock', 'Pedidos desde el celular, aprobación, entrega con firma y stock por depósito. Contratado contra entregado por sitio.'],
    [ClipboardCheck, 'Checklists y recorridos', 'Tareas con foto obligatoria y recorridos de supervisión con firma del cliente e informe en PDF.'],
    [QrCode, 'Reclamos por QR', 'Un QR en cada sitio: cualquiera reporta sin instalar nada. Medimos el tiempo de primera respuesta y de solución.'],
    [Calculator, 'Cotizador y CRM', 'Costos paramétricos, propuesta en PDF con membrete y embudo comercial hasta convertir el prospecto en cliente.'],
    [Wallet, 'Prenómina', 'Horas normales, extra, nocturnas y feriados calculadas desde los fichajes. Se valida, se congela y se exporta a Excel.'],
  ];
  return (
    <section id="modulos" className="scroll-mt-10 py-20 sm:py-28">
      <div className="mx-auto max-w-7xl px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <div className="eyebrow">Todo en una base de datos</div>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight text-zinc-950 sm:text-4xl dark:text-white">Dejá de coordinar por mensajes y planillas</h2>
          <p className="mt-4 text-lg text-zinc-500">Cada módulo alimenta al siguiente: el fichaje calcula las horas, las horas arman la prenómina y los pedidos mueven el stock.</p>
        </div>

        <div className="mt-16 grid gap-4 lg:grid-cols-3">
          {/* Destacado: fichaje */}
          <div className="relative overflow-hidden rounded-3xl bg-zinc-950 p-8 text-white lg:col-span-2 lg:row-span-2">
            <div className="fondo-malla absolute inset-0 opacity-70" />
            <div className="relative grid h-full gap-8 md:grid-cols-2">
              <div className="flex flex-col">
                <span className="grid size-11 place-items-center rounded-xl bg-white/10 ring-1 ring-white/15"><Fingerprint className="size-5 text-marca-300" /></span>
                <h3 className="mt-6 text-2xl font-semibold text-white">Fichaje con geocerca y selfie</h3>
                <p className="mt-3 text-zinc-400">El servidor valida la ubicación contra el radio o el polígono del sitio, la precisión del GPS y la hora. Nadie ficha desde su casa y la hora no la pone el teléfono.</p>
                <ul className="mt-6 space-y-2.5 text-sm text-zinc-300">
                  {['Radio o polígono por sitio', 'Selfie como evidencia', 'Sin señal: se guarda con la hora real y se envía después', 'Correcciones auditadas, nunca se borra nada'].map((t) => (
                    <li key={t} className="flex items-start gap-2"><Check className="mt-0.5 size-4 shrink-0 text-marca-400" />{t}</li>
                  ))}
                </ul>
              </div>
              <div className="relative grid place-items-center">
                <div className="relative grid size-64 place-items-center">
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="absolute rounded-full border border-marca-400/30 bg-marca-400/[0.04]" style={{ inset: `${i * 28}px` }} />
                  ))}
                  <span className="absolute inset-[84px] animate-ping rounded-full bg-marca-400/20" />
                  <span className="relative grid size-14 place-items-center rounded-2xl bg-marca-500 shadow-marca"><MapPin className="size-7 text-white" /></span>
                  <span className="absolute right-2 top-10 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-700 shadow-lg">✓ a 12 m</span>
                  <span className="absolute bottom-8 left-0 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-red-600 shadow-lg">✗ a 2,4 km</span>
                </div>
              </div>
            </div>
          </div>
          {/* Mapa en vivo */}
          <TarjetaModulo icono={MapPinned} titulo="Mapa en vivo" texto="Todos los sitios con quién está, quién llegó tarde y dónde falta gente, actualizado en tiempo real." />
          <TarjetaModulo icono={BarChart3} titulo="Panel de dirección" texto="Presentes, retardos, ausentes, pedidos, stock bajo mínimo y reclamos abiertos en una pantalla." />
          {modulos.map(([I, t, d]) => <TarjetaModulo key={t} icono={I} titulo={t} texto={d} />)}
        </div>
      </div>
    </section>
  );
}

function TarjetaModulo({ icono: I, titulo, texto }: { icono: typeof Building2; titulo: string; texto: string }) {
  return (
    <div className="group rounded-3xl bg-white p-7 ring-1 ring-zinc-950/[0.07] transition duration-300 hover:-translate-y-1 hover:shadow-flotante dark:bg-zinc-900/60 dark:ring-white/10">
      <span className="grid size-11 place-items-center rounded-xl bg-marca-50 text-marca-600 ring-1 ring-inset ring-marca-600/10 transition group-hover:bg-marca-600 group-hover:text-white dark:bg-marca-400/10 dark:text-marca-400">
        <I className="size-5" />
      </span>
      <h3 className="mt-5 text-lg font-semibold text-zinc-950 dark:text-white">{titulo}</h3>
      <p className="mt-2 text-sm leading-6 text-zinc-500 dark:text-zinc-400">{texto}</p>
    </div>
  );
}

function ComoFunciona() {
  const pasos: [string, string, string][] = [
    ['01', 'Planificá', 'Cargá clientes, sitios con su geocerca y turnos por semana. Copiá la semana anterior en un clic.'],
    ['02', 'Tu equipo ficha en el sitio', 'Con el celular y un PIN: entrada con selfie, tareas con foto, pedidos de materiales. Funciona sin señal.'],
    ['03', 'Controlás y liquidás', 'Faltas cubiertas a tiempo, consumo por sitio, reclamos medidos y la prenómina lista para el liquidador.'],
  ];
  return (
    <section id="como-funciona" className="scroll-mt-10 bg-zinc-50 py-20 sm:py-28 dark:bg-white/[0.02]">
      <div className="mx-auto max-w-7xl px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <div className="eyebrow">Cómo funciona</div>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight text-zinc-950 sm:text-4xl dark:text-white">En marcha en una tarde</h2>
        </div>
        <div className="relative mt-16 grid gap-6 md:grid-cols-3">
          <div className="absolute left-0 right-0 top-7 hidden h-px bg-gradient-to-r from-transparent via-marca-300 to-transparent md:block" />
          {pasos.map(([n, t, d]) => (
            <div key={n} className="relative text-center">
              <span className="relative mx-auto grid size-14 place-items-center rounded-2xl bg-white font-mono text-lg font-semibold text-marca-600 shadow-flotante ring-1 ring-zinc-950/5 dark:bg-zinc-900 dark:ring-white/10">{n}</span>
              <h3 className="mt-6 text-lg font-semibold text-zinc-950 dark:text-white">{t}</h3>
              <p className="mx-auto mt-2 max-w-xs text-sm leading-6 text-zinc-500">{d}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function AppCampo() {
  const puntos: [typeof Building2, string, string][] = [
    [Smartphone, 'Se instala desde el navegador', 'Es una app web progresiva: sin tiendas, sin actualizaciones manuales.'],
    [WifiOff, 'Funciona sin señal', 'Fichajes, checklists y pedidos quedan en el teléfono y se envían solos al volver la conexión.'],
    [Lock, 'Ingreso con celular y PIN', 'Sin contraseñas que olvidar ni emails para cada operario.'],
    [ClipboardCheck, 'Todo el turno en un lugar', 'Fichar, tareas con foto, pedir materiales, ver las horas y pedir licencias.'],
  ];
  return (
    <section id="campo" className="scroll-mt-10 py-20 sm:py-28">
      <div className="mx-auto grid max-w-7xl items-center gap-16 px-6 lg:grid-cols-2 lg:px-8">
        <div>
          <div className="eyebrow">App de campo</div>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight text-zinc-950 sm:text-4xl dark:text-white">Diseñada para quien está en el sitio, no en una oficina</h2>
          <p className="mt-4 text-lg text-zinc-500">Botones grandes, pocos pasos y mensajes claros. Si el GPS está impreciso o la persona está fuera del sitio, se lo decimos antes de fichar.</p>
          <dl className="mt-10 grid gap-6 sm:grid-cols-2">
            {puntos.map(([I, t, d]) => (
              <div key={t}>
                <dt className="flex items-center gap-2.5 font-semibold text-zinc-950 dark:text-white"><I className="size-5 text-marca-600" />{t}</dt>
                <dd className="mt-1.5 text-sm leading-6 text-zinc-500">{d}</dd>
              </div>
            ))}
          </dl>
          <Link href="/campo/login" className="btn-secundario mt-10 px-5 py-2.5">Abrir la app de campo <ArrowRight className="size-4" /></Link>
        </div>
        <div className="relative mx-auto">
          <div className="absolute inset-0 -z-10 scale-125 bg-[radial-gradient(closest-side,rgb(24_173_136/0.18),transparent)]" />
          <Telefono />
        </div>
      </div>
    </section>
  );
}

function Telefono() {
  return (
    <div className="w-72 rounded-[2.75rem] bg-zinc-900 p-3 shadow-2xl ring-1 ring-zinc-950/10">
      <div className="overflow-hidden rounded-[2.2rem] bg-zinc-50">
        <div className="bg-gradient-to-br from-marca-500 via-marca-600 to-marca-800 px-5 pb-16 pt-8 text-white">
          <div className="flex items-center justify-between text-[11px] opacity-80"><span>Hola, Lucía</span><span className="rounded-full bg-white/20 px-2 py-0.5">● En línea</span></div>
          <div className="mt-4 text-[11px] uppercase tracking-wider opacity-75">Turno en curso</div>
          <div className="text-lg font-semibold">Torre Alem — Oficinas</div>
          <div className="text-sm tabular-nums opacity-90">06:00 – 14:00</div>
        </div>
        <div className="-mt-10 space-y-3 px-4 pb-5">
          <div className="rounded-2xl bg-white p-4 shadow-lg ring-1 ring-zinc-950/5">
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-marca-600 py-4 text-center text-sm font-semibold text-white">Entrada</div>
              <div className="rounded-xl bg-zinc-100 py-4 text-center text-sm font-semibold text-zinc-700">Pausa</div>
            </div>
            <div className="mt-3 flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-[11px] text-emerald-800"><MapPin className="size-3.5" /> Dentro del sitio · ±8 m</div>
          </div>
          <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-zinc-950/5">
            <div className="text-xs font-semibold text-zinc-900">Tareas de hoy</div>
            {[['Recepción: trapear piso', true], ['Baños: reponer insumos', true], ['Oficinas: vaciar cestos', false]].map(([t, h]) => (
              <div key={t as string} className="mt-2 flex items-center gap-2 text-[11px] text-zinc-600">
                <span className={`grid size-4 place-items-center rounded ${h ? 'bg-marca-600 text-white' : 'ring-1 ring-zinc-300'}`}>{h && <Check className="size-3" strokeWidth={3} />}</span>{t as string}
              </div>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-5 border-t border-zinc-200 bg-white px-2 py-2 text-center text-[9px] text-zinc-400">
          {['Inicio', 'Tareas', 'Pedidos', 'Horas', 'Más'].map((t, i) => <span key={t} className={i === 0 ? 'font-semibold text-marca-600' : ''}>{t}</span>)}
        </div>
      </div>
    </div>
  );
}

function AntesDespues() {
  const filas = [
    ['Saber quién llegó', 'Mensajes en un grupo, uno por uno.', 'Entrada con selfie dentro de la geocerca, en el panel al instante.'],
    ['Cubrir una falta', 'Llamadas hasta encontrar a alguien.', 'Falta detectada sola, con reloj corriendo y cubrefaltas sugerido.'],
    ['Pedir materiales', 'Mensaje, papel y stock contado a ojo.', 'Pedido desde el celular, aprobación, entrega firmada y stock al día.'],
    ['Atender un reclamo', 'Llamado al supervisor, sin registro.', 'QR en el sitio, aviso inmediato y tiempos de respuesta medidos.'],
    ['Cerrar la quincena', 'Cargar a mano quién vino y quién faltó.', 'Prenómina desde las asistencias, validada y exportada a Excel.'],
  ];
  return (
    <section className="bg-zinc-50 py-20 sm:py-28 dark:bg-white/[0.02]">
      <div className="mx-auto max-w-5xl px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <div className="eyebrow">Antes y después</div>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight text-zinc-950 sm:text-4xl dark:text-white">Lo mismo de todos los días, sin la fricción</h2>
        </div>
        <div className="mt-14 overflow-hidden rounded-3xl bg-white shadow-flotante ring-1 ring-zinc-950/5 dark:bg-zinc-900 dark:ring-white/10">
          <div className="hidden grid-cols-[1fr_1.2fr_1.4fr] gap-4 border-b border-zinc-100 bg-zinc-50/80 px-6 py-3 text-xs font-semibold uppercase tracking-wider text-zinc-500 sm:grid dark:border-white/5 dark:bg-white/[0.02]">
            <span>Proceso</span><span>Coordinado a mano</span><span className="text-marca-700 dark:text-marca-400">Con Jornix</span>
          </div>
          {filas.map(([p, a, d]) => (
            <div key={p} className="grid gap-2 border-b border-zinc-100 px-6 py-5 last:border-0 sm:grid-cols-[1fr_1.2fr_1.4fr] sm:gap-4 dark:border-white/5">
              <span className="font-semibold text-zinc-950 dark:text-white">{p}</span>
              <span className="flex items-start gap-2 text-sm text-zinc-500"><X className="mt-0.5 size-4 shrink-0 text-red-400" />{a}</span>
              <span className="flex items-start gap-2 text-sm text-zinc-700 dark:text-zinc-300"><Check className="mt-0.5 size-4 shrink-0 text-marca-600" />{d}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Seguridad() {
  const items: [typeof Building2, string, string][] = [
    [Building2, 'Multiempresa aislada', 'Cada empresa ve sólo sus datos: el aislamiento está en la base de datos, no en la pantalla.'],
    [Users, 'Roles y permisos', '9 roles predefinidos y 37 permisos. Supervisores limitados a su zona, clientes a su portal.'],
    [History, 'Auditoría inmutable', 'Quién cambió qué y cuándo. Los fichajes y movimientos de stock no se editan: se corrigen con un registro nuevo.'],
    [ShieldCheck, 'Evidencia privada', 'Selfies, fotos y firmas en almacenamiento privado, con enlaces temporales de una hora.'],
  ];
  return (
    <section id="seguridad" className="scroll-mt-10 py-20 sm:py-28">
      <div className="mx-auto max-w-7xl px-6 lg:px-8">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.4fr]">
          <div>
            <div className="eyebrow">Seguridad y control</div>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-zinc-950 sm:text-4xl dark:text-white">Datos en los que se puede confiar para liquidar sueldos</h2>
            <p className="mt-4 text-lg text-zinc-500">Si los números van a pagar horas y facturar servicios, tienen que ser difíciles de adulterar y fáciles de auditar.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {items.map(([I, t, d]) => (
              <div key={t} className="rounded-2xl bg-zinc-50 p-6 ring-1 ring-inset ring-zinc-950/5 dark:bg-white/[0.03] dark:ring-white/10">
                <I className="size-5 text-marca-600" />
                <h3 className="mt-4 font-semibold text-zinc-950 dark:text-white">{t}</h3>
                <p className="mt-1.5 text-sm leading-6 text-zinc-500">{d}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function LlamadoFinal() {
  return (
    <section className="px-6 pb-20 lg:px-8">
      <div className="relative isolate mx-auto max-w-7xl overflow-hidden rounded-[2rem] bg-zinc-950 px-6 py-20 text-center sm:px-16">
        <div className="fondo-malla absolute inset-0 -z-10" />
        <div className="fondo-grilla absolute inset-0 -z-10 [mask-image:radial-gradient(ellipse_at_center,black_20%,transparent_70%)]" />
        <Isotipo className="mx-auto size-14" />
        <h2 className="mx-auto mt-8 max-w-2xl text-3xl font-semibold tracking-tight text-white sm:text-4xl">Operá con datos, no con mensajes sueltos.</h2>
        <p className="mx-auto mt-4 max-w-xl text-lg text-zinc-400">Oficina, campo y clientes trabajando sobre la misma información, en tiempo real.</p>
        <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link href="/login" className="btn bg-white px-6 py-3 text-base text-zinc-950 hover:bg-zinc-100">Ingresar al panel <ArrowRight className="size-4" /></Link>
          <Link href="/login?portal=1" className="btn px-6 py-3 text-base text-white ring-1 ring-inset ring-white/20 hover:bg-white/5"><MessageSquareWarning className="size-4" /> Portal de clientes</Link>
        </div>
      </div>
    </section>
  );
}

function Pie() {
  return (
    <footer className="border-t border-zinc-100 dark:border-white/5">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-6 py-10 sm:flex-row lg:px-8">
        <Logo tamano="size-7" />
        <div className="flex gap-6 text-sm text-zinc-500">
          <Link href="/login" className="hover:text-zinc-900 dark:hover:text-white">Oficina</Link>
          <Link href="/campo/login" className="hover:text-zinc-900 dark:hover:text-white">Campo</Link>
          <Link href="/login?portal=1" className="hover:text-zinc-900 dark:hover:text-white">Clientes</Link>
          <span className="inline-flex items-center gap-1"><Boxes className="size-4" /> Gestión operativa</span>
        </div>
        <p className="text-sm text-zinc-400">© {new Date().getFullYear()} Jornix</p>
      </div>
    </footer>
  );
}
