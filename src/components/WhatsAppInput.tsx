import React from 'react';
import { CheckCircle2, AlertCircle } from 'lucide-react';
import { sanitizeWhatsAppInput, validateWhatsAppNumber } from '../utils/whatsapp';
import { SignalSyncLoader } from './ui/LoadingEffects';

interface WhatsAppInputProps {
  id: string;
  label?: string;
  value: string;
  onChange: (cleanValue: string) => void;
  onBlur?: () => void;
  required?: boolean;
  disabled?: boolean;
  loading?: boolean;
  helperText?: string;
  statusNote?: string | null;
  statusVariant?: 'info' | 'success' | 'neutral';
  externalError?: string | null;
  placeholder?: string;
}

export const WhatsAppInput: React.FC<WhatsAppInputProps> = ({
  id,
  label = 'Nomor WhatsApp',
  value,
  onChange,
  onBlur,
  required = true,
  disabled = false,
  loading = false,
  helperText = 'Masukkan angka saja (contoh: 081234567890). Awalan 08 otomatis diubah menjadi 628.',
  statusNote,
  statusVariant = 'neutral',
  externalError,
  placeholder = 'Contoh: 081234567890 atau 6281234567890',
}) => {
  const [touched, setTouched] = React.useState(false);

  const validation = validateWhatsAppNumber(value);
  const showError =
    externalError || (touched && value.length > 0 && !validation.valid ? validation.error : null);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const clean = sanitizeWhatsAppInput(e.target.value);
    onChange(clean);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text');
    const clean = sanitizeWhatsAppInput(pasted);
    onChange(clean);
    setTouched(true);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const allowedControlKeys = [
      'Backspace',
      'Delete',
      'Tab',
      'Escape',
      'Enter',
      'ArrowLeft',
      'ArrowRight',
      'ArrowUp',
      'ArrowDown',
      'Home',
      'End',
    ];
    if (allowedControlKeys.includes(e.key)) return;
    if (!/^\d$/.test(e.key)) {
      e.preventDefault();
    }
  };

  const handleBlur = () => {
    setTouched(true);
    onBlur?.();
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={id}
          className="block text-sm font-semibold text-slate-800 dark:text-slate-100"
        >
          {label}
          {required && <span className="text-red-500 ml-1">*</span>}
        </label>
        <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
          {value.length > 0 ? `${value.length} angka` : 'Diawali 628'}
        </span>
      </div>

      <div className="relative">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="tel"
          disabled={disabled}
          value={value}
          onChange={handleChange}
          onPaste={handlePaste}
          onKeyDown={handleKeyDown}
          onBlur={handleBlur}
          placeholder={placeholder}
          aria-invalid={Boolean(showError)}
          className={`glass-input w-full h-12 pl-4 pr-11 rounded-xl text-base font-mono-tabular text-slate-900 dark:text-slate-100 placeholder:font-sans placeholder:text-sm placeholder:text-slate-400 dark:placeholder:text-slate-500 disabled:opacity-60 ${
            showError
              ? '!border-red-500 dark:!border-red-400'
              : validation.valid
              ? '!border-emerald-500/70 dark:!border-emerald-400/60'
              : ''
          }`}
        />

        <div className="absolute right-3.5 top-1/2 -translate-y-1/2 flex items-center pointer-events-none">
          {loading ? (
            <SignalSyncLoader className="text-sky-600 dark:text-sky-400" />
          ) : showError ? (
            <AlertCircle className="w-4 h-4 text-red-500 dark:text-red-400" />
          ) : validation.valid ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          ) : null}
        </div>
      </div>

      {showError ? (
        <p className="text-xs font-medium text-red-600 dark:text-red-400 flex items-start gap-1.5">
          <span>{showError}</span>
        </p>
      ) : statusNote ? (
        <p
          className={`text-xs font-medium ${
            statusVariant === 'success'
              ? 'text-emerald-700 dark:text-emerald-400'
              : statusVariant === 'info'
              ? 'text-sky-700 dark:text-sky-300'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          {statusNote}
        </p>
      ) : helperText ? (
        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          {helperText}
        </p>
      ) : null}
    </div>
  );
};
