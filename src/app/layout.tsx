import type { Metadata } from 'next';
import './globals.css';
import { AppProvider } from '@/components/AppContext';
import { Footer } from '@/components/Footer';
import { Navbar } from '@/components/Navbar';
import { SaveLocationPromptHost } from '@/components/SaveLocationModal';
import { ToastHost } from '@/components/ToastHost';

export const metadata: Metadata = {
  title: 'FTorrent — Share freely. Seed together.',
  description:
    'A playful, zero-backend P2P file-sharing platform powered by WebTorrent and WebRTC in your browser.',
  manifest: '/site.webmanifest',
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
    ],
    shortcut: '/favicon.ico',
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Caveat:wght@600;700&family=Chakra+Petch:wght@600;700&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&family=Pixelify+Sans:wght@500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="bg-ruled-paper flex min-h-screen flex-col text-[var(--ink)]">
        <AppProvider>
          <Navbar />
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
            {children}
          </main>
          <Footer />
          <SaveLocationPromptHost />
          <ToastHost />
        </AppProvider>
      </body>
    </html>
  );
}
