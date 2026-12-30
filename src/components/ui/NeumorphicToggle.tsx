import React from 'react';

interface NeumorphicToggleProps {
  checked: boolean;
  onChange: (nextChecked: boolean) => void;
  label?: string;
  description?: string;
  ariaLabel?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  thumbIcon?: React.ReactNode;
}

export const NeumorphicToggle: React.FC<NeumorphicToggleProps> = ({
  checked,
  onChange,
  label,
  description,
  ariaLabel,
  disabled = false,
  size = 'md',
  thumbIcon,
}) => {
  const trackSize = size === 'sm' ? 'w-11 h-6' : 'w-12 h-7';
  const thumbSize = size === 'sm' ? 'w-4 h-4' : 'w-5 h-5';
  const translateClass =
    size === 'sm'
      ? checked
        ? 'translate-x-5'
        : 'translate-x-0'
      : checked
      ? 'translate-x-5'
      : 'translate-x-0';

  const switchButton = (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel || label || 'Tombol sakelar'}
      disabled={disabled}
      onClick={() => {
        if (!disabled) onChange(!checked);
      }}
      className={`relative inline-flex items-center p-1 rounded-full shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${trackSize} ${
        checked ? 'neu-track-active' : 'neu-track'
      }`}
    >
      <span
        className={`neu-thumb rounded-full inline-flex items-center justify-center ${thumbSize} ${translateClass}`}
      >
        {thumbIcon}
      </span>
    </button>
  );

  if (!label && !description) {
    return switchButton;
  }

  return (
    <div className="inline-flex items-center gap-3 select-none">
      {switchButton}
      <div
        onClick={() => {
          if (!disabled) onChange(!checked);
        }}
        className="cursor-pointer"
      >
        {label && (
          <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 leading-snug">
            {label}
          </p>
        )}
        {description && (
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
            {description}
          </p>
        )}
      </div>
    </div>
  );
};
