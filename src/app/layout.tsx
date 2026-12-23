import type { Metadata, Viewport } from 'next';
import './globals.css';
import { PwaAndNetworkStatus } from '@/components/providers/PwaAndNetworkStatus';

export const metadata: Metadata = {
  title: 'Thittam — Enterprise Project Management',
  description: 'Self-hosted, role-governed multi-department project management system',
  manifest: '/manifest.json',
  icons: {
    icon: '/icon-192.svg',
    apple: '/icon-192.svg',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Thittam',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',
  colorScheme: 'dark light',
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#0e1112' },
    { media: '(prefers-color-scheme: light)', color: '#f9fafb' },
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark" data-theme="dark" data-density="compact">
      <body
        className="antialiased min-h-dvh-safe"
        style={{
          background: 'var(--surface-canvas)',
          color: 'var(--text-primary)',
          fontFamily: 'var(--font-body)',
        }}
      >
        <noscript>
          <div style={{ padding: '16px', background: '#0f2d2e', color: '#ffffff', textAlign: 'center', fontFamily: 'sans-serif' }}>
            Thittam requires JavaScript enabled in a modern browser (Chrome, Edge, Firefox, or Safari 15+). Enable JavaScript and reload.
          </div>
        </noscript>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:rounded focus:outline-none"
          style={{ background: 'var(--action-primary)', color: 'var(--action-primary-fg)' }}
        >
          Skip to main content
        </a>
        <div id="main-content">{children}</div>
        <PwaAndNetworkStatus />
      </body>
    </html>
  );
}
