import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import { AppProviders } from '@/components/providers';
import { OfflineBanner } from '@/components/offline-banner';
import { SwRegister } from '@/components/sw-register';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-plus-jakarta',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Lunch Money — Split costs. Skip the awkward.',
  description:
    'Friendly mobile-first shared expense splitter for trips, roommates, and events.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Lunch Money',
  },
  icons: {
    icon: '/icon.svg',
    apple: '/icon.svg',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#5B5BD6',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={plusJakarta.variable} suppressHydrationWarning>
      <body suppressHydrationWarning>
        <OfflineBanner />
        <SwRegister />
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
