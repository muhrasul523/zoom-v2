import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  Copy,
  ExternalLink,
  Info,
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
  buildTelkomselZoomUrl,
  formatDateTimeID,
  parseOptionEntry,
  renderDisplayName,
} from '../utils/zoomLink';
import { WhatsAppInput } from './WhatsAppInput';
import { AutosearchSelect, type AutosearchOption } from './AutosearchSelect';
import { DotsWaveLoader, SlidingPuzzleLoader } from './ui/LoadingEffects';

interface PublicRegistrationViewProps {
  events: ZoomEventSchema[];
  loadingEvents: boolean;
  selectedEventId: string;
  onSelectEvent: (eventId: string) => void;
  orgName: string;
  warningMessage?: string | null;
}

type PublicStep = 'wa' | 'form' | 'done';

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

  const [step, setStep] = React.useState<PublicStep>('wa');
  const [waNumber, setWaNumber] = React.useState('');
  const [waError, setWaError] = React.useState<string | null>(null);
  const [answers, setAnswers] = React.useState<Record<string, string>>({});
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [checkingStep, setCheckingStep] = React.useState(false);

  const [lookupResult, setLookupResult] = React.useState<LookupParticipantResult | null>(null);
  const [submitResult, setSubmitResult] = React.useState<SubmitRegistrationResult | null>(null);
  const [copiedKey, setCopiedKey] = React.useState<'link' | 'name' | null>(null);
  const userEditedFieldsRef = React.useRef<Set<string>>(new Set());

  React.useEffect(() => {
    setStep('wa');
    setAnswers({});
    setFieldErrors({});
    setFormError(null);
    setWaError(null);
    setSubmitResult(null);
    setLookupResult(null);
    userEditedFieldsRef.current.clear();
  }, [activeEvent?.event_id]);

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

  const applyLookupPrefill = React.useCallback(
    (res: LookupParticipantResult, respectUserEdits = false) => {
      if (!activeEvent || !res.found) return;
      const prefill = res.answers || {};

      setAnswers((prev) => {
        const next: Record<string, string> = { ...prev };

        // Proses berurutan dari atas ke bawah agar pilihan bertingkat banyak level
        // (misal 4 tingkat: Provinsi -> Kabupaten -> Kecamatan -> Desa) terisi berantai
        activeEvent.fields.forEach((field) => {
          if (respectUserEdits && userEditedFieldsRef.current.has(field.field_key)) return;

          const matchedVal =
            prefill[field.field_key] ||
            (field.field_key === 'nama' ? prefill.nama_lengkap || prefill.full_name : '') ||
            (field.field_key === 'wilayah_daerah' ? prefill.wilayah || prefill.daerah : '') ||
            '';
          if (!matchedVal) return;

          if (field.field_type === 'text' || field.field_type === 'number') {
            next[field.field_key] =
              field.field_type === 'text' && field.auto_uppercase
                ? matchedVal.toUpperCase()
                : matchedVal;
            return;
          }

          // Jika pertanyaan bertingkat tetapi induknya belum terisi, lewati agar tidak janggal
          if (field.parent_field_key && !(next[field.parent_field_key] || '').trim()) {
            return;
          }

          const allowed = getOptionsForField(field, next);
          if (allowed.length === 0) {
            if (!field.parent_field_key) {
              next[field.field_key] = matchedVal;
            }
            return;
          }

          const exact = allowed.find(
            (opt) =>
              opt.label.toLowerCase() === matchedVal.toLowerCase() ||
              opt.zoomValue.toLowerCase() === matchedVal.toLowerCase()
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

  // Cari data peserta diam-diam di latar belakang begitu nomor WA lengkap diketik
  React.useEffect(() => {
    if (!activeEvent || step !== 'wa') return;
    const check = validateWhatsAppNumber(waNumber);
    if (!check.valid) return;

    const timer = window.setTimeout(() => {
      zoomApi.prefetchLookupParticipant(waNumber, activeEvent.event_id);
    }, 220);

    return () => window.clearTimeout(timer);
  }, [waNumber, activeEvent?.event_id, step]);

  const handleCheckWhatsApp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEvent) return;

    const check = validateWhatsAppNumber(waNumber);
    if (!check.valid) {
      setWaError(check.error || 'Periksa kembali nomor WhatsApp Anda.');
      return;
    }

    setWaError(null);
    setAnswers({});
    setFieldErrors({});
    setFormError(null);
    userEditedFieldsRef.current.clear();

    const instant = zoomApi.getInstantLookupResult(waNumber, activeEvent.event_id);
    if (instant) {
      setLookupResult(instant);
      if (instant.found) {
        applyLookupPrefill(instant, false);
      }
      setStep('form');
      return;
    }

    setCheckingStep(true);
    const currentWa = waNumber;
    const currentEventId = activeEvent.event_id;
    let settledEarly = false;

    const lookupPromise = zoomApi.lookupParticipant(currentWa, currentEventId);

    const timeoutPromise = new Promise<null>((resolve) => {
      window.setTimeout(() => {
        settledEarly = true;
        resolve(null);
      }, 1400);
    });

    try {
      const raceResult = await Promise.race([lookupPromise, timeoutPromise]);
      if (raceResult) {
        setLookupResult(raceResult);
        if (raceResult.found) {
          applyLookupPrefill(raceResult, false);
        }
        setStep('form');
      } else {
        setLookupResult(null);
        setStep('form');
        lookupPromise
          .then((lateRes) => {
            if (!settledEarly) return;
            setLookupResult(lateRes);
            if (lateRes.found) {
              applyLookupPrefill(lateRes, true);
            }
          })
          .catch(() => {
            // abaikan
          });
      }
    } catch {
      setLookupResult(null);
      setStep('form');
    } finally {
      setCheckingStep(false);
    }
  };

  const handleFieldChange = (field: FormFieldSchema, rawValue: string) => {
    if (!activeEvent) return;
    const value =
      field.field_type === 'text' && field.auto_uppercase ? rawValue.toUpperCase() : rawValue;

    userEditedFieldsRef.current.add(field.field_key);

    setAnswers((prev) => {
      const next: Record<string, string> = { ...prev, [field.field_key]: value };

      // Bersihkan seluruh pertanyaan turunan secara berantai (2, 3, 4 tingkat atau lebih)
      // Contoh: mengganti Provinsi otomatis mengosongkan Kabupaten, Kecamatan, hingga Desa
      let changed = true;
      let guard = 0;
      while (changed && guard < activeEvent.fields.length + 2) {
        changed = false;
        guard += 1;
        activeEvent.fields.forEach((f) => {
          if (!f.parent_field_key) return;
          const currentChild = next[f.field_key] || '';
          if (!currentChild) return;
          const validOptions = getOptionsForField(f, next);
          const stillValid = validOptions.some((o) => o.value === currentChild);
          if (!stillValid) {
            next[f.field_key] = '';
            changed = true;
          }
        });
      }

      return next;
    });

    setFieldErrors((prev) => {
      if (!prev[field.field_key]) return prev;
      const copy = { ...prev };
      delete copy[field.field_key];
      return copy;
    });
  };

  const resolveDisplayAndAnswers = React.useCallback(() => {
    if (!activeEvent) {
      return { cleanAnswers: {}, displayName: '' };
    }

    const cleanAnswers: Record<string, string> = {};
    const zoomValueAnswers: Record<string, string> = {};

    activeEvent.fields.forEach((field) => {
      let val = (answers[field.field_key] || '').trim();
      if (field.field_type === 'text' && field.auto_uppercase && val) {
        val = val.toUpperCase();
      }
      cleanAnswers[field.field_key] = val;

      if (!val) {
        zoomValueAnswers[field.field_key] = '';
        return;
      }
      if (field.field_type === 'text' || field.field_type === 'number') {
        zoomValueAnswers[field.field_key] = val;
      } else {
        const opts = getOptionsForField(field, answers);
        const match = opts.find((o) => o.value === val);
        zoomValueAnswers[field.field_key] = match ? match.zoomValue : val;
      }
    });

    const displayName = renderDisplayName(activeEvent.rename_template, zoomValueAnswers, waNumber);
    return { cleanAnswers, displayName };
  }, [activeEvent, answers, waNumber, getOptionsForField]);

  const liveDisplayNamePreview = React.useMemo(() => {
    if (!activeEvent) return '';
    const hasAnyAnswer = Object.values(answers).some((v) => v.trim().length > 0);
    if (!hasAnyAnswer) return '';
    return resolveDisplayAndAnswers().displayName;
  }, [activeEvent, answers, resolveDisplayAndAnswers]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEvent) return;

    setFormError(null);
    const nextErrors: Record<string, string> = {};

    const waCheck = validateWhatsAppNumber(waNumber);
    if (!waCheck.valid) {
      setStep('wa');
      setWaError(waCheck.error || 'Periksa kembali nomor WhatsApp Anda.');
      return;
    }

    activeEvent.fields.forEach((field) => {
      const val = (answers[field.field_key] || '').trim();
      if (!field.required || val) return;

      // Jika pertanyaan bertingkat dan induknya sudah dipilih namun memang tidak punya daftar pilihan
      // (misalnya kategori tertentu tidak butuh sub-pilihan), jangan mengunci peserta.
      if (field.parent_field_key) {
        const parentVal = (answers[field.parent_field_key] || '').trim();
        const opts = getOptionsForField(field, answers);
        if (parentVal && opts.length === 0) {
          return;
        }
      }

      nextErrors[field.field_key] = `${field.label} wajib diisi.`;
    });

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setFormError('Mohon lengkapi semua kolom yang bertanda wajib (*).');
      return;
    }

    const { cleanAnswers, displayName } = resolveDisplayAndAnswers();
    const zoomUrl = buildTelkomselZoomUrl(
      activeEvent.zoom_base_url,
      activeEvent.zoom_pwd,
      displayName
    );
    const nowIso = new Date().toISOString();
    const estimatedJoinType = lookupResult?.already_registered_in_event
      ? 'REJOIN_UPDATE'
      : 'JOIN_FIRST';
    const estimatedCount = lookupResult?.already_registered_in_event
      ? (lookupResult.join_count || 1) + 1
      : 1;

    setSubmitResult({
      ok: true,
      registration_id: `REG-LOCAL-${Date.now()}`,
      history_id: `HIS-LOCAL-${Date.now()}`,
      event_id: activeEvent.event_id,
      event_title: activeEvent.title,
      wa_number: waNumber,
      display_name: displayName,
      zoom_url: zoomUrl,
      join_type: estimatedJoinType,
      join_count: estimatedCount,
      joined_at: nowIso,
      answers: cleanAnswers,
    });
    setStep('done');

    const payload = {
      event_id: activeEvent.event_id,
      wa_number: waNumber,
      answers: cleanAnswers,
    };

    const sendQuietly = (attempt = 1) => {
      zoomApi
        .submitRegistration(payload)
        .then((saved) => {
          setSubmitResult((prev) =>
            prev && prev.wa_number === saved.wa_number && prev.event_id === saved.event_id
              ? {
                  ...prev,
                  registration_id: saved.registration_id,
                  history_id: saved.history_id,
                  join_type: saved.join_type,
                  join_count: saved.join_count,
                  joined_at: saved.joined_at,
                }
              : prev
          );
        })
        .catch(() => {
          if (attempt < 2) {
            window.setTimeout(() => sendQuietly(attempt + 1), 2200);
          }
        });
    };

    sendQuietly(1);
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

  // Tampilan Mobile Rata Tengah
  if (loadingEvents && events.length === 0) {
    return (
      <div className="max-w-[460px] mx-auto py-16 px-4">
        <div className="glass-surface rounded-2xl p-8 text-center flex flex-col items-center gap-4">
          <SlidingPuzzleLoader size="md" />
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
            Menyiapkan halaman pertemuan...
          </p>
        </div>
      </div>
    );
  }

  if (!activeEvent) {
    return (
      <div className="max-w-[460px] mx-auto py-14 px-4">
        <div className="glass-surface rounded-2xl p-8 text-center space-y-3">
          <Video className="w-8 h-8 text-slate-400 mx-auto" />
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            Belum Ada Agenda Pertemuan Aktif
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Saat ini belum ada jadwal pertemuan Zoom yang dibuka untuk pendaftaran. Silakan hubungi panitia untuk informasi lebih lanjut.
          </p>
        </div>
      </div>
    );
  }

  const stepIndex = step === 'wa' ? 1 : step === 'form' ? 2 : 3;

  return (
    <div className="max-w-[460px] mx-auto px-4 py-6 sm:py-9 space-y-5">
      {warningMessage && (
        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-xs font-medium text-amber-800 dark:text-amber-300">
          {warningMessage}
        </div>
      )}

      {/* Ringkasan Agenda (Rata Tengah Mobile) */}
      <section className="space-y-3.5 text-center">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs font-medium text-slate-500 dark:text-slate-400">
            {orgName && <span>{orgName}</span>}
            {orgName && activeEvent.schedule_text && <span aria-hidden="true">·</span>}
            {activeEvent.schedule_text && (
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <Calendar className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                <span>{activeEvent.schedule_text}</span>
              </span>
            )}
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50 leading-snug">
            {activeEvent.title}
          </h1>
          {activeEvent.description && (
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {activeEvent.description}
            </p>
          )}
        </div>

        {events.length > 1 && (
          <div className="space-y-1.5 text-left pt-1">
            <label
              htmlFor="event-selector"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300"
            >
              Pilih Agenda Pertemuan:
            </label>
            <select
              id="event-selector"
              value={activeEvent.event_id}
              onChange={(e) => onSelectEvent(e.target.value)}
              className="glass-input h-10 px-3.5 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 w-full"
            >
              {events.map((ev) => (
                <option key={ev.event_id} value={ev.event_id} className="bg-white dark:bg-slate-900">
                  {ev.title}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Penunjuk Langkah Singkat */}
        <ol className="flex items-center justify-center gap-2 text-xs font-semibold pt-1">
          <li
            className={`whitespace-nowrap ${
              stepIndex === 1
                ? 'text-sky-700 dark:text-sky-400'
                : 'text-slate-400 dark:text-slate-500'
            }`}
          >
            1. Cek WA
          </li>
          <li aria-hidden="true" className="text-slate-300 dark:text-slate-600">
            /
          </li>
          <li
            className={`whitespace-nowrap ${
              stepIndex === 2
                ? 'text-sky-700 dark:text-sky-400'
                : 'text-slate-400 dark:text-slate-500'
            }`}
          >
            2. Lengkapi Data
          </li>
          <li aria-hidden="true" className="text-slate-300 dark:text-slate-600">
            /
          </li>
          <li
            className={`whitespace-nowrap ${
              stepIndex === 3
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-slate-400 dark:text-slate-500'
            }`}
          >
            3. Masuk Zoom
          </li>
        </ol>
      </section>

      {/* LANGKAH 1: MASUKKAN NOMOR WHATSAPP TERLEBIH DAHULU */}
      {step === 'wa' && (
        <form
          onSubmit={handleCheckWhatsApp}
          noValidate
          className="glass-surface rounded-2xl p-5 sm:p-6 space-y-5"
        >
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
              Masukkan Nomor WhatsApp Anda
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Jika nomor Anda sudah terdaftar, seluruh isian formulir akan terisi otomatis.
            </p>
          </div>

          <WhatsAppInput
            id="public-wa-number"
            label="Nomor WhatsApp Aktif"
            value={waNumber}
            onChange={(val) => {
              setWaNumber(val);
              if (waError) setWaError(null);
            }}
            externalError={waError}
          />

          <button
            type="submit"
            disabled={checkingStep}
            className="btn-liquid btn-liquid-primary w-full h-12 inline-flex items-center justify-center gap-2.5 px-6 text-sm font-semibold disabled:opacity-80 whitespace-nowrap"
          >
            {checkingStep ? (
              <>
                <DotsWaveLoader />
                <span>Membuka Formulir</span>
              </>
            ) : (
              <>
                <span>Lanjutkan</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </>
            )}
          </button>
        </form>
      )}

      {/* LANGKAH 2: ISI / PERIKSA DATA PESERTA */}
      {step === 'form' && (
        <form
          onSubmit={handleSubmit}
          noValidate
          className="glass-surface rounded-2xl p-5 sm:p-6 space-y-5"
        >
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-200/80 dark:border-slate-800">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Nomor WhatsApp Anda
              </p>
              <p className="text-sm font-bold font-mono-tabular text-slate-900 dark:text-slate-100">
                {waNumber}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setStep('wa');
                setFormError(null);
              }}
              className="btn-liquid btn-liquid-subtle inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span>Ganti Nomor</span>
            </button>
          </div>

          {lookupResult?.found ? (
            <div className="p-3 rounded-xl bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-900/60 text-xs font-medium text-emerald-800 dark:text-emerald-300 flex items-start gap-2">
              <UserCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {lookupResult.already_registered_in_event
                  ? `Data Anda ditemukan (${lookupResult.join_count || 1}x masuk pada agenda ini). Periksa kembali lalu klik Gabung Zoom.`
                  : 'Data Anda ditemukan dan sudah terisi otomatis. Periksa kembali lalu klik Gabung Zoom.'}
              </span>
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-sky-50/90 dark:bg-sky-950/35 border border-sky-200/80 dark:border-sky-900/60 text-xs font-medium text-sky-800 dark:text-sky-300 flex items-start gap-2">
              <Info className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Nomor belum tercatat sebelumnya. Lengkapi data di bawah ini sekali saja — pertemuan berikutnya akan terisi otomatis.
              </span>
            </div>
          )}

          {/* Pertanyaan Dinamis Agenda */}
          <div className="space-y-4">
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
              const isEmptyBranch = Boolean(
                field.parent_field_key && parentValue && options.length === 0
              );
              const branchHint = isWaitingParent
                ? parentField
                  ? `Pilih "${parentField.label}" terlebih dahulu.`
                  : 'Pilih pertanyaan sebelumnya terlebih dahulu.'
                : `Tidak ada pilihan lanjutan untuk "${parentValue}".`;

              if (field.field_type === 'autosearch') {
                return (
                  <AutosearchSelect
                    key={field.field_id}
                    id={`fld-${field.field_key}`}
                    label={field.label}
                    value={value}
                    options={options}
                    onChange={(val) => handleFieldChange(field, val)}
                    placeholder={field.placeholder || `Cari ${field.label.toLowerCase()}...`}
                    required={field.required && !isEmptyBranch}
                    disabled={isWaitingParent || isEmptyBranch}
                    disabledHint={branchHint}
                    error={error}
                  />
                );
              }

              if (field.field_type === 'radio') {
                return (
                  <fieldset key={field.field_id} className="space-y-2">
                    <legend className="block text-sm font-semibold text-slate-800 dark:text-slate-100">
                      {field.label}
                      {field.required && !isEmptyBranch && <span className="text-red-500 ml-1">*</span>}
                    </legend>
                    {isWaitingParent || isEmptyBranch ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400 py-1.5">
                        {branchHint}
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {options.map((opt, idx) => {
                          const checked = value === opt.value;
                          return (
                            <label
                              key={`${opt.value}-${idx}`}
                              className={`flex items-center gap-2.5 min-h-[44px] px-3.5 py-2.5 rounded-xl border text-sm font-medium cursor-pointer transition-colors ${
                                checked
                                  ? 'border-sky-600 dark:border-sky-400 bg-sky-50/90 dark:bg-sky-950/50 text-sky-900 dark:text-sky-100'
                                  : 'border-slate-200/90 dark:border-slate-700/80 bg-white/75 dark:bg-slate-900/50 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600'
                              }`}
                            >
                              <input
                                type="radio"
                                name={`fld-${field.field_key}`}
                                value={opt.value}
                                checked={checked}
                                onChange={() => handleFieldChange(field, opt.value)}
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
                      {field.required && !isEmptyBranch && <span className="text-red-500 ml-1">*</span>}
                    </label>
                    <select
                      id={`fld-${field.field_key}`}
                      disabled={isWaitingParent || isEmptyBranch}
                      value={value}
                      onChange={(e) => handleFieldChange(field, e.target.value)}
                      className={`glass-input w-full h-11 px-3.5 rounded-xl text-sm text-slate-900 dark:text-slate-100 disabled:opacity-60 ${
                        error ? '!border-red-500 dark:!border-red-400' : ''
                      }`}
                    >
                      <option value="" className="bg-white dark:bg-slate-900">
                        {isWaitingParent || isEmptyBranch
                          ? branchHint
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
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`fld-${field.field_key}`}
                      className="block text-sm font-semibold text-slate-800 dark:text-slate-100"
                    >
                      {field.label}
                      {field.required && <span className="text-red-500 ml-1">*</span>}
                    </label>
                    {field.field_type === 'text' && field.auto_uppercase && (
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Otomatis huruf besar
                      </span>
                    )}
                  </div>
                  <input
                    id={`fld-${field.field_key}`}
                    type={field.field_type === 'number' ? 'number' : 'text'}
                    inputMode={field.field_type === 'number' ? 'numeric' : 'text'}
                    value={value}
                    onChange={(e) => handleFieldChange(field, e.target.value)}
                    placeholder={field.placeholder || `Masukkan ${field.label.toLowerCase()}`}
                    className={`glass-input w-full h-11 px-4 rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 ${
                      field.field_type === 'number' ? 'font-mono-tabular' : ''
                    } ${field.field_type === 'text' && field.auto_uppercase ? 'uppercase' : ''} ${
                      error ? '!border-red-500 dark:!border-red-400' : ''
                    }`}
                  />
                  {error && (
                    <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>
                  )}
                </div>
              );
            })}
          </div>

          {liveDisplayNamePreview && (
            <div className="p-3.5 rounded-xl bg-slate-100/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60 space-y-0.5 text-center">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Nama Anda di Ruang Zoom
              </p>
              <p className="text-sm font-bold text-slate-900 dark:text-slate-100 break-words">
                {liveDisplayNamePreview}
              </p>
            </div>
          )}

          {formError && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs font-medium text-red-700 dark:text-red-300">
              {formError}
            </div>
          )}

          <button
            type="submit"
            className="btn-liquid btn-liquid-primary w-full h-12 inline-flex items-center justify-center gap-2.5 px-6 text-sm font-semibold whitespace-nowrap"
          >
            <Video className="w-4 h-4 shrink-0" />
            <span>
              {lookupResult?.already_registered_in_event
                ? 'Perbarui & Gabung Zoom'
                : 'Gabung Zoom Sekarang'}
            </span>
          </button>
        </form>
      )}

      {/* LANGKAH 3: AKSES RUANG ZOOM SIAP SEGERA */}
      {step === 'done' && submitResult && (
        <section className="glass-surface rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="space-y-1.5 border-b border-slate-200/80 dark:border-slate-800 pb-4 text-center">
            <div className="inline-flex items-center justify-center gap-1.5 text-emerald-700 dark:text-emerald-400 text-xs font-semibold">
              <UserCheck className="w-4 h-4 shrink-0" />
              <span>
                {submitResult.join_type === 'REJOIN_UPDATE'
                  ? 'Data Diperbarui — Siap Masuk Ulang'
                  : 'Pendaftaran Berhasil'}
              </span>
            </div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-50">
              Tautan Ruang Zoom Anda Siap
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              WA {submitResult.wa_number} · Kunjungan ke-{submitResult.join_count} ·{' '}
              {formatDateTimeID(submitResult.joined_at)}
            </p>
          </div>

          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-slate-100/80 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 space-y-2.5 text-center">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Nama Tampilan Zoom Anda
              </p>
              <p className="text-base font-bold text-slate-900 dark:text-slate-100 break-words">
                {submitResult.display_name}
              </p>
              <button
                type="button"
                onClick={() => void handleCopy(submitResult.display_name, 'name')}
                className="btn-liquid btn-liquid-subtle inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold whitespace-nowrap"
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

            <div className="space-y-2.5">
              <a
                href={submitResult.zoom_url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-liquid btn-liquid-primary w-full h-12 inline-flex items-center justify-center gap-2.5 px-6 text-sm font-semibold whitespace-nowrap"
              >
                <Video className="w-4 h-4 shrink-0" />
                <span>Buka Zoom Sekarang</span>
                <ExternalLink className="w-4 h-4 shrink-0 opacity-85" />
              </a>

              <button
                type="button"
                onClick={() => void handleCopy(submitResult.zoom_url, 'link')}
                className="btn-liquid btn-liquid-subtle w-full h-11 inline-flex items-center justify-center gap-2 px-5 text-xs font-semibold whitespace-nowrap"
              >
                {copiedKey === 'link' ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Tautan Disalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 shrink-0" />
                    <span>Salin Tautan Zoom</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50/90 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
              <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
              <p>
                Tips: Di beberapa ponsel atau aplikasi Zoom yang sudah masuk akun, nama kadang belum berubah otomatis. Tekan <strong>Salin Nama</strong> di atas lalu tempel di menu Ganti Nama (Rename) di dalam Zoom.
              </p>
            </div>

            <div className="pt-1 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setStep('form')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-sky-700 dark:hover:text-sky-400 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                <span>Ubah Data Saya</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setWaNumber('');
                  setAnswers({});
                  setLookupResult(null);
                  setSubmitResult(null);
                  setStep('wa');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
              >
                <span>Peserta Lain</span>
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
