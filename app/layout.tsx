import type { Metadata, Viewport } from 'next';
import { GeistMono } from 'geist/font/mono';
import { GeistSans } from 'geist/font/sans';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Jornix', template: '%s · Jornix' },
  description: 'La plataforma operativa para empresas de servicios: fichaje con geocerca y selfie, turnos, cobertura de faltas, materiales, calidad, reclamos por QR, cotizador y prenómina.',
  icons: { icon: '/icons/icon.svg', apple: '/icons/icon.svg' },
  manifest: '/manifest.webmanifest',
  applicationName: 'Jornix',
  appleWebApp: { capable: true, title: 'Jornix', statusBarStyle: 'default' },
};

export const viewport: Viewport = {
  themeColor: [{ media: '(prefers-color-scheme: light)', color: '#ffffff' }, { media: '(prefers-color-scheme: dark)', color: '#09090b' }],
  width: 'device-width',
  initialScale: 1,
};

// Aplica el modo oscuro antes de pintar (preferencia guardada o la del sistema)
const scriptTema = `try{var t=localStorage.getItem('tema');if(t==='oscuro'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: scriptTema }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
