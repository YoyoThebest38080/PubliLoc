import React from 'react';
import { AlertCircle, CheckCircle2, Info, AlertTriangle, X } from 'lucide-react';

export type AlertVariant = 'info' | 'success' | 'warning' | 'error';

export interface AlertProps {
  variant?: AlertVariant;
  title?: string;
  children: React.ReactNode;
  onClose?: () => void;
  className?: string;
}

export function Alert({
  variant = 'info',
  title,
  children,
  onClose,
  className = '',
}: AlertProps) {
  const getIcon = () => {
    switch (variant) {
      case 'success':
        return <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />;
      case 'error':
        return <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />;
      case 'warning':
        return <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />;
      case 'info':
      default:
        return <Info className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />;
    }
  };

  const getStyle = () => {
    switch (variant) {
      case 'success':
        return 'bg-emerald-50/80 border-emerald-200 text-emerald-950';
      case 'error':
        return 'bg-rose-50/80 border-rose-200 text-rose-950';
      case 'warning':
        return 'bg-amber-50/80 border-amber-200 text-amber-950';
      case 'info':
      default:
        return 'bg-blue-50/80 border-blue-200 text-blue-950';
    }
  };

  return (
    <div
      role={variant === 'error' ? 'alert' : 'region'}
      aria-live={variant === 'error' ? 'assertive' : 'polite'}
      className={`flex items-start gap-3 p-4 rounded-xl border text-xs leading-relaxed ${getStyle()} ${className}`}
    >
      {getIcon()}
      <div className="flex-1 min-w-0">
        {title && <h4 className="font-bold text-sm tracking-tight mb-0.5">{title}</h4>}
        <div className="text-slate-700 leading-normal">{children}</div>
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer le message"
          className="text-slate-400 hover:text-slate-700 p-1 rounded-md transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}
