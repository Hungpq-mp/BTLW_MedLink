import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { AuthProvider } from '@/context/AuthContext';
import AppShell from '@/components/AppShell';
// Thứ tự import giữ nguyên thứ tự CSS của bản Vite: medlink → vietmap → styles.
import '@/styles/medlink.css';
import '@vietmap/vietmap-gl-js/dist/vietmap-gl.css';
import '@/styles/styles.css';

export const metadata: Metadata = {
  title: 'MedLink — Kết nối nguồn thuốc',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0c6668',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Manrope:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <AuthProvider>
          <AppShell>{children}</AppShell>
        </AuthProvider>
      </body>
    </html>
  );
}
