'use client';

import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface PaginationProps {
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  totalItems?: number;
  pageSize?: number;
  className?: string;
}

export function Pagination({
  currentPage,
  totalPages,
  onPageChange,
  totalItems,
  pageSize,
  className = '',
}: PaginationProps) {
  // Garde-fou défensif : rattrapage automatique si currentPage dépasse le nombre de pages réellement disponible
  React.useEffect(() => {
    if (totalPages > 0 && currentPage > totalPages) {
      onPageChange(totalPages);
    } else if (totalPages <= 0 && currentPage > 1) {
      onPageChange(1);
    }
  }, [currentPage, totalPages, onPageChange]);

  if (totalPages <= 0 || (totalItems !== undefined && totalItems === 0)) return null;

  const safeCurrentPage = totalPages > 0 ? Math.min(Math.max(1, currentPage), totalPages) : 1;

  const getPageNumbers = () => {
    const pages: (number | string)[] = [];
    if (totalPages <= 5) {
      for (let i = 1; i <= Math.max(1, totalPages); i++) pages.push(i);
    } else {
      pages.push(1);
      if (safeCurrentPage > 3) pages.push('...');
      const start = Math.max(2, safeCurrentPage - 1);
      const end = Math.min(totalPages - 1, safeCurrentPage + 1);
      for (let i = start; i <= end; i++) {
        if (!pages.includes(i)) pages.push(i);
      }
      if (safeCurrentPage < totalPages - 2) pages.push('...');
      if (!pages.includes(totalPages)) pages.push(totalPages);
    }
    return pages;
  };

  const pages = getPageNumbers();

  const startItem = totalItems && pageSize ? (safeCurrentPage - 1) * pageSize + 1 : null;
  const endItem =
    totalItems && pageSize ? Math.min(safeCurrentPage * pageSize, totalItems) : null;

  return (
    <nav
      role="navigation"
      aria-label="Pagination des résultats"
      className={`flex flex-col sm:flex-row items-center justify-between gap-4 py-3 text-xs text-slate-600 ${className}`}
    >
      {totalItems !== undefined && startItem !== null && endItem !== null ? (
        <p className="text-slate-500">
          Affichage de <span className="font-semibold text-slate-800">{startItem}</span> à{' '}
          <span className="font-semibold text-slate-800">{endItem}</span> sur{' '}
          <span className="font-semibold text-slate-800">{totalItems}</span> éléments
        </p>
      ) : (
        <div />
      )}

      <ul className="flex items-center gap-1 list-none m-0 p-0">
        <li>
          <button
            type="button"
            disabled={safeCurrentPage <= 1}
            onClick={() => onPageChange(safeCurrentPage - 1)}
            aria-label="Page précédente"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
        </li>

        {pages.map((p, idx) => {
          if (p === '...') {
            return (
              <li key={`ellipsis-${idx}`}>
                <span className="w-8 h-8 flex items-center justify-center text-slate-400 select-none">
                  &hellip;
                </span>
              </li>
            );
          }

          const pageNum = Number(p);
          const isCurrent = pageNum === safeCurrentPage;

          return (
            <li key={pageNum}>
              <button
                type="button"
                onClick={() => onPageChange(pageNum)}
                aria-label={`Page ${pageNum}`}
                aria-current={isCurrent ? 'page' : undefined}
                className={`w-8 h-8 rounded-lg text-xs font-semibold transition-colors ${
                  isCurrent
                    ? 'bg-[var(--theme-primary)] text-white shadow-2xs'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {pageNum}
              </button>
            </li>
          );
        })}

        <li>
          <button
            type="button"
            disabled={safeCurrentPage >= totalPages}
            onClick={() => onPageChange(safeCurrentPage + 1)}
            aria-label="Page suivante"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </li>
      </ul>
    </nav>
  );
}
