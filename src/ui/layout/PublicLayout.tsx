import React from 'react';
import { Header } from './Header';
import { Footer } from './Footer';
import { Breadcrumb, BreadcrumbItem } from '../components/Breadcrumb';

export interface PublicLayoutProps {
  children: React.ReactNode;
  breadcrumbs?: BreadcrumbItem[];
  containerClassName?: string;
}

export function PublicLayout({
  children,
  breadcrumbs,
  containerClassName = 'max-w-7xl mx-auto px-4 sm:px-8 py-8',
}: PublicLayoutProps) {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 font-sans">
      <Header />

      {breadcrumbs && breadcrumbs.length > 0 && (
        <div className="bg-white border-b border-slate-200/80">
          <div className="max-w-7xl mx-auto px-4 sm:px-8">
            <Breadcrumb items={breadcrumbs} />
          </div>
        </div>
      )}

      <main id="contenu-principal" className={`flex-1 ${containerClassName}`}>
        {children}
      </main>

      <Footer />
    </div>
  );
}
