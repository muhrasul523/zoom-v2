import React from 'react';
import { Edit3, Loader2, Save, Search, Trash2, UserPlus } from 'lucide-react';
import type { ParticipantRecord } from '../../types/zoom';
import { zoomApi } from '../../services/zoomApi';
import { validateWhatsAppNumber } from '../../utils/whatsapp';
import { formatDateTimeID } from '../../utils/zoomLink';
import { WhatsAppInput } from '../WhatsAppInput';

interface ParticipantsTabProps {
  adminCode: string;
  initialParticipants: ParticipantRecord[];
  onChanged: () => Promise<void>;
}

const EMPTY_FORM = {
  wa_number: '',
  full_name: '',
  default_unit: '',
  default_region: '',
  default_role: '',
  instansi: '',
  notes: '',
};

export const ParticipantsTab: React.FC<ParticipantsTabProps> = ({
  adminCode,
  initialParticipants,
  onChanged,
}) => {
  const [participants, setParticipants] = React.useState<ParticipantRecord[]>(initialParticipants);
  const [loading, setLoading] = React.useState(false);
  const [search, setSearch] = React.useState('');
  const [form, setForm] = React.useState(EMPTY_FORM);
  const [editingWa, setEditingWa] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [deletingWa, setDeletingWa] = React.useState<string | null>(null);
  const [waError, setWaError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  React.useEffect(() => {
    setParticipants(initialParticipants);
  }, [initialParticipants]);

  const reloadList = React.useCallback(async () => {
    setLoading(true);
    try {
      const data = await zoomApi.getParticipants(adminCode);
      setParticipants(data);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal memuat daftar peserta.',
      });
    } finally {
      setLoading(false);
    }
  }, [adminCode]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setWaError(null);

    const check = validateWhatsAppNumber(form.wa_number);
    if (!check.valid) {
      setWaError(check.error || 'Nomor WhatsApp tidak valid.');
      return;
    }
    if (!form.full_name.trim()) {
      setFeedback({ type: 'error', text: 'Nama lengkap peserta wajib diisi.' });
      return;
    }

    setSaving(true);
    try {
      await zoomApi.saveParticipant(adminCode, {
        wa_number: form.wa_number,
        full_name: form.full_name.trim(),
        default_unit: form.default_unit.trim(),
        default_region: form.default_region.trim(),
        default_role: form.default_role.trim(),
        extra_fields: form.instansi.trim() ? { instansi: form.instansi.trim() } : {},
        notes: form.notes.trim(),
      });
      await reloadList();
      await onChanged();
      setForm(EMPTY_FORM);
      setEditingWa(null);
      setFeedback({
        type: 'success',
        text: `Data peserta ${form.wa_number} berhasil disimpan ke sheet PARTICIPANTS.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan data peserta.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (waNumber: string) => {
    setDeletingWa(waNumber);
    setFeedback(null);
    try {
      await zoomApi.deleteParticipant(adminCode, waNumber);
      await reloadList();
      await onChanged();
      if (editingWa === waNumber) {
        setForm(EMPTY_FORM);
        setEditingWa(null);
      }
      setFeedback({ type: 'success', text: `Peserta ${waNumber} berhasil dihapus.` });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menghapus peserta.',
      });
    } finally {
      setDeletingWa(null);
    }
  };

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return participants;
    return participants.filter(
      (p) =>
        p.wa_number.toLowerCase().includes(q) ||
        p.full_name.toLowerCase().includes(q) ||
        p.default_unit.toLowerCase().includes(q) ||
        p.default_region.toLowerCase().includes(q) ||
        p.default_role.toLowerCase().includes(q) ||
        (p.extra_fields?.instansi || '').toLowerCase().includes(q)
    );
  }, [participants, search]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
          Kelola Data Master Peserta (PARTICIPANTS)
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Peserta yang dicatat di sini akan otomatis terisi datanya saat mengetikkan nomor WhatsApp pada form registrasi.
        </p>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl text-xs font-medium border ${
            feedback.type === 'error'
              ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300'
              : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Input / Edit Master Participant Form */}
      <form
        onSubmit={handleSave}
        className="p-5 rounded-2xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 inline-flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
            <span>
              {editingWa ? `Edit Peserta (${editingWa})` : 'Tambah / Perbarui Peserta Manual'}
            </span>
          </h3>
          {editingWa && (
            <button
              type="button"
              onClick={() => {
                setForm(EMPTY_FORM);
                setEditingWa(null);
                setWaError(null);
              }}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              Batal Edit
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <WhatsAppInput
              id="admin-participant-wa"
              label="Nomor WhatsApp (Wajib 628...)"
              value={form.wa_number}
              onChange={(val) => {
                setForm((prev) => ({ ...prev, wa_number: val }));
                if (waError) setWaError(null);
              }}
              externalError={waError}
              helperText="Disimpan sebagai Plain Text (@) di Google Sheets. Ketik 08... akan otomatis dikonversi menjadi 628..."
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Nama Lengkap <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={form.full_name}
              onChange={(e) => setForm((prev) => ({ ...prev, full_name: e.target.value }))}
              placeholder="Contoh: M Hatta"
              className="glass-input w-full h-10 px-3.5 rounded-xl text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Unit Default (Misal: DPP / DPW / DPD)
            </label>
            <input
              type="text"
              value={form.default_unit}
              onChange={(e) => setForm((prev) => ({ ...prev, default_unit: e.target.value }))}
              placeholder="Contoh: DPW"
              className="glass-input w-full h-10 px-3.5 rounded-xl text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Wilayah / Daerah / Bidang Default
            </label>
            <input
              type="text"
              value={form.default_region}
              onChange={(e) => setForm((prev) => ({ ...prev, default_region: e.target.value }))}
              placeholder="Contoh: DPW Aceh"
              className="glass-input w-full h-10 px-3.5 rounded-xl text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Jabatan / Peran Default
            </label>
            <input
              type="text"
              value={form.default_role}
              onChange={(e) => setForm((prev) => ({ ...prev, default_role: e.target.value }))}
              placeholder="Contoh: Ketua Wilayah"
              className="glass-input w-full h-10 px-3.5 rounded-xl text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Divisi / Instansi (opsional)
            </label>
            <input
              type="text"
              value={form.instansi}
              onChange={(e) => setForm((prev) => ({ ...prev, instansi: e.target.value }))}
              placeholder="Contoh: Tim Administrasi Wilayah"
              className="glass-input w-full h-10 px-3.5 rounded-xl text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Catatan (opsional)
            </label>
            <input
              type="text"
              value={form.notes}
              onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
              placeholder="Catatan internal panitia..."
              className="glass-input w-full h-10 px-3.5 rounded-xl text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Save className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>Simpan Peserta</span>
          </button>
        </div>
      </form>

      {/* Search & Table */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nomor WA, nama, atau wilayah..."
              className="glass-input w-full h-10 pl-10 pr-4 rounded-xl text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Menampilkan {filtered.length} dari {participants.length} peserta
          </span>
        </div>

        <div className="overflow-x-auto border border-slate-200/80 dark:border-slate-800 rounded-2xl">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200/80 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-800/60 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4 whitespace-nowrap">Nomor WA</th>
                <th className="py-3 px-4 whitespace-nowrap">Nama Lengkap</th>
                <th className="py-3 px-4 whitespace-nowrap">Unit &amp; Wilayah</th>
                <th className="py-3 px-4 whitespace-nowrap">Jabatan / Catatan</th>
                <th className="py-3 px-4 whitespace-nowrap">Diperbarui</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/80 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    Memuat data peserta...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    Belum ada data peserta yang sesuai.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => (
                  <tr
                    key={p.wa_number}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono-tabular font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {p.wa_number}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-800 dark:text-slate-100 whitespace-nowrap">
                      {p.full_name}
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                      {[p.default_unit, p.default_region].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                      {[p.default_role, p.extra_fields?.instansi, p.notes]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </td>
                    <td className="py-3 px-4 text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                      {formatDateTimeID(p.updated_at)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingWa(p.wa_number);
                            setForm({
                              wa_number: p.wa_number,
                              full_name: p.full_name,
                              default_unit: p.default_unit,
                              default_region: p.default_region,
                              default_role: p.default_role,
                              instansi: p.extra_fields?.instansi || '',
                              notes: p.notes || '',
                            });
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/60"
                          aria-label={`Edit ${p.full_name}`}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={deletingWa === p.wa_number}
                          onClick={() => void handleDelete(p.wa_number)}
                          className="p-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-40"
                          aria-label={`Hapus ${p.full_name}`}
                        >
                          {deletingWa === p.wa_number ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
