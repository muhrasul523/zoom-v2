import React from 'react';
import {
  Calendar,
  Check,
  Copy,
  ExternalLink,
  Info,
  Loader2,
  RefreshCw,
  UserCheck,
  Video,
} from 'lucide-react';
import type {
  FormFieldSchema,
  LookupParticipantResult,
  SubmitRegistrationResult,
  ZoomEventSchema,
} from '../types/zoom';
import { zoomApi } from '../services/zoomApi';
import { validateWhatsAppNumber } from '../utils/whatsapp';
import {
  formatDateTimeID,
  parseOptionEntry,
  renderDisplayName,
} from '../utils/zoomLink';
import { WhatsAppInput } from './WhatsAppInput';
import { AutosearchSelect, type AutosearchOption } from './AutosearchSelect';

interface PublicRegistrationViewProps {
  events: ZoomEventSchema[];
  loadingEvents: boolean;
  selectedEventId: string;
  onSelectEvent: (eventId: string) => void;
  orgName: string;
  warningMessage?: string | null;
}

export const PublicRegistrationView: React.FC<PublicRegistrationViewProps> = ({
  events,
  loadingEvents,
  selectedEventId,
  onSelectEvent,
  orgName,
  warningMessage,
}) => {
  const activeEvent = React.useMemo(
    () => events.find((e) => e.event_id === selectedEventId) || events[0] || null,
    [events, selectedEventId]
  );

  const [waNumber, setWaNumber] = React.useState('');
  const [answers, setAnswers] = React.useState<Record<string, string>>({});
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);

  const [lookupLoading, setLookupLoading] = React.useState(false);
  const [lookupResult, setLookupResult] = React.useState<LookupParticipantResult | null>(null);
  const lastLookedUpKeyRef = React.useRef<string>('');

  const [submitting, setSubmitting] = React.useState(false);
  const [submitResult, setSubmitResult] = React.useState<SubmitRegistrationResult | null>(null);
  const [copiedKey, setCopiedKey] = React.useState<'link' | 'name' | null>(null);

  // Reset form when switching event
  React.useEffect(() => {
    setAnswers({});
    setFieldErrors({});
    setFormError(null);
    setSubmitResult(null);
    setLookupResult(null);
    lastLookedUpKeyRef.current = '';
  }, [activeEvent?.event_id]);

  // Ambil daftar opsi (beserta parsing alias Label | NilaiZoom) berdasarkan field & parent value
  const getOptionsForField = React.useCallback(
    (
      field: FormFieldSchema,
      currentAnswers: Record<string, string>
    ): Array<AutosearchOption & { zoomValue: string }> => {
      if (!activeEvent) return [];

      let rawList: string[] = [];
      if (field.parent_field_key) {
        const parentVal = (currentAnswers[field.parent_field_key] || '').trim();
        if (!parentVal) return [];
        const depByParent = activeEvent.dependent_options?.[field.field_key] || {};
        // Pencocokan case-insensitive untuk parent_value
        const exactKey = Object.keys(depByParent).find(
          (k) => k.toLowerCase() === parentVal.toLowerCase()
        );
        rawList = exactKey ? depByParent[exactKey] || [] : [];
      } else {
        rawList = field.options || [];
      }

      return rawList.map((raw) => {
        const parsed = parseOptionEntry(raw);
        return {
          value: parsed.label,
          label: parsed.label,
          zoomValue: parsed.zoomValue,
        };
      });
    },
    [activeEvent]
  );

  // Auto-fill cerdas: isi parent fields dulu, baru dependent child fields
  const applyLookupPrefill = React.useCallback(
    (res: LookupParticipantResult) => {
      if (!activeEvent || !res.found) return;
      const prefill = res.answers || {};

      setAnswers((prev) => {
        const next: Record<string, string> = { ...prev };

        // Pass 1: Root / non-dependent fields
        const rootFields = activeEvent.fields.filter((f) => !f.parent_field_key);
        rootFields.forEach((field) => {
          const matchedVal =
            prefill[field.field_key] ||
            (field.field_key === 'nama' ? prefill.nama_lengkap || prefill.full_name : '') ||
            '';
          if (!matchedVal) return;

          if (field.field_type === 'text' || field.field_type === 'number') {
            next[field.field_key] = matchedVal;
          } else {
            const allowed = getOptionsForField(field, next);
            if (allowed.length === 0) {
              next[field.field_key] = matchedVal;
            } else {
              const found = allowed.find(
                (o) =>
                  o.label.toLowerCase() === matchedVal.toLowerCase() ||
                  o.zoomValue.toLowerCase() === matchedVal.toLowerCase()
              );
              if (found) next[field.field_key] = found.value;
            }
          }
        });

        // Pass 2: Dependent fields (parent sudah terisi sehingga cascading filter cocok)
        const childFields = activeEvent.fields.filter((f) => Boolean(f.parent_field_key));
        childFields.forEach((field) => {
          const candidate =
            prefill[field.field_key] ||
            (field.field_key === 'wilayah_daerah' ? prefill.wilayah || prefill.daerah : '') ||
            '';
          if (!candidate) return;
          const allowed = getOptionsForField(field, next);
          if (allowed.length === 0) {
            next[field.field_key] = candidate;
            return;
          }
          const exact = allowed.find(
            (opt) =>
              opt.label.toLowerCase() === candidate.toLowerCase() ||
              opt.zoomValue.toLowerCase() === candidate.toLowerCase()
          );
          if (exact) {
            next[field.field_key] = exact.value;
          }
        });

        return next;
      });
      setFieldErrors({});
    },
    [activeEvent, getOptionsForField]
  );

  const runParticipantLookup = React.useCallback(
    async (wa: string, force = false) => {
      if (!activeEvent) return;
      const check = validateWhatsAppNumber(wa);
      if (!check.valid) return;

      const cacheKey = `${activeEvent.event_id}::${wa}`;
      if (!force && lastLookedUpKeyRef.current === cacheKey) return;
      lastLookedUpKeyRef.current = cacheKey;

      setLookupLoading(true);
      try {
        const res = await zoomApi.lookupParticipant(wa, activeEvent.event_id);
        setLookupResult(res);
        if (res.found) {
          applyLookupPrefill(res);
        }
      } catch {
        // Biarkan peserta tetap bisa mengisi manual jika lookup gagal
      } finally {
        setLookupLoading(false);
      }
    },
    [activeEvent, applyLookupPrefill]
  );

  // Debounced lookup saat nomor WA valid selesai diketik
  React.useEffect(() => {
    const check = validateWhatsAppNumber(waNumber);
    if (!check.valid || !activeEvent) {
      if (lookupResult) setLookupResult(null);
      return;
    }

    const timer = window.setTimeout(() => {
      void runParticipantLookup(waNumber);
    }, 450);

    return () => window.clearTimeout(timer);
  }, [waNumber, activeEvent?.event_id, runParticipantLookup]);

  const handleFieldChange = (fieldKey: string, value: string) => {
    if (!activeEvent) return;
    setAnswers((prev) => {
      const next: Record<string, string> = { ...prev, [fieldKey]: value };

      // Reset dependent child fields jika nilai parent berubah & pilihan lama tidak cocok lagi
      activeEvent.fields.forEach((f) => {
        if (f.parent_field_key === fieldKey) {
          const validOptions = getOptionsForField(f, next);
          const currentChild = next[f.field_key] || '';
          const stillValid = validOptions.some((o) => o.value === currentChild);
          if (!stillValid) {
            next[f.field_key] = '';
          }
        }
      });

      return next;
    });

    setFieldErrors((prev) => {
      if (!prev[fieldKey]) return prev;
      const copy = { ...prev };
      delete copy[fieldKey];
      return copy;
    });
  };

  // Pratinjau nama tampilan Zoom (otomatis menerapkan alias Zoom jika ada)
  const liveDisplayNamePreview = React.useMemo(() => {
    if (!activeEvent) return '';
    const hasAnyAnswer = Object.values(answers).some((v) => v.trim().length > 0);
    if (!hasAnyAnswer) return '';

    const resolvedAnswers: Record<string, string> = {};
    activeEvent.fields.forEach((field) => {
      const rawVal = (answers[field.field_key] || '').trim();
      if (!rawVal) {
        resolvedAnswers[field.field_key] = '';
        return;
      }
      if (field.field_type === 'text' || field.field_type === 'number') {
        resolvedAnswers[field.field_key] = rawVal;
      } else {
        const opts = getOptionsForField(field, answers);
        const match = opts.find((o) => o.value === rawVal);
        resolvedAnswers[field.field_key] = match ? match.zoomValue : rawVal;
      }
    });

    return renderDisplayName(activeEvent.rename_template, resolvedAnswers, waNumber);
  }, [activeEvent, answers, waNumber, getOptionsForField]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEvent) return;

    setFormError(null);
    const nextErrors: Record<string, string> = {};

    const waCheck = validateWhatsAppNumber(waNumber);
    if (!waCheck.valid) {
      nextErrors.wa_number = waCheck.error || 'Nomor WhatsApp tidak valid.';
    }

    activeEvent.fields.forEach((field) => {
      const val = (answers[field.field_key] || '').trim();
      if (field.required && !val) {
        nextErrors[field.field_key] = `${field.label} wajib diisi.`;
      }
    });

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setFormError('Mohon lengkapi seluruh kolom yang wajib diisi dengan benar.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await zoomApi.submitRegistration({
        event_id: activeEvent.event_id,
        wa_number: waNumber,
        answers,
      });
      setSubmitResult(result);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal memproses registrasi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = async (text: string, type: 'link' | 'name') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(type);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopiedKey(type);
      window.setTimeout(() => setCopiedKey(null), 2000);
    }
  };

  if (loadingEvents) {
    return (
      <div className="max-w-2xl mx-auto py-16 px-4">
        <div className="glass-surface rounded-2xl p-8 space-y-5 animate-pulse">
          <div className="h-4 w-44 bg-slate-200 dark:bg-slate-800 rounded" />
          <div className="h-8 w-3/4 bg-slate-200 dark:bg-slate-800 rounded" />
          <div className="h-4 w-full bg-slate-200 dark:bg-slate-800 rounded" />
          <div className="h-12 w-full bg-slate-200 dark:bg-slate-800 rounded-xl mt-6" />
          <div className="h-11 w-full bg-slate-200 dark:bg-slate-800 rounded-xl" />
        </div>
      </div>
    );
  }

  if (!activeEvent) {
    return (
      <div className="max-w-2xl mx-auto py-16 px-4">
        <div className="glass-surface rounded-2xl p-10 text-center space-y-3">
          <Video className="w-8 h-8 text-slate-400 mx-auto" />
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Belum Ada Agenda Rapat Aktif
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
            Saat ini belum tersedia agenda Zoom yang dibuka untuk registrasi. Hubungi panitia atau buka panel admin untuk membuat agenda baru.
          </p>
        </div>
      </div>
    );
  }

  const lookupStatusNote = (() => {
    if (lookupLoading) return 'Mencari data peserta berdasarkan nomor WhatsApp...';
    if (!lookupResult) return null;
    if (lookupResult.found && lookupResult.source === 'event_registration') {
      const count = lookupResult.join_count || 1;
      return `Data ditemukan dari registrasi Anda sebelumnya (${count}x gabung). Periksa kembali atau perbarui jika perlu.`;
    }
    if (lookupResult.found && lookupResult.source === 'recent_registration') {
      return 'Data ditemukan dari riwayat agenda sebelumnya dan telah diisi otomatis.';
    }
    if (lookupResult.found && lookupResult.source === 'participant_master') {
      return 'Data peserta terdaftar ditemukan dan telah diisi otomatis.';
    }
    return 'Nomor belum tercatat sebelumnya — silakan lengkapi formulir di bawah ini.';
  })();

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6">
      {warningMessage && (
        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-xs font-medium text-amber-800 dark:text-amber-300">
          {warningMessage}
        </div>
      )}

      {/* Agenda Selector & Header Summary */}
      <section className="space-y-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-slate-500 dark:text-slate-400">
            {orgName && <span>{orgName}</span>}
            {orgName && activeEvent.schedule_text && <span aria-hidden="true">·</span>}
            {activeEvent.schedule_text && (
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <Calendar className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                <span>{activeEvent.schedule_text}</span>
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            {activeEvent.title}
          </h1>
          {activeEvent.description && (
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
              {activeEvent.description}
            </p>
          )}
        </div>

        {events.length > 1 && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
            <label
              htmlFor="event-selector"
              className="text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap"
            >
              Pilih Agenda Rapat:
            </label>
            <select
              id="event-selector"
              value={activeEvent.event_id}
              onChange={(e) => onSelectEvent(e.target.value)}
              className="glass-input h-10 px-3.5 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 sm:max-w-md w-full"
            >
              {events.map((ev) => (
                <option key={ev.event_id} value={ev.event_id} className="bg-white dark:bg-slate-900">
                  {ev.title}
                </option>
              ))}
            </select>
          </div>
        )}
      </section>

      {/* Registration Result OR Dynamic Form */}
      {submitResult ? (
        <section className="glass-surface rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="space-y-1.5 border-b border-slate-200/80 dark:border-slate-800 pb-5">
            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 text-sm font-semibold">
              <UserCheck className="w-4 h-4 shrink-0" />
              <span>
                {submitResult.join_type === 'REJOIN_UPDATE'
                  ? 'Data Diperbarui — Siap Gabung Ulang'
                  : 'Registrasi Berhasil Tercatat'}
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-50">
              Akses Ruang Zoom Siap Digunakan
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              WA {submitResult.wa_number} · Kunjungan ke-{submitResult.join_count} ·{' '}
              {formatDateTimeID(submitResult.joined_at)}
            </p>
          </div>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Format Nama Tampilan Zoom Anda
              </p>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-slate-100/80 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70">
                <p className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100 break-words">
                  {submitResult.display_name}
                </p>
                <button
                  type="button"
                  onClick={() => void handleCopy(submitResult.display_name, 'name')}
                  className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  {copiedKey === 'name' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>Nama Disalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 shrink-0" />
                      <span>Salin Nama</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Tautan Zoom Telkomsel (Auto-Rename uname)
              </p>
              <div className="p-3.5 rounded-xl bg-slate-100/80 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70">
                <p className="text-xs font-mono-tabular text-slate-700 dark:text-slate-300 break-all leading-relaxed">
                  {submitResult.zoom_url}
                </p>
              </div>
            </div>

            {/* Primary CTA + Secondary Actions */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
              <a
                href={submitResult.zoom_url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold shadow-sm transition-colors whitespace-nowrap"
              >
                <Video className="w-4 h-4 shrink-0" />
                <span>Buka Zoom Sekarang</span>
                <ExternalLink className="w-4 h-4 shrink-0 opacity-85" />
              </a>

              <button
                type="button"
                onClick={() => void handleCopy(submitResult.zoom_url, 'link')}
                className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900/80 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                {copiedKey === 'link' ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Link Disalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 shrink-0" />
                    <span>Salin Link</span>
                  </>
                )}
              </button>
            </div>

            {/* Concise Zoom client uname notice */}
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-slate-50/90 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
              <p>
                Catatan: Sebagian aplikasi klien Zoom (terutama versi ponsel atau perangkat yang sudah login akun Zoom) dapat mengabaikan parameter nama otomatis (<span className="font-mono-tabular">uname</span>). Jika nama belum berubah otomatis saat masuk, klik <strong>Salin Nama</strong> di atas lalu tempel di menu Rename Zoom.
              </p>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setSubmitResult(null)}
                className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-sky-700 dark:hover:text-sky-400 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                <span>Ubah Data atau Gabung Ulang</span>
              </button>
            </div>
          </div>
        </section>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="glass-surface rounded-2xl p-6 sm:p-8 space-y-6">
          {/* Step 1: WhatsApp Input at the very top */}
          <div className="pb-6 border-b border-slate-200/80 dark:border-slate-800 space-y-2">
            <WhatsAppInput
              id="public-wa-number"
              label="Nomor WhatsApp Aktif"
              value={waNumber}
              onChange={(val) => {
                setWaNumber(val);
                setFieldErrors((prev) => {
                  if (!prev.wa_number) return prev;
                  const next = { ...prev };
                  delete next.wa_number;
                  return next;
                });
              }}
              onBlur={() => void runParticipantLookup(waNumber)}
              loading={lookupLoading}
              statusNote={lookupStatusNote}
              statusVariant={
                lookupResult?.found ? 'success' : lookupLoading ? 'info' : 'neutral'
              }
              externalError={fieldErrors.wa_number || null}
            />
          </div>

          {/* Step 2: 100% Dynamic Fields (text, number, radio, select, autosearch) */}
          <div className="space-y-5">
            {activeEvent.fields.map((field) => {
              const value = answers[field.field_key] || '';
              const error = fieldErrors[field.field_key] || null;
              const parentField = field.parent_field_key
                ? activeEvent.fields.find((f) => f.field_key === field.parent_field_key)
                : null;
              const parentValue = field.parent_field_key
                ? (answers[field.parent_field_key] || '').trim()
                : '';
              const isWaitingParent = Boolean(field.parent_field_key && !parentValue);
              const options = getOptionsForField(field, answers);

              if (field.field_type === 'autosearch') {
                return (
                  <AutosearchSelect
                    key={field.field_id}
                    id={`fld-${field.field_key}`}
                    label={field.label}
                    value={value}
                    options={options}
                    onChange={(val) => handleFieldChange(field.field_key, val)}
                    placeholder={field.placeholder || `Cari ${field.label.toLowerCase()}...`}
                    required={field.required}
                    disabled={isWaitingParent}
                    disabledHint={
                      parentField
                        ? `Pilih ${parentField.label} terlebih dahulu untuk memuat daftar opsi.`
                        : 'Pilih induk terlebih dahulu.'
                    }
                    error={error}
                  />
                );
              }

              if (field.field_type === 'radio') {
                return (
                  <fieldset key={field.field_id} className="space-y-2">
                    <legend className="block text-sm font-semibold text-slate-800 dark:text-slate-100">
                      {field.label}
                      {field.required && <span className="text-red-500 ml-1">*</span>}
                    </legend>
                    {isWaitingParent ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                        {parentField
                          ? `Pilih ${parentField.label} terlebih dahulu untuk melihat pilihan.`
                          : 'Pilih induk terlebih dahulu.'}
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {options.map((opt, idx) => {
                          const checked = value === opt.value;
                          return (
                            <label
                              key={`${opt.value}-${idx}`}
                              className={`flex items-center gap-2.5 min-h-[44px] px-3.5 py-2.5 rounded-xl border text-sm font-medium cursor-pointer transition-colors ${
                                checked
                                  ? 'border-sky-600 dark:border-sky-400 bg-sky-50/90 dark:bg-sky-950/50 text-sky-900 dark:text-sky-100'
                                  : 'border-slate-200/90 dark:border-slate-700/80 bg-white/70 dark:bg-slate-900/50 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600'
                              }`}
                            >
                              <input
                                type="radio"
                                name={`fld-${field.field_key}`}
                                value={opt.value}
                                checked={checked}
                                onChange={() => handleFieldChange(field.field_key, opt.value)}
                                className="w-4 h-4 text-sky-600 border-slate-300 focus:ring-sky-500 shrink-0"
                              />
                              <span className="leading-snug">{opt.label}</span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                    {error && (
                      <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>
                    )}
                  </fieldset>
                );
              }

              if (field.field_type === 'select') {
                return (
                  <div key={field.field_id} className="space-y-1.5">
                    <label
                      htmlFor={`fld-${field.field_key}`}
                      className="block text-sm font-semibold text-slate-800 dark:text-slate-100"
                    >
                      {field.label}
                      {field.required && <span className="text-red-500 ml-1">*</span>}
                    </label>
                    <select
                      id={`fld-${field.field_key}`}
                      disabled={isWaitingParent}
                      value={value}
                      onChange={(e) => handleFieldChange(field.field_key, e.target.value)}
                      className={`glass-input w-full h-11 px-3.5 rounded-xl text-sm text-slate-900 dark:text-slate-100 disabled:opacity-60 ${
                        error ? '!border-red-500 dark:!border-red-400' : ''
                      }`}
                    >
                      <option value="" className="bg-white dark:bg-slate-900">
                        {isWaitingParent && parentField
                          ? `Pilih ${parentField.label} terlebih dahulu`
                          : field.placeholder || `Pilih ${field.label}`}
                      </option>
                      {options.map((opt, idx) => (
                        <option
                          key={`${opt.value}-${idx}`}
                          value={opt.value}
                          className="bg-white dark:bg-slate-900"
                        >
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    {error && (
                      <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>
                    )}
                  </div>
                );
              }

              return (
                <div key={field.field_id} className="space-y-1.5">
                  <label
                    htmlFor={`fld-${field.field_key}`}
                    className="block text-sm font-semibold text-slate-800 dark:text-slate-100"
                  >
                    {field.label}
                    {field.required && <span className="text-red-500 ml-1">*</span>}
                  </label>
                  <input
                    id={`fld-${field.field_key}`}
                    type={field.field_type === 'number' ? 'number' : 'text'}
                    inputMode={field.field_type === 'number' ? 'numeric' : 'text'}
                    value={value}
                    onChange={(e) => handleFieldChange(field.field_key, e.target.value)}
                    placeholder={field.placeholder || `Masukkan ${field.label.toLowerCase()}`}
                    className={`glass-input w-full h-11 px-4 rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 ${
                      field.field_type === 'number' ? 'font-mono-tabular' : ''
                    } ${error ? '!border-red-500 dark:!border-red-400' : ''}`}
                  />
                  {error && (
                    <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>
                  )}
                </div>
              );
            })}
          </div>

          {/* Live Zoom Display Name Preview */}
          {liveDisplayNamePreview && (
            <div className="pt-2">
              <div className="px-4 py-3 rounded-xl bg-slate-100/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Pratinjau Nama Zoom:
                </span>
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 break-words">
                  {liveDisplayNamePreview}
                </span>
              </div>
            </div>
          )}

          {formError && (
            <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs font-medium text-red-700 dark:text-red-300">
              {formError}
            </div>
          )}

          <div className="pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="w-full h-12 inline-flex items-center justify-center gap-2.5 px-6 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-semibold shadow-sm transition-colors whitespace-nowrap"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Menyiapkan Link Zoom...</span>
                </>
              ) : (
                <>
                  <Video className="w-4 h-4 shrink-0" />
                  <span>
                    {lookupResult?.already_registered_in_event
                      ? 'Perbarui Data & Gabung Zoom'
                      : 'Daftar & Dapatkan Link Zoom'}
                  </span>
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
