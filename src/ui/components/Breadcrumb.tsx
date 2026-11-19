import React from 'react';
import Link from 'next/link';
import { ChevronRight, Home } from 'lucide-react';

export interface BreadcrumbItem {
  label: string;
  href?: string;
  isCurrent?: boolean;
}

export function Breadcrumb({
  items,
  className = '',
}: {
  items: BreadcrumbItem[];
  className?: string;
}) {
  return (
    <nav
      aria-label="Fil d'Ariane"
      className={`flex items-center text-xs text-slate-500 py-2.5 ${className}`}
    >
      <ol className="flex items-center flex-wrap gap-1.5 list-none m-0 p-0">
        <li className="flex items-center">
          <Link
            href="/"
            className="flex items-center gap-1 hover:text-slate-900 transition-colors focus-visible:outline-hidden focus-visible:underline"
          >
            <Home className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            <span className="sr-only">Accueil</span>
          </Link>
        </li>

        {items.map((item, index) => {
          const isLast = index === items.length - 1 || item.isCurrent;

          return (
            <li key={`bc-${index}`} className="flex items-center gap-1.5">
              <ChevronRight
                className="w-3.5 h-3.5 text-slate-300 shrink-0"
                aria-hidden="true"
              />
              {isLast || !item.href ? (
                <span
                  aria-current="page"
                  className="font-medium text-slate-900 truncate max-w-xs sm:max-w-md"
                >
                  {item.label}
                </span>
              ) : (
                <Link
                  href={item.href}
                  className="hover:text-slate-900 transition-colors focus-visible:outline-hidden focus-visible:underline truncate max-w-xs"
                >
                  {item.label}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
