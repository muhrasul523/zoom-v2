import React from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface AutosearchOption {
  value: string;
  label: string;
}

interface AutosearchSelectProps {
  id: string;
  label: string;
  value: string;
  options: AutosearchOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  disabledHint?: string;
  helperText?: string;
  error?: string | null;
}

export const AutosearchSelect: React.FC<AutosearchSelectProps> = ({
  id,
  label,
  value,
  options,
  onChange,
  placeholder = 'Ketik untuk mencari...',
  required = false,
  disabled = false,
  disabledHint,
  helperText,
  error,
}) => {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [highlightedIdx, setHighlightedIdx] = React.useState(0);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const listRef = React.useRef<HTMLUListElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const selectedOption = React.useMemo(
    () => options.find((opt) => opt.value === value || opt.label === value) || null,
    [options, value]
  );

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) || opt.value.toLowerCase().includes(q)
    );
  }, [options, query]);

  // Reset highlighted index when query or list changes
  React.useEffect(() => {
    setHighlightedIdx(0);
  }, [query, options.length]);

  // Close when clicking outside
  React.useEffect(() => {
    const onDocMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, []);

  // Keep active keyboard item scrolled into view
  React.useEffect(() => {
    if (!open || !listRef.current) return;
    const activeEl = listRef.current.children[highlightedIdx] as HTMLElement | undefined;
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [highlightedIdx, open]);

  const handleSelect = (opt: AutosearchOption) => {
    onChange(opt.value);
    setOpen(false);
    setQuery('');
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange('');
    setQuery('');
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
      } else {
        setHighlightedIdx((prev) =>
          filtered.length > 0 ? (prev + 1) % filtered.length : 0
        );
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
      } else {
        setHighlightedIdx((prev) =>
          filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
        );
      }
    } else if (e.key === 'Enter') {
      if (open && filtered.length > 0) {
        e.preventDefault();
        handleSelect(filtered[highlightedIdx] || filtered[0]);
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
      setQuery('');
    }
  };

  const displayInputValue = open ? query : selectedOption?.label || value || '';

  return (
    <div ref={containerRef} className="space-y-1.5 relative">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={id}
          className="block text-sm font-semibold text-slate-800 dark:text-slate-100"
        >
          {label}
          {required && <span className="text-red-500 ml-1">*</span>}
        </label>
        {!disabled && options.length > 0 && (
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {options.length} pilihan
          </span>
        )}
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-controls={`${id}-listbox`}
          disabled={disabled}
          value={displayInputValue}
          onFocus={() => {
            if (!disabled) {
              setOpen(true);
              setQuery('');
            }
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={disabled && disabledHint ? disabledHint : placeholder}
          className={`glass-input w-full h-11 pl-10 pr-16 rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 disabled:opacity-60 disabled:cursor-not-allowed ${
            error ? '!border-red-500 dark:!border-red-400' : ''
          }`}
        />

        <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
          {value && !disabled && (
            <button
              type="button"
              onClick={handleClear}
              aria-label="Hapus pilihan"
              className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              if (!disabled) {
                setOpen((prev) => !prev);
                if (!open) inputRef.current?.focus();
              }
            }}
            aria-label="Buka daftar pilihan"
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors disabled:opacity-40"
          >
            <ChevronDown
              className={`w-4 h-4 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
            />
          </button>
        </div>

        {open && !disabled && (
          <ul
            ref={listRef}
            id={`${id}-listbox`}
            role="listbox"
            className="absolute z-40 mt-1.5 w-full max-h-60 overflow-y-auto rounded-xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-slate-200 dark:border-slate-700 shadow-xl py-1.5"
          >
            {filtered.length === 0 ? (
              <li className="px-3.5 py-3 text-sm text-slate-500 dark:text-slate-400 text-center">
                Tidak ada opsi yang cocok dengan "{query}".
              </li>
            ) : (
              filtered.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isHighlighted = idx === highlightedIdx;
                return (
                  <li
                    key={`${opt.value}-${idx}`}
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setHighlightedIdx(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelect(opt);
                    }}
                    className={`px-3.5 py-2.5 text-sm cursor-pointer flex items-center justify-between gap-2 transition-colors ${
                      isHighlighted
                        ? 'bg-sky-50 dark:bg-sky-900/40 text-sky-800 dark:text-sky-200'
                        : 'text-slate-700 dark:text-slate-200'
                    } ${isSelected ? 'font-semibold' : 'font-normal'}`}
                  >
                    <span className="truncate">{opt.label}</span>
                    {isSelected && (
                      <Check className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                    )}
                  </li>
                );
              })
            )}
          </ul>
        )}
      </div>

      {error ? (
        <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>
      ) : disabled && disabledHint ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">{disabledHint}</p>
      ) : helperText ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">{helperText}</p>
      ) : null}
    </div>
  );
};
