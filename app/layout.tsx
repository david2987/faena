import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Jornix', template: '%s · Jornix' },
  description: 'Gestión operativa para PyMEs de servicios: fichaje con geocerca, turnos, materiales, calidad y prenómina.',
  manifest: '/manifest.webmanifest',
  applicationName: 'Jornix',
  appleWebApp: { capable: true, title: 'Jornix', statusBarStyle: 'default' },
};

export const viewport: Viewport = {
  themeColor: '#168056',
  width: 'device-width',
  initialScale: 1,
};

// Aplica el modo oscuro antes de pintar (preferencia guardada o la del sistema)
const scriptTema = `try{var t=localStorage.getItem('tema');if(t==='oscuro'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: scriptTema }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
