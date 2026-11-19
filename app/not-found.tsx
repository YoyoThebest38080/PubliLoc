import React from 'react';
import Link from 'next/link';
import { Header } from '@/src/ui/layout/Header';
import { Footer } from '@/src/ui/layout/Footer';
import { Button } from '@/src/ui/components/Button';
import { Home, ArrowLeft } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Header />
      <main className="flex-1 flex items-center justify-center px-4 py-16">
        <div className="max-w-md w-full text-center space-y-6">
          <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-slate-100 text-slate-600 font-bold text-3xl">
            404
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-bold text-slate-900">Page introuvable</h1>
            <p className="text-slate-600 text-sm">
              La page que vous recherchez n&apos;existe pas ou a été déplacée.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
            <Link href="/">
              <Button variant="primary" className="w-full sm:w-auto inline-flex items-center gap-2">
                <Home className="w-4 h-4" />
                Retour à l&apos;accueil
              </Button>
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
