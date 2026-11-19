'use client';

import React, { useId } from 'react';

export interface RadioOption {
  value: string;
  label: React.ReactNode;
  description?: string;
  disabled?: boolean;
}

export interface RadioGroupProps {
  name: string;
  label?: string;
  options: RadioOption[];
  value?: string;
  onChange?: (value: string) => void;
  error?: string;
  orientation?: 'horizontal' | 'vertical';
  className?: string;
}

export function RadioGroup({
  name,
  label,
  options,
  value,
  onChange,
  error,
  orientation = 'vertical',
  className = '',
}: RadioGroupProps) {
  const groupId = useId();

  return (
    <fieldset className={`space-y-2 ${className}`}>
      {label && (
        <legend className="block text-xs font-semibold text-slate-700 tracking-tight mb-1">
          {label}
        </legend>
      )}

      <div
        className={`flex ${
          orientation === 'horizontal'
            ? 'flex-row flex-wrap gap-4'
            : 'flex-col gap-2.5'
        }`}
      >
        {options.map((option, idx) => {
          const radioId = `${groupId}-${option.value || idx}`;
          const isChecked = value === option.value;

          return (
            <div key={option.value} className="flex items-start gap-3">
              <div className="relative flex items-center justify-center mt-0.5">
                <input
                  type="radio"
                  id={radioId}
                  name={name}
                  value={option.value}
                  checked={isChecked}
                  disabled={option.disabled}
                  onChange={() => onChange?.(option.value)}
                  className="peer sr-only"
                />
                <label
                  htmlFor={radioId}
                  aria-hidden="true"
                  className="w-5 h-5 rounded-full border border-slate-300 bg-white flex items-center justify-center cursor-pointer transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--theme-ring,var(--theme-primary))] peer-focus-visible:ring-offset-1 peer-checked:border-[var(--theme-primary)] peer-disabled:bg-slate-100 peer-disabled:cursor-not-allowed"
                >
                  <span
                    className={`w-2.5 h-2.5 rounded-full bg-[var(--theme-primary)] transition-transform ${
                      isChecked ? 'scale-100' : 'scale-0'
                    }`}
                  />
                </label>
              </div>

              <div className="flex flex-col">
                <label
                  htmlFor={radioId}
                  className={`text-sm font-medium text-slate-800 cursor-pointer select-none ${
                    option.disabled ? 'opacity-60 cursor-not-allowed' : ''
                  }`}
                >
                  {option.label}
                </label>
                {option.description && (
                  <p className="text-xs text-slate-500 mt-0.5 leading-normal">
                    {option.description}
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {error && <p className="text-xs text-rose-600 font-medium mt-1">{error}</p>}
    </fieldset>
  );
}
