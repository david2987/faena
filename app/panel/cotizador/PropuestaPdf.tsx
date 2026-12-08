/**
 * Propuesta de servicio en PDF (A4), generada en el navegador con @react-pdf/renderer.
 * Sale con los colores de la propuesta (turquesa y negro), sin encabezados del
 * navegador ni hojas en blanco, lista para enviar. Se carga sólo al descargar.
 */
import { Document, Font, Image, Page, pdf, StyleSheet, Text, View } from '@react-pdf/renderer';
import type { Propuesta } from '@/lib/domain/presupuesto';

// Sin cortar palabras con guión al final de la línea.
Font.registerHyphenationCallback((palabra) => [palabra]);

const TURQUESA = '#008E9A';
const NEGRO = '#111111';
const GRIS = '#555555';

const s = StyleSheet.create({
  pagina: { paddingTop: 60, paddingBottom: 48, paddingHorizontal: 58, fontFamily: 'Helvetica', fontSize: 10.2, color: NEGRO, lineHeight: 1.5 },
  logoChico: { position: 'absolute', top: 24, right: 58, height: 24, objectFit: 'contain' },
  portada: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  logoGrande: { width: 240, height: 80, objectFit: 'contain', marginBottom: 44 },
  titulo: { fontFamily: 'Helvetica-Bold', fontSize: 25, letterSpacing: 0.5, lineHeight: 1.2 },
  subtitulo: { fontSize: 22, color: TURQUESA, marginTop: 10, lineHeight: 1.2, textTransform: 'uppercase' },
  inmueble: { fontSize: 12, color: GRIS, letterSpacing: 3, marginTop: 10, lineHeight: 1.2, textTransform: 'uppercase' },
  datosPortada: { marginTop: 44, alignItems: 'center' },
  datoPortada: { fontSize: 11.5, color: '#333333', marginBottom: 10 },
  barra: { lineHeight: 1.3, paddingVertical: 8, paddingHorizontal: 12, color: '#FFFFFF', fontFamily: 'Helvetica-Bold', fontSize: 10.5, textAlign: 'center', textTransform: 'uppercase', letterSpacing: 0.4 },
  turquesa: { backgroundColor: TURQUESA },
  negro: { backgroundColor: NEGRO },
  parrafo: { marginTop: 10 },
  tabla: { marginTop: 12, marginHorizontal: 14, borderWidth: 1, borderColor: TURQUESA },
  fila: { flexDirection: 'row', backgroundColor: '#F4F6F7', borderBottomWidth: 0.6, borderBottomColor: '#D9DEE0' },
  celdaK: { width: '45%', paddingVertical: 5, paddingHorizontal: 8, borderRightWidth: 0.6, borderRightColor: '#D9DEE0' },
  celdaV: { width: '55%', paddingVertical: 5, paddingHorizontal: 8 },
  vineta: { flexDirection: 'row', marginTop: 4 },
  punto: { width: 12, color: TURQUESA, fontFamily: 'Helvetica-Bold' },
  textoVineta: { flex: 1 },
  bloque: { marginTop: 18 },
  total: { fontFamily: 'Helvetica-Bold', fontSize: 30, color: TURQUESA, textAlign: 'center', marginTop: 18, marginBottom: 6, lineHeight: 1.2 },
  nota: { textAlign: 'center', color: GRIS, fontSize: 9.5, marginTop: 2 },
  subrayado: { color: TURQUESA, fontFamily: 'Helvetica-Bold', textDecoration: 'underline' },
  pie: { marginTop: 40, alignItems: 'center' },
  lineaPie: { fontSize: 9, color: '#777777', lineHeight: 1.7 },
});

function Barra({ children, oscura = false, ancho = '100%' }: { children: string; oscura?: boolean; ancho?: string }) {
  return <View style={{ width: ancho, alignSelf: 'center' }}><Text style={[s.barra, oscura ? s.negro : s.turquesa]}>{children}</Text></View>;
}

function Vinetas({ items }: { items: string[] }) {
  return (
    <View style={{ marginTop: 8 }}>
      {items.map((t, i) => (
        <View key={i} style={s.vineta} wrap={false}><Text style={s.punto}>•</Text><Text style={s.textoVineta}>{t}</Text></View>
      ))}
    </View>
  );
}

export function PropuestaPdf({ p, logo }: { p: Propuesta; logo: string | null }) {
  const LogoChico = () => (logo ? <Image src={logo} style={s.logoChico} fixed /> : null);
  return (
    <Document title={p.nombreArchivo.replace(/\.pdf$/, '')} author={p.pie[0] ?? ''} language="es">
      {/* 1 · Portada */}
      <Page size="A4" style={s.pagina}>
        <View style={s.portada}>
          {logo && <Image src={logo} style={s.logoGrande} />}
          <Text style={s.titulo}>PROPUESTA DE SERVICIO</Text>
          <Text style={s.subtitulo}>{p.servicio}</Text>
          {p.inmueble && <Text style={s.inmueble}>{p.inmueble}</Text>}
          <View style={s.datosPortada}>{p.portada.map((l) => <Text key={l} style={s.datoPortada}>{l}</Text>)}</View>
        </View>
      </Page>

      {/* 2 · Presentación, detalle operativo y alcance */}
      <Page size="A4" style={s.pagina}>
        <LogoChico />
        <Barra ancho="88%">{p.barraServicio}</Barra>
        <Text style={[s.parrafo, { marginTop: 14 }]}>{p.lugarYFecha}</Text>
        <Text style={s.parrafo}>At. {p.att}</Text>
        <Text style={s.parrafo}>{p.intro}</Text>

        <View style={s.bloque} wrap={false}>
          <Barra oscura ancho="88%">Detalle operativo del servicio</Barra>
          <View style={s.tabla}>
            {p.detalle.map(([k, v], i) => (
              <View key={k} style={[s.fila, i === p.detalle.length - 1 ? { borderBottomWidth: 0 } : {}]}>
                <Text style={s.celdaK}>{k}</Text><Text style={s.celdaV}>{v}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={s.bloque} minPresenceAhead={60}>
          <Barra ancho="88%">Alcance del servicio</Barra>
          <Vinetas items={p.alcance} />
        </View>
      </Page>

      {/* 3 · El servicio incluye */}
      <Page size="A4" style={s.pagina}>
        <LogoChico />
        <Barra oscura ancho="88%">El servicio incluye</Barra>
        <Vinetas items={p.incluye} />
      </Page>

      {/* 4 · Costo y condiciones */}
      <Page size="A4" style={s.pagina}>
        <LogoChico />
        <Barra ancho="88%">Costo del servicio</Barra>
        <Text style={s.total}>{p.total}</Text>
        {p.desgloseIva && <Text style={s.nota}>{p.desgloseIva}</Text>}
        <Text style={s.nota}>{p.notaPrecio}</Text>

        {p.horaAdicional && (
          <View style={{ marginTop: 22, alignItems: 'center' }}>
            <Text style={s.subrayado}>En caso de requerir horas adicionales.</Text>
            <Text style={{ marginTop: 4 }}><Text style={s.subrayado}>Personal por hora:</Text> {p.horaAdicional}.</Text>
          </View>
        )}

        <View style={{ marginTop: 22 }}>
          {p.condiciones.map((c) => <Text key={c} style={s.parrafo}>{c}</Text>)}
        </View>

        <View style={s.pie}>{p.pie.map((l) => <Text key={l} style={s.lineaPie}>{l}</Text>)}</View>
      </Page>
    </Document>
  );
}

/** El logo como data URL PNG/JPG (si no se puede leer, la propuesta sale sin logo). */
async function logoComoDataUrl(url: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    const r = await fetch(url, { cache: 'force-cache' });
    if (!r.ok) return null;
    const blob = await r.blob();
    if (/^image\/(png|jpe?g)$/.test(blob.type)) {
      return await new Promise<string>((ok, mal) => {
        const fr = new FileReader();
        fr.onload = () => ok(String(fr.result));
        fr.onerror = () => mal(fr.error);
        fr.readAsDataURL(blob);
      });
    }
    // Otros formatos (WEBP): se pasan a PNG, que el PDF sí admite.
    const bmp = await createImageBitmap(blob);
    const c = document.createElement('canvas');
    c.width = bmp.width;
    c.height = bmp.height;
    c.getContext('2d')?.drawImage(bmp, 0, 0);
    return c.toDataURL('image/png');
  } catch {
    return null;
  }
}

export async function generarPdf(p: Propuesta, logoUrl: string | null): Promise<Blob> {
  const logo = await logoComoDataUrl(logoUrl);
  return pdf(<PropuestaPdf p={p} logo={logo} />).toBlob();
}
