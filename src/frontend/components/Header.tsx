import React from 'react';
import { Layers, Server, Database, ShieldCheck } from 'lucide-react';

export function Header() {
  return (
    <header id="main-header" className="border-b border-slate-200 bg-white sticky top-0 z-30">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-lg bg-slate-900 flex items-center justify-center text-white font-semibold tracking-tight shadow-xs">
            <Layers className="w-5 h-5 text-indigo-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xl font-bold text-slate-900 tracking-tight">PubliLoc</span>
              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
                Socle v0.1.0
              </span>
            </div>
            <p className="text-xs text-slate-500 hidden sm:block">
              Gestion & réservation de salles et équipements pour collectivités
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4 text-xs font-medium text-slate-600">
          <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 bg-slate-50 rounded-md border border-slate-200">
            <Server className="w-3.5 h-3.5 text-emerald-600" />
            <span>Node.js Backend</span>
          </div>
          <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 bg-slate-50 rounded-md border border-slate-200">
            <Database className="w-3.5 h-3.5 text-blue-600" />
            <span>PostgreSQL</span>
          </div>
          <div className="flex items-center gap-1.5 px-2.5 py-1 bg-emerald-50 text-emerald-800 rounded-md border border-emerald-200">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>Socle Technique Prêt</span>
          </div>
        </div>
      </div>
    </header>
  );
}
