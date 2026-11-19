import React from 'react';

export function Table({
  children,
  className = '',
  caption,
}: {
  children: React.ReactNode;
  className?: string;
  caption?: string;
}) {
  return (
    <div className="w-full overflow-x-auto rounded-xl border border-slate-200/80 bg-white shadow-2xs">
      <table className={`w-full text-left text-sm border-collapse ${className}`}>
        {caption && <caption className="sr-only">{caption}</caption>}
        {children}
      </table>
    </div>
  );
}

export function TableHeader({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <thead className={`bg-slate-50/80 border-b border-slate-200 text-xs text-slate-500 font-semibold uppercase tracking-wider ${className}`}>
      {children}
    </thead>
  );
}

export function TableBody({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <tbody className={`divide-y divide-slate-100 text-slate-700 ${className}`}>
      {children}
    </tbody>
  );
}

export function TableRow({
  children,
  className = '',
  isClickable = false,
  onClick,
}: {
  children: React.ReactNode;
  className?: string;
  isClickable?: boolean;
  onClick?: () => void;
}) {
  return (
    <tr
      onClick={onClick}
      className={`transition-colors ${
        isClickable ? 'cursor-pointer hover:bg-slate-50/90' : 'hover:bg-slate-50/50'
      } ${className}`}
    >
      {children}
    </tr>
  );
}

export function TableHead({
  children,
  className = '',
  scope = 'col',
  ...props
}: React.ThHTMLAttributes<HTMLTableCellElement> & {
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <th
      scope={scope}
      className={`py-3.5 px-4 font-semibold text-slate-700 select-none ${className}`}
      {...props}
    >
      {children}
    </th>
  );
}

export function TableCell({
  children,
  className = '',
  ...props
}: React.TdHTMLAttributes<HTMLTableCellElement> & {
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <td className={`py-3.5 px-4 align-middle ${className}`} {...props}>
      {children}
    </td>
  );
}
