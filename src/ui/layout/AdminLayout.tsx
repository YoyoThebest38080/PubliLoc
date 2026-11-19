'use client';

import React, { useState } from 'react';
import { Header } from './Header';
import { Footer } from './Footer';
import { AdminSidebar } from './AdminSidebar';
import { Breadcrumb, BreadcrumbItem } from '../components/Breadcrumb';
import { Menu } from 'lucide-react';

export interface AdminLayoutProps {
  children: React.ReactNode;
  breadcrumbs?: BreadcrumbItem[];
  title?: string;
  subtitle?: string;
  actions?: React.ReactNode;
}

export function AdminLayout({
  children,
  breadcrumbs,
  title,
  subtitle,
  actions,
}: AdminLayoutProps) {
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 font-sans">
      <Header />

      {/* Barre contextuelle mobile (< md) avec bouton d'ouverture du tiroir de gestion */}
      <div className="md:hidden bg-white border-b border-slate-200 px-4 py-2.5 flex items-center justify-between gap-3 shadow-2xs">
        <button
          id="btn-open-admin-mobile-drawer"
          type="button"
          onClick={() => setIsMobileNavOpen(true)}
          aria-label="Ouvrir le menu de navigation de gestion"
          aria-expanded={isMobileNavOpen}
          aria-controls="admin-sidebar-drawer"
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 hover:text-slate-900 transition-colors shadow-2xs focus:outline-hidden focus:ring-2 focus:ring-[var(--theme-primary)]"
        >
          <Menu className="w-4 h-4 text-slate-600" aria-hidden="true" />
          <span>Menu de gestion</span>
        </button>

        <span className="text-xxs font-semibold uppercase tracking-wider text-slate-500 truncate">
          Espace Gestionnaire
        </span>
      </div>

      <div className="flex-1 flex flex-col md:flex-row w-full">
        {/* Collapsible Sidebar (bureau) & Tiroir (mobile) */}
        <AdminSidebar
          mobileOpen={isMobileNavOpen}
          onMobileClose={() => setIsMobileNavOpen(false)}
        />

        {/* Content Area */}
        <div className="flex-1 flex flex-col min-w-0">
          {breadcrumbs && breadcrumbs.length > 0 && (
            <div className="bg-white border-b border-slate-200/80 px-4 sm:px-8 py-1.5">
              <Breadcrumb items={breadcrumbs} />
            </div>
          )}

          {(title || actions) && (
            <div className="bg-white border-b border-slate-200/60 px-4 sm:px-8 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                {title && (
                  <h1 className="text-xl font-bold text-slate-900 tracking-tight">
                    {title}
                  </h1>
                )}
                {subtitle && (
                  <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
                )}
              </div>
              {actions && (
                <div className="flex items-center gap-2.5 shrink-0">{actions}</div>
              )}
            </div>
          )}

          <main id="contenu-principal" className="flex-1 p-4 sm:p-8">
            {children}
          </main>
        </div>
      </div>

      <Footer />
    </div>
  );
}
