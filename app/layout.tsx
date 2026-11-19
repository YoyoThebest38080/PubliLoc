/**
 * =============================================================================
 * PubliLoc — Gestion et Réservation de Salles & Équipements Communaux
 * Point d'entrée applicatif racine (Next.js Root Layout)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Cahier des Charges (CDC) — Section 9
 * =============================================================================
 */

import type { Metadata } from 'next';
import './globals.css';
import { ThemeProvider } from '@/src/ui/theme/ThemeProvider';
import { ToastProvider } from '@/src/ui/components/Toast';

export const metadata: Metadata = {
  title: "PubliLoc - Réservation & Gestion de Salles Municipales | L'Isle-d'Abeau",
  description:
    "Portail officiel de consultation, réservation et gestion des salles et équipements publics de la commune de L'Isle-d'Abeau.",
  openGraph: {
    title: "PubliLoc - Réservation & Gestion de Salles Municipales | L'Isle-d'Abeau",
    description:
      "Portail officiel de consultation, réservation et gestion des salles et équipements publics de la commune de L'Isle-d'Abeau.",
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: "PubliLoc - Réservation & Gestion de Salles Municipales | L'Isle-d'Abeau",
    description:
      "Portail officiel de consultation, réservation et gestion des salles et équipements publics de la commune de L'Isle-d'Abeau.",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" data-theme="lisledabeau" suppressHydrationWarning>
      <body className="antialiased bg-slate-50 text-slate-900 font-sans" suppressHydrationWarning>
        <ThemeProvider>
          <ToastProvider>{children}</ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
