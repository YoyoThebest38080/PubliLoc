'use client';

import React, { useId } from 'react';
import { Check } from 'lucide-react';

export interface CheckboxProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: React.ReactNode;
  description?: string;
  error?: string;
}

export const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(
  ({ id, label, description, error, className = '', disabled, ...props }, ref) => {
    const generatedId = useId();
    const checkboxId = id || generatedId;

    return (
      <div className={`flex items-start gap-3 ${className}`}>
        <div className="relative flex items-center justify-center mt-0.5">
          <input
            ref={ref}
            type="checkbox"
            id={checkboxId}
            disabled={disabled}
            className="peer sr-only"
            {...props}
          />
          <label
            htmlFor={checkboxId}
            aria-hidden="true"
            className={`w-5 h-5 rounded border border-slate-300 bg-white flex items-center justify-center cursor-pointer transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--theme-ring,var(--theme-primary))] peer-focus-visible:ring-offset-1 peer-checked:bg-[var(--theme-primary)] peer-checked:border-[var(--theme-primary)] peer-disabled:bg-slate-100 peer-disabled:cursor-not-allowed ${
              error ? 'border-rose-400' : ''
            }`}
          >
            <Check
              className="w-3.5 h-3.5 text-white opacity-0 peer-checked:opacity-100 transition-opacity stroke-[3]"
              aria-hidden="true"
            />
          </label>
        </div>

        <div className="flex flex-col">
          <label
            htmlFor={checkboxId}
            className={`text-sm font-medium text-slate-800 cursor-pointer select-none ${
              disabled ? 'opacity-60 cursor-not-allowed' : ''
            }`}
          >
            {label}
          </label>
          {description && (
            <p className="text-xs text-slate-500 mt-0.5 leading-normal">
              {description}
            </p>
          )}
          {error && <p className="text-xs text-rose-600 mt-0.5 font-medium">{error}</p>}
        </div>
      </div>
    );
  }
);

Checkbox.displayName = 'Checkbox';
