import type {Metadata} from 'next';
import './globals.css';
import './showcase.css';
import '../components/checkout-gift.css';
import {RemoteRefundPrompt} from '@/components/remote-refund-prompt';
import { Toaster } from "@/components/ui/toaster";
import { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Shaka',
  description: 'Une expérience de distributeur automatique moderne.',
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <body className="font-body antialiased">
        {children}
        <RemoteRefundPrompt/>
        <Toaster />
      </body>
    </html>
  );
}

    