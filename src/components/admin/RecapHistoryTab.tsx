import React from 'react';
import { Check, Copy, Download, RefreshCw, Search } from 'lucide-react';
import type {
  JoinHistoryRecord,
  RegistrationRecord,
  ZoomEventSchema,
} from '../../types/zoom';
import { zoomApi } from '../../services/zoomApi';
import { downloadExcelWorkbook } from '../../utils/excel';
import { formatDateTimeID } from '../../utils/zoomLink';
import { SignalSyncLoader } from '../ui/LoadingEffects';

interface RecapHistoryTabProps {
  adminCode: string;
  events: ZoomEventSchema[];
  initialRegistrations: RegistrationRecord[];
  initialHistory: JoinHistoryRecord[];
}

export const RecapHistoryTab: React.FC<RecapHistoryTabProps> = ({
  adminCode,
  events,
  initialRegistrations,
  initialHistory,
}) => {
  const [subTab, setSubTab] = React.useState<'registrations' | 'history'>('registrations');
  const [selectedEventId, setSelectedEventId] = React.useState<string>('');
  const [search, setSearch] = React.useState('');
  const [registrations, setRegistrations] =
    React.useState<RegistrationRecord[]>(initialRegistrations);
  const [history, setHistory] = React.useState<JoinHistoryRecord[]>(initialHistory);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [copiedId, setCopiedId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!selectedEventId) {
      setRegistrations(initialRegistrations);
      setHistory(initialHistory);
    }
  }, [initialRegistrations, initialHistory, selectedEventId]);

  const eventTitleMap = React.useMemo(() => {
    const map: Record<string, string> = {};
    events.forEach((ev) => {
      map[ev.event_id] = ev.title;
    });
    return map;
  }, [events]);

  const loadData = React.useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const [regs, hist] = await Promise.all([
        zoomApi.getRegistrations(adminCode, selectedEventId),
        zoomApi.getHistory(adminCode, selectedEventId),
      ]);
      setRegistrations(regs);
      setHistory(hist);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Belum dapat mengambil data terbaru.');
    } finally {
      setRefreshing(false);
    }
  }, [adminCode, selectedEventId]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredRegistrations = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return registrations;
    return registrations.filter((r) => {
      const answersStr = Object.values(r.answers || {}).join(' ').toLowerCase();
      return (
        r.wa_number.toLowerCase().includes(q) ||
        r.display_name.toLowerCase().includes(q) ||
        answersStr.includes(q)
      );
    });
  }, [registrations, search]);

  const filteredHistory = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return history;
    return history.filter((h) => {
      const answersStr = Object.values(h.answers || {}).join(' ').toLowerCase();
      const statusText = h.join_type === 'REJOIN_UPDATE' ? 'masuk ulang' : 'masuk pertama';
      return (
        h.wa_number.toLowerCase().includes(q) ||
        h.display_name.toLowerCase().includes(q) ||
        statusText.includes(q) ||
        answersStr.includes(q)
      );
    });
  }, [history, search]);

  const metrics = React.useMemo(() => {
    const uniqueCount = registrations.length;
    const totalJoins = history.length;
    const firstJoins = history.filter((h) => h.join_type === 'JOIN_FIRST').length;
    const rejoins = history.filter((h) => h.join_type === 'REJOIN_UPDATE').length;
    return { uniqueCount, totalJoins, firstJoins, rejoins };
  }, [registrations, history]);

  const handleCopyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // abaikan
    }
  };

  const handleExportExcel = () => {
    const slug = selectedEventId || 'semua-agenda';
    const stamp = new Date().toISOString().slice(0, 10);

    if (subTab === 'registrations') {
      const allKeys = Array.from(
        new Set(filteredRegistrations.flatMap((r) => Object.keys(r.answers || {})))
      );
      const headers = [
        'Agenda',
        'Nomor WhatsApp',
        'Nama di Zoom',
        ...allKeys,
        'Jumlah Masuk',
        'Pertama Masuk',
        'Terakhir Masuk',
        'Status',
        'Tautan Zoom',
      ];
      const rows = filteredRegistrations.map((r) => [
        eventTitleMap[r.event_id] || r.event_id,
        r.wa_number,
        r.display_name,
        ...allKeys.map((k) => r.answers?.[k] || ''),
        r.join_count,
        formatDateTimeID(r.first_join_at),
        formatDateTimeID(r.last_join_at),
        r.last_join_type === 'REJOIN_UPDATE' ? 'Masuk Ulang' : 'Masuk Pertama',
        r.zoom_url,
      ]);
      downloadExcelWorkbook(`rekap-kehadiran-${slug}-${stamp}.xlsx`, [
        {
          name: 'Rekap Kehadiran',
          headers,
          rows,
          textColumnIndexes: [1],
        },
      ]);
    } else {
      const headers = [
        'Waktu Masuk',
        'Agenda',
        'Nomor WhatsApp',
        'Keterangan',
        'Nama di Zoom',
        'Tautan Zoom',
      ];
      const rows = filteredHistory.map((h) => [
        formatDateTimeID(h.joined_at),
        eventTitleMap[h.event_id] || h.event_id,
        h.wa_number,
        h.join_type === 'REJOIN_UPDATE' ? 'Masuk Ulang' : 'Masuk Pertama',
        h.display_name,
        h.zoom_url,
      ]);
      downloadExcelWorkbook(`riwayat-masuk-${slug}-${stamp}.xlsx`, [
        {
          name: 'Riwayat Masuk',
          headers,
          rows,
          textColumnIndexes: [2],
        },
      ]);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            Rekap Peserta &amp; Riwayat Masuk
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pantau kehadiran per agenda, salin ulang tautan Zoom peserta, atau unduh daftar langsung dalam format Microsoft Excel (.xlsx).
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={refreshing}
            className="btn-liquid btn-liquid-subtle inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap disabled:opacity-60"
          >
            {refreshing ? (
              <SignalSyncLoader className="text-sky-600 dark:text-sky-400" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{refreshing ? 'Memperbarui...' : 'Perbarui'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            disabled={
              subTab === 'registrations'
                ? filteredRegistrations.length === 0
                : filteredHistory.length === 0
            }
            className="btn-liquid btn-liquid-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl disabled:opacity-50 text-xs font-semibold whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>Unduh Excel (.xlsx)</span>
          </button>
        </div>
      </div>

      {/* Ringkasan Angka Kehadiran */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80 dark:divide-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-2xl bg-slate-50/70 dark:bg-slate-900/40 overflow-hidden">
        <div className="p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Peserta Terdaftar</p>
          <p className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-slate-50">
            {metrics.uniqueCount}
          </p>
        </div>
        <div className="p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Masuk Zoom</p>
          <p className="text-2xl font-bold font-mono-tabular text-sky-700 dark:text-sky-400">
            {metrics.totalJoins}
          </p>
        </div>
        <div className="p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Masuk Pertama</p>
          <p className="text-2xl font-bold font-mono-tabular text-emerald-700 dark:text-emerald-400">
            {metrics.firstJoins}
          </p>
        </div>
        <div className="p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Masuk Ulang</p>
          <p className="text-2xl font-bold font-mono-tabular text-amber-700 dark:text-amber-400">
            {metrics.rejoins}
          </p>
        </div>
      </div>

      {/* Pilihan Tampilan & Pencarian */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 self-start">
          <button
            type="button"
            onClick={() => setSubTab('registrations')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              subTab === 'registrations'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Rekap Peserta ({filteredRegistrations.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              subTab === 'history'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Riwayat Masuk ({filteredHistory.length})
          </button>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1 md:justify-end">
          <select
            value={selectedEventId}
            onChange={(e) => setSelectedEventId(e.target.value)}
            className="glass-input h-10 px-3 rounded-xl text-xs font-medium text-slate-900 dark:text-slate-100 sm:w-60"
          >
            <option value="" className="bg-white dark:bg-slate-900">
              Semua Agenda
            </option>
            {events.map((ev) => (
              <option key={ev.event_id} value={ev.event_id} className="bg-white dark:bg-slate-900">
                {ev.title}
              </option>
            ))}
          </select>

          <div className="relative sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nomor WA atau nama..."
              className="glass-input w-full h-10 pl-9 pr-3.5 rounded-xl text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs font-medium text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Tabel Data */}
      <div className="overflow-x-auto border border-slate-200/80 dark:border-slate-800 rounded-2xl">
        {subTab === 'registrations' ? (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200/80 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-800/60 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4 whitespace-nowrap">Nomor WA</th>
                <th className="py-3 px-4 whitespace-nowrap">Nama di Zoom</th>
                <th className="py-3 px-4 whitespace-nowrap">Agenda &amp; Rincian</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Masuk</th>
                <th className="py-3 px-4 whitespace-nowrap">Terakhir Masuk</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Tindakan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/80 text-xs">
              {filteredRegistrations.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    Belum ada peserta yang tercatat pada pilihan ini.
                  </td>
                </tr>
              ) : (
                filteredRegistrations.map((reg) => (
                  <tr
                    key={reg.registration_id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono-tabular font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {reg.wa_number}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100">
                      {reg.display_name}
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                      <div className="font-medium text-slate-800 dark:text-slate-200">
                        {eventTitleMap[reg.event_id] || reg.event_id}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {Object.entries(reg.answers || {})
                          .filter(([, v]) => Boolean(v))
                          .map(([, v]) => v)
                          .join(' · ') || '—'}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {reg.join_count}x
                    </td>
                    <td className="py-3 px-4 text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                      {formatDateTimeID(reg.last_join_at)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => void handleCopyText(reg.registration_id, reg.zoom_url)}
                        className="btn-liquid btn-liquid-subtle inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap"
                      >
                        {copiedId === reg.registration_id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span>Disalin</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5 shrink-0" />
                            <span>Salin Tautan</span>
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200/80 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-800/60 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4 whitespace-nowrap">Waktu Masuk</th>
                <th className="py-3 px-4 whitespace-nowrap">Nomor WA</th>
                <th className="py-3 px-4 whitespace-nowrap">Keterangan</th>
                <th className="py-3 px-4 whitespace-nowrap">Nama di Zoom</th>
                <th className="py-3 px-4 whitespace-nowrap">Agenda</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Tautan Zoom</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/80 text-xs">
              {filteredHistory.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    Belum ada riwayat masuk yang tercatat.
                  </td>
                </tr>
              ) : (
                filteredHistory.map((item) => (
                  <tr
                    key={item.history_id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                      {formatDateTimeID(item.joined_at)}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {item.wa_number}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={
                          item.join_type === 'REJOIN_UPDATE'
                            ? 'font-semibold text-amber-700 dark:text-amber-400'
                            : 'font-semibold text-emerald-700 dark:text-emerald-400'
                        }
                      >
                        {item.join_type === 'REJOIN_UPDATE' ? 'Masuk Ulang' : 'Masuk Pertama'}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-800 dark:text-slate-100">
                      {item.display_name}
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                      {eventTitleMap[item.event_id] || item.event_id}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => void handleCopyText(item.history_id, item.zoom_url)}
                        className="btn-liquid btn-liquid-subtle inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap"
                      >
                        {copiedId === item.history_id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span>Disalin</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5 shrink-0" />
                            <span>Salin Tautan</span>
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
