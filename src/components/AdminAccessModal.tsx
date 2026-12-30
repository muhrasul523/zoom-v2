import React from 'react';
import { Eye, EyeOff, KeyRound, X } from 'lucide-react';
import { zoomApi } from '../services/zoomApi';
import { DotsWaveLoader } from './ui/LoadingEffects';

interface AdminAccessModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (adminCode: string) => void;
}

export const AdminAccessModal: React.FC<AdminAccessModalProps> = ({
  open,
  onClose,
  onAuthenticated,
}) => {
  const [code, setCode] = React.useState('');
  const [showCode, setShowCode] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (open) {
      setCode('');
      setError(null);
      window.setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = code.trim();
    if (!trimmed) {
      setError('Masukkan kode masuk pengelola terlebih dahulu.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      await zoomApi.verifyAdmin(trimmed);
      onAuthenticated(trimmed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kode masuk tidak sesuai.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-modal-title"
      onClick={onClose}
    >
      <div
        className="glass-surface w-full max-w-md rounded-2xl p-6 sm:p-7 space-y-5 bg-white/95 dark:bg-slate-900/95"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2
              id="admin-modal-title"
              className="text-lg font-bold text-slate-900 dark:text-slate-100"
            >
              Masuk Ruang Pengelola
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Masukkan kode masuk admin untuk mengelola agenda pertemuan, daftar peserta, dan rekap kehadiran.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="admin-access-code"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Kode Masuk Admin
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={inputRef}
                id="admin-access-code"
                type={showCode ? 'text' : 'password'}
                value={code}
                onChange={(e) => {
                  setCode(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Masukkan kode masuk..."
                className="glass-input w-full h-11 pl-10 pr-10 rounded-xl text-sm font-mono-tabular text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={() => setShowCode((v) => !v)}
                aria-label={showCode ? 'Sembunyikan kode' : 'Tampilkan kode'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                {showCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {error && (
              <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={loading}
              className="btn-liquid btn-liquid-primary inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold disabled:opacity-65 whitespace-nowrap"
            >
              {loading ? <DotsWaveLoader /> : null}
              <span>{loading ? 'Memeriksa' : 'Masuk'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
