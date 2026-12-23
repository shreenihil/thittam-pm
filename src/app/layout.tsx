import type { Metadata, Viewport } from 'next';
import './globals.css';
import { PwaAndNetworkStatus } from '@/components/providers/PwaAndNetworkStatus';

export const metadata: Metadata = {
  title: 'Thittam — Project Management System',
  description: 'Enterprise multi-department project management system',
  manifest: '/manifest.json',
  icons: {
    icon: '/icon-192.svg',
    apple: '/icon-192.svg',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Thittam PM',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',
  colorScheme: 'dark light',
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#0b0c0e' },
    { media: '(prefers-color-scheme: light)', color: '#f8fafc' },
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet" />
      </head>
      <body className="bg-[#0b0c0e] text-[#f4f5f8] font-sans antialiased selection:bg-[#5e6ad2]/30 selection:text-white min-h-dvh-safe">
        <noscript>
          <div style={{ padding: '1.5rem', background: '#1e1b4b', color: '#ffffff', textAlign: 'center', fontFamily: 'system-ui, sans-serif' }}>
            Thittam PM requires JavaScript enabled in a modern browser (Chrome, Edge, Firefox, or Safari 15+). Please enable JavaScript and reload.
          </div>
        </noscript>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:bg-[#5e6ad2] focus:text-white focus:rounded-lg focus:outline-none"
        >
          Skip to main content
        </a>
        <div id="main-content">{children}</div>
        <PwaAndNetworkStatus />
      </body>
    </html>
  );
}
