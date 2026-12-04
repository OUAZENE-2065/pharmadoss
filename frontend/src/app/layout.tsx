import type { Metadata } from 'next';
import { APP_CONFIG } from '@/config/app.config';
import './globals.css';

export const metadata: Metadata = {
  title: `${APP_CONFIG.name} — GMP Quality Documentation Copilot`,
  description: 'Internal pharmaceutical GMP documentation and source-traceable verification platform.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
