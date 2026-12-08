'use client';
import {
  Building, ChevronDown, Clock, Download, FilePlus2, HardHat, Home, Loader2, RotateCcw, Share2, Sparkles, Warehouse, type LucideIcon,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  ALICUOTA_IVA, alcanceSugerido, armarPropuesta, INMUEBLES, introduccionSugerida, serviciosIncluidos, totalesPresupuesto,
  TIPOS_PRESUPUESTO, type Inmueble, type Propuesta, type TipoPresupuesto,
} from '@/lib/domain/presupuesto';
import { dinero } from '@/lib/formato';

const ICONOS_TIPO: Record<TipoPresupuesto, LucideIcon> = { final_obra: HardHat, limpieza_profunda: Sparkles, por_hora: Clock };
const ICONOS_INMUEBLE: Record<Inmueble, LucideIcon> = { casa: Home, departamento: Building, galpon: Warehouse };

/** Colores de la propuesta (los del modelo de la empresa). */
const TURQUESA = 'bg-[#008E9A]';
const NEGRO = 'bg-[#111111]';

export interface EmpresaPresupuesto {
  nombre: string;
  moneda: string;
  direccion: string;
  telefono: string;
  email: string;
  /** URL pública del logo cargado en Configuración (o null). */
  logo: string | null;
}

export interface DefectosPresupuesto {
  localidad: string;
  valorHora: number;
  anticipoPct: number;
  validezDias: number;
  formaPago: string;
}

function Opcion({ activa, onClick, icono: Icono, children }: { activa: boolean; onClick: () => void; icono: LucideIcon; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={activa}
      className={`flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-sm font-medium transition ${activa
        ? 'border-marca-500 bg-marca-50 text-marca-800 ring-1 ring-marca-500 dark:bg-marca-950/40 dark:text-marca-200'
        : 'border-zinc-200 text-zinc-600 hover:border-zinc-300 dark:border-zinc-800 dark:text-zinc-300'}`}>
      <Icono className="size-5" strokeWidth={1.8} />
      <span className="text-center leading-tight">{children}</span>
    </button>
  );
}

/** Texto sugerido que el usuario puede editar; "null" = usar el sugerido. */
function TextoSugerido({ label, valor, sugerido, onChange, filas, ayuda }: {
  label: string; valor: string | null; sugerido: string; onChange: (v: string | null) => void; filas: number; ayuda?: string;
}) {
  return (
    <div className="col-span-2">
      <div className="flex items-end justify-between gap-2">
        <label>{label}</label>
        {valor !== null && (
          <button type="button" onClick={() => onChange(null)} className="mb-1 inline-flex items-center gap-1 text-xs text-marca-700 hover:underline dark:text-marca-300">
            <RotateCcw className="size-3" /> Volver al sugerido
          </button>
        )}
      </div>
      <textarea rows={filas} value={valor ?? sugerido} onChange={(e) => onChange(e.target.value)} className="input text-sm" />
      {ayuda && <p className="mt-1 text-xs text-zinc-500">{ayuda}</p>}
    </div>
  );
}

// ------------------------- Vista previa (igual al PDF) -------------------------

function Barra({ children, oscura = false }: { children: React.ReactNode; oscura?: boolean }) {
  return <div className={`${oscura ? NEGRO : TURQUESA} mx-auto w-[88%] px-4 py-2.5 text-center text-[13px] font-bold uppercase tracking-wide text-white`}>{children}</div>;
}

function Hoja({ children, logo, className = '' }: { children: React.ReactNode; logo?: string | null; className?: string }) {
  return (
    <section className={`relative mx-auto min-h-[297mm] w-[210mm] bg-white px-[20mm] pb-[20mm] pt-[17mm] text-[14px] leading-relaxed text-[#111111] shadow-lg ring-1 ring-zinc-200 ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {logo && <img src={logo} alt="" className="absolute right-[20mm] top-[8mm] h-8 w-auto object-contain" />}
      {children}
    </section>
  );
}

function Vinetas({ items }: { items: string[] }) {
  return (
    <ul className="mt-3 space-y-1.5">
      {items.map((t, i) => <li key={i} className="flex gap-2"><span className="font-bold text-[#008E9A]">•</span><span>{t}</span></li>)}
    </ul>
  );
}

function VistaPrevia({ p, logo }: { p: Propuesta; logo: string | null }) {
  return (
    <div className="-mx-4 space-y-6 overflow-x-auto px-4 pb-4">
      {/* 1 · Portada */}
      <Hoja className="flex flex-col items-center justify-center text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {logo && <img src={logo} alt="Logo" className="mb-14 h-28 w-auto max-w-[320px] object-contain" />}
        <h1 className="text-[34px] font-bold tracking-wide">PROPUESTA DE SERVICIO</h1>
        <div className="mt-2 text-[30px] uppercase text-[#008E9A]">{p.servicio}</div>
        {p.inmueble && <div className="mt-1 text-lg uppercase tracking-[0.2em] text-zinc-500">{p.inmueble}</div>}
        <div className="mt-14 space-y-3 text-[15px] text-zinc-700">{p.portada.map((l) => <div key={l}>{l}</div>)}</div>
      </Hoja>

      {/* 2 · Presentación, detalle y alcance */}
      <Hoja logo={logo}>
        <Barra>{p.barraServicio}</Barra>
        <p className="mt-5">{p.lugarYFecha}</p>
        <p className="mt-3">At. {p.att}</p>
        <p className="mt-3 whitespace-pre-line">{p.intro}</p>
        <div className="mt-8"><Barra oscura>Detalle operativo del servicio</Barra></div>
        <table className="mx-auto mt-4 w-[84%] table-fixed border-collapse border border-[#008E9A] text-[13px]">
          <tbody>{p.detalle.map(([k, v]) => (
            <tr key={k} className="border-b border-zinc-200 bg-[#F4F6F7] last:border-b-0">
              <td className="w-[45%] border-r border-zinc-200 px-3 py-2">{k}</td><td className="px-3 py-2">{v}</td>
            </tr>
          ))}</tbody>
        </table>
        <div className="mt-8"><Barra>Alcance del servicio</Barra></div>
        <Vinetas items={p.alcance} />
      </Hoja>

      {/* 3 · El servicio incluye */}
      <Hoja logo={logo}>
        <Barra oscura>El servicio incluye</Barra>
        <Vinetas items={p.incluye} />
      </Hoja>

      {/* 4 · Costo y condiciones */}
      <Hoja logo={logo}>
        <Barra>Costo del servicio</Barra>
        <div className="mt-5 text-center">
          <div className="text-[40px] font-bold tabular-nums text-[#008E9A]">{p.total}</div>
          {p.desgloseIva && <div className="text-[13px] text-zinc-600">{p.desgloseIva}</div>}
          <div className="text-[13px] text-zinc-600">{p.notaPrecio}</div>
        </div>
        {p.horaAdicional && (
          <div className="mt-8 text-center">
            <div className="font-semibold text-[#008E9A] underline underline-offset-2">En caso de requerir horas adicionales.</div>
            <div className="mt-1"><span className="font-semibold text-[#008E9A] underline underline-offset-2">Personal por hora:</span> {p.horaAdicional}.</div>
          </div>
        )}
        <div className="mt-8 space-y-4 text-[14px]">{p.condiciones.map((c) => <p key={c}>{c}</p>)}</div>
        <footer className="mt-14 text-center text-[12px] leading-6 text-zinc-500">{p.pie.map((l) => <div key={l}>{l}</div>)}</footer>
      </Hoja>
    </div>
  );
}

// ------------------------------- Formulario -------------------------------

/**
 * Presupuesto de monto cerrado con el formato de propuesta de servicio de la empresa.
 * Arriba lo que cambia en cada presupuesto (cliente, fecha, monto); el resto es plantilla.
 * El PDF se genera directo en el navegador: mismos colores y logo, sin pasar por la impresora.
 */
export function PresupuestoTrabajo({ empresa, defectos, hoy }: { empresa: EmpresaPresupuesto; defectos: DefectosPresupuesto; hoy: string }) {
  const [tipo, setTipoEstado] = useState<TipoPresupuesto>('final_obra');
  const [inmueble, setInmuebleEstado] = useState<Inmueble>('casa');
  const [personas, setPersonas] = useState(0);
  const [horas, setHoras] = useState(0);
  const [monto, setMonto] = useState(0);
  const [masIva, setMasIva] = useState(false);
  const [cliente, setCliente] = useState('');
  const [direccion, setDireccion] = useState('');
  const [localidad, setLocalidad] = useState(defectos.localidad);
  const [fechaDoc, setFechaDoc] = useState(hoy);
  const [validez, setValidez] = useState(defectos.validezDias);
  const [tiempo, setTiempo] = useState('1 día de trabajo');
  const [modalidad, setModalidad] = useState('Eventual');
  const [formaPago, setFormaPago] = useState(defectos.formaPago);
  const [anticipo, setAnticipo] = useState(defectos.anticipoPct);
  const [valorHora, setValorHora] = useState(defectos.valorHora);
  const [intro, setIntro] = useState<string | null>(null);
  const [alcance, setAlcance] = useState<string | null>(null);
  const [incluye, setIncluye] = useState<string | null>(null);
  const [generando, setGenerando] = useState<'descargar' | 'compartir' | null>(null);
  const [error, setError] = useState('');
  const [puedeCompartir, setPuedeCompartir] = useState(false);

  useEffect(() => {
    try {
      setPuedeCompartir(typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([''], 'x.pdf', { type: 'application/pdf' })] }));
    } catch { setPuedeCompartir(false); }
  }, []);

  // Al cambiar el tipo de trabajo vuelven los textos sugeridos del nuevo tipo.
  const reiniciarTextos = () => { setIntro(null); setAlcance(null); setIncluye(null); };
  const setTipo = (t: TipoPresupuesto) => { setTipoEstado(t); reiniciarTextos(); if (t === 'por_hora' && personas === 0) { setPersonas(2); setHoras(4); } };
  const setInmueble = (i: Inmueble) => { setInmuebleEstado(i); reiniciarTextos(); };

  const porHora = tipo === 'por_hora';
  const datos = { tipo, inmueble, personas, horas, monto, masIva };
  const t = totalesPresupuesto(datos);
  const lugar = [direccion.trim(), localidad.trim()].filter(Boolean).join(', ');
  const p = armarPropuesta({
    ...datos, empresa, moneda: empresa.moneda, cliente, direccion, localidad, fecha: fechaDoc, validezDias: validez,
    tiempo, modalidad, formaPago, anticipoPct: anticipo, valorHora, intro, alcance, incluye,
  });

  /** Deja la plantilla lista para otro cliente (mantiene tipo de trabajo y condiciones). */
  function nuevo() {
    setCliente(''); setDireccion(''); setMonto(0); setMasIva(false); setFechaDoc(hoy);
    reiniciarTextos();
  }

  async function armarArchivo(): Promise<File> {
    const { generarPdf } = await import('./PropuestaPdf');
    const blob = await generarPdf(p, empresa.logo);
    return new File([blob], p.nombreArchivo, { type: 'application/pdf' });
  }

  async function descargar() {
    setError(''); setGenerando('descargar');
    try {
      const archivo = await armarArchivo();
      const url = URL.createObjectURL(archivo);
      const a = document.createElement('a');
      a.href = url; a.download = archivo.name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      console.error('No se pudo generar el PDF', e);
      setError('No se pudo generar el PDF. Probá de nuevo.');
    } finally { setGenerando(null); }
  }

  async function compartir() {
    setError(''); setGenerando('compartir');
    try {
      const archivo = await armarArchivo();
      await navigator.share({ files: [archivo], title: archivo.name.replace(/\.pdf$/, '') });
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') { console.error('No se pudo compartir el PDF', e); setError('No se pudo compartir. Descargalo y envialo.'); }
    } finally { setGenerando(null); }
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
      <div className="space-y-4">
        <div className="card space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2>Datos de este presupuesto</h2>
            <button type="button" onClick={nuevo} className="btn-fantasma btn-chico"><FilePlus2 className="size-4" /> Nuevo</button>
          </div>
          <div><label>Cliente (At.)</label><input value={cliente} onChange={(e) => setCliente(e.target.value)} className="input" placeholder="Nombre del cliente" autoFocus /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label>Fecha</label><input type="date" value={fechaDoc} onChange={(e) => setFechaDoc(e.target.value || hoy)} className="input" /></div>
            <div><label>Monto final</label>
              <input type="number" min={0} step={1000} value={monto || ''} placeholder="0" onChange={(e) => setMonto(Math.max(0, Number(e.target.value)))} className="input font-semibold tabular-nums" /></div>
          </div>
          <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-zinc-200 px-3 py-2.5 dark:border-zinc-800">
            <input type="checkbox" checked={masIva} onChange={(e) => setMasIva(e.target.checked)} className="size-4 accent-marca-600" />
            <span className="text-sm"><span className="font-medium">+ IVA</span> <span className="text-zinc-500">(le suma el {ALICUOTA_IVA * 100}% al monto)</span></span>
          </label>
          <div className="rounded-xl bg-zinc-900 p-4 text-white dark:bg-zinc-800">
            <div className="text-xs uppercase tracking-wider text-zinc-400">Total del presupuesto</div>
            <div className="mt-1 text-3xl font-semibold tabular-nums">{dinero(t.total, empresa.moneda)}</div>
            {masIva && <div className="mt-1 text-sm text-zinc-400">{dinero(t.importe, empresa.moneda)} + IVA {dinero(t.iva, empresa.moneda)}</div>}
          </div>
          <div><label>Dirección del servicio (opcional)</label><input value={direccion} onChange={(e) => setDireccion(e.target.value)} className="input" /></div>
        </div>

        <div className="card space-y-4">
          <div>
            <label>Tipo de presupuesto</label>
            <div className="mt-1 grid grid-cols-3 gap-2">
              {(Object.keys(TIPOS_PRESUPUESTO) as TipoPresupuesto[]).map((k) => (
                <Opcion key={k} activa={tipo === k} onClick={() => setTipo(k)} icono={ICONOS_TIPO[k]}>{TIPOS_PRESUPUESTO[k]}</Opcion>
              ))}
            </div>
          </div>
          {!porHora && (
            <div>
              <label>Tipo de inmueble</label>
              <div className="mt-1 grid grid-cols-3 gap-2">
                {(Object.keys(INMUEBLES) as Inmueble[]).map((k) => (
                  <Opcion key={k} activa={inmueble === k} onClick={() => setInmueble(k)} icono={ICONOS_INMUEBLE[k]}>{INMUEBLES[k]}</Opcion>
                ))}
              </div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div><label>Cantidad de personas{porHora ? '' : ' (opcional)'}</label>
              <input type="number" min={0} step={1} value={personas || ''} placeholder="0" onChange={(e) => setPersonas(Math.max(0, Number(e.target.value)))} className="input" /></div>
            <div><label>Horas aproximadas{porHora ? '' : ' (opcional)'}</label>
              <input type="number" min={0} step={0.5} value={horas || ''} placeholder="0" onChange={(e) => setHoras(Math.max(0, Number(e.target.value)))} className="input" /></div>
          </div>
        </div>

        <div className={`grid gap-2 ${puedeCompartir ? 'grid-cols-2' : ''}`}>
          <button type="button" onClick={descargar} disabled={generando !== null} className="btn-primario justify-center">
            {generando === 'descargar' ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} Descargar PDF
          </button>
          {puedeCompartir && (
            <button type="button" onClick={compartir} disabled={generando !== null} className="btn-secundario justify-center">
              {generando === 'compartir' ? <Loader2 className="size-4 animate-spin" /> : <Share2 className="size-4" />} Enviar
            </button>
          )}
        </div>
        {error && <p className="text-center text-sm text-red-600">{error}</p>}
        {!empresa.logo && (
          <p className="text-center text-xs text-zinc-500">
            Para que el PDF salga con el logo, cargalo en <a href="/panel/configuracion#logo" className="enlace">Configuración → Logo</a>.
          </p>
        )}

        <details className="card group">
          <summary className="flex cursor-pointer list-none items-center justify-between font-medium">
            Ajustar condiciones y textos
            <ChevronDown className="size-4 text-zinc-500 transition group-open:rotate-180" />
          </summary>
          <p className="mt-1 text-xs text-zinc-500">Vienen armados como modelo. Cambialos sólo si este presupuesto lo necesita.</p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div><label>Localidad</label><input value={localidad} onChange={(e) => setLocalidad(e.target.value)} className="input" /></div>
            <div><label>Validez (días)</label><input type="number" min={1} value={validez} onChange={(e) => setValidez(Math.max(1, Number(e.target.value)))} className="input" /></div>
            <div><label>Tiempo estimado</label><input value={tiempo} onChange={(e) => setTiempo(e.target.value)} className="input" /></div>
            <div><label>Modalidad</label><input value={modalidad} onChange={(e) => setModalidad(e.target.value)} className="input" /></div>
            <div className="col-span-2"><label>Forma de pago</label><input value={formaPago} onChange={(e) => setFormaPago(e.target.value)} className="input" /></div>
            <div><label>Anticipo para reservar (%)</label><input type="number" min={0} max={100} value={anticipo} onChange={(e) => setAnticipo(Math.min(100, Math.max(0, Number(e.target.value))))} className="input" /></div>
            <div><label>Valor hora adicional</label><input type="number" min={0} step={500} value={valorHora || ''} placeholder="Sin cargar" onChange={(e) => setValorHora(Math.max(0, Number(e.target.value)))} className="input" /></div>
            <TextoSugerido label="Presentación" valor={intro} sugerido={introduccionSugerida(datos, lugar)} onChange={setIntro} filas={4} />
            <TextoSugerido label="Alcance del servicio" valor={alcance} sugerido={alcanceSugerido(datos).join('\n')} onChange={setAlcance} filas={8} ayuda="Una tarea por línea." />
            <TextoSugerido label="El servicio incluye" valor={incluye} sugerido={serviciosIncluidos(empresa.nombre, datos).join('\n')} onChange={setIncluye} filas={7} ayuda="Una por línea." />
          </div>
        </details>
      </div>

      <VistaPrevia p={p} logo={empresa.logo} />
    </div>
  );
}
