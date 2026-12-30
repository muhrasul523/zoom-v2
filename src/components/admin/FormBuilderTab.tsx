import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Edit3,
  LayoutGrid,
  Layers,
  Link2,
  List,
  Loader2,
  Plus,
  Power,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  DependentOptionsMap,
  FieldType,
  FormFieldSchema,
  RegistrationRecord,
  ZoomEventSchema,
} from '../../types/zoom';
import { zoomApi } from '../../services/zoomApi';
import {
  buildTelkomselZoomUrl,
  extractZoomLinkParts,
  parseOptionEntry,
  renderDisplayName,
} from '../../utils/zoomLink';

interface FormBuilderTabProps {
  adminCode: string;
  events: ZoomEventSchema[];
  registrations: RegistrationRecord[];
  onRefreshAll: () => Promise<void>;
}

function createEmptyEvent(): ZoomEventSchema {
  const slug = `EVT-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(
    100 + Math.random() * 900
  )}`;
  return {
    event_id: slug,
    title: '',
    description: '',
    schedule_text: '',
    zoom_base_url: 'https://telkomsel.zoom.us/j/',
    zoom_pwd: '',
    rename_template: '{{wilayah_daerah}} - {{nama}}',
    is_active: true,
    created_at: '',
    updated_at: '',
    fields: [
      {
        field_id: `FLD-${Date.now()}-1`,
        event_id: slug,
        field_key: 'nama',
        label: 'Nama Lengkap',
        field_type: 'text',
        required: true,
        sort_order: 1,
        placeholder: 'Contoh: M Hatta',
        options: [],
        parent_field_key: '',
      },
    ],
    dependent_options: {},
  };
}

export const FormBuilderTab: React.FC<FormBuilderTabProps> = ({
  adminCode,
  events,
  registrations,
  onRefreshAll,
}) => {
  const [viewMode, setViewMode] = React.useState<'gallery' | 'list'>('gallery');
  const [editingEvent, setEditingEvent] = React.useState<ZoomEventSchema | null>(null);
  const [fullZoomPaste, setFullZoomPaste] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [togglingId, setTogglingId] = React.useState<string | null>(null);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);
  const [copiedEventId, setCopiedEventId] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Bulk import state for dependent options per field_key
  const [bulkFieldKey, setBulkFieldKey] = React.useState<string | null>(null);
  const [bulkParentValue, setBulkParentValue] = React.useState<string>('');
  const [bulkText, setBulkText] = React.useState<string>('');
  const [bulkMode, setBulkMode] = React.useState<'single_parent' | 'pipe_format'>('single_parent');

  const regCountByEvent = React.useMemo(() => {
    const counts: Record<string, number> = {};
    registrations.forEach((r) => {
      counts[r.event_id] = (counts[r.event_id] || 0) + 1;
    });
    return counts;
  }, [registrations]);

  const handleCopyEventLink = async (eventId: string) => {
    const base = `${window.location.origin}${window.location.pathname}`;
    const fullUrl = `${base}?event=${encodeURIComponent(eventId)}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedEventId(eventId);
      window.setTimeout(() => setCopiedEventId(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleToggleStatus = async (ev: ZoomEventSchema) => {
    setTogglingId(ev.event_id);
    setFeedback(null);
    try {
      await zoomApi.toggleEventStatus(adminCode, ev.event_id, !ev.is_active);
      await onRefreshAll();
      setFeedback({
        type: 'success',
        text: `Agenda "${ev.title}" berhasil ${!ev.is_active ? 'diaktifkan' : 'dinonaktifkan'}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal mengubah status agenda.',
      });
    } finally {
      setTogglingId(null);
    }
  };

  const handleDeleteEvent = async (eventId: string) => {
    setDeletingId(eventId);
    setFeedback(null);
    try {
      await zoomApi.deleteEvent(adminCode, eventId);
      await onRefreshAll();
      setFeedback({ type: 'success', text: `Agenda "${eventId}" berhasil dihapus.` });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menghapus agenda.',
      });
    } finally {
      setDeletingId(null);
    }
  };

  const handleFullZoomPaste = (rawUrl: string) => {
    setFullZoomPaste(rawUrl);
    if (!editingEvent) return;
    const extracted = extractZoomLinkParts(rawUrl);
    if (extracted) {
      setEditingEvent({
        ...editingEvent,
        zoom_base_url: extracted.zoomBaseUrl,
        zoom_pwd: extracted.pwd || editingEvent.zoom_pwd,
      });
    }
  };

  const handleAddField = () => {
    if (!editingEvent) return;
    const nextIdx = editingEvent.fields.length + 1;
    const newField: FormFieldSchema = {
      field_id: `FLD-${Date.now()}-${nextIdx}`,
      event_id: editingEvent.event_id,
      field_key: `pertanyaan_${nextIdx}`,
      label: `Pertanyaan ${nextIdx}`,
      field_type: 'text',
      required: true,
      sort_order: nextIdx,
      placeholder: '',
      options: [],
      parent_field_key: '',
    };
    setEditingEvent({
      ...editingEvent,
      fields: [...editingEvent.fields, newField],
    });
  };

  const handleUpdateField = (idx: number, patch: Partial<FormFieldSchema>) => {
    if (!editingEvent) return;
    const prevField = editingEvent.fields[idx];
    const nextFields = editingEvent.fields.map((f, i) => (i === idx ? { ...f, ...patch } : f));

    let nextDeps: DependentOptionsMap = { ...editingEvent.dependent_options };
    if (patch.field_key && patch.field_key !== prevField.field_key) {
      if (nextDeps[prevField.field_key]) {
        nextDeps[patch.field_key] = nextDeps[prevField.field_key];
        delete nextDeps[prevField.field_key];
      }
    }

    setEditingEvent({
      ...editingEvent,
      fields: nextFields,
      dependent_options: nextDeps,
    });
  };

  const handleMoveField = (idx: number, direction: -1 | 1) => {
    if (!editingEvent) return;
    const target = idx + direction;
    if (target < 0 || target >= editingEvent.fields.length) return;
    const copy = [...editingEvent.fields];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    setEditingEvent({
      ...editingEvent,
      fields: copy.map((f, i) => ({ ...f, sort_order: i + 1 })),
    });
  };

  const handleRemoveField = (idx: number) => {
    if (!editingEvent) return;
    const removed = editingEvent.fields[idx];
    const nextDeps = { ...editingEvent.dependent_options };
    delete nextDeps[removed.field_key];

    setEditingEvent({
      ...editingEvent,
      fields: editingEvent.fields
        .filter((_, i) => i !== idx)
        .map((f, i) => ({
          ...f,
          parent_field_key: f.parent_field_key === removed.field_key ? '' : f.parent_field_key,
          sort_order: i + 1,
        })),
      dependent_options: nextDeps,
    });
  };

  const handleApplyBulkImport = (fieldKey: string) => {
    if (!editingEvent || !bulkText.trim()) return;
    const lines = bulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const nextDeps: DependentOptionsMap = {
      ...editingEvent.dependent_options,
      [fieldKey]: { ...(editingEvent.dependent_options[fieldKey] || {}) },
    };

    const appendOption = (parentVal: string, optVal: string) => {
      const p = parentVal.trim();
      const o = optVal.trim();
      if (!p || !o) return;
      const existing = nextDeps[fieldKey][p] || [];
      if (!existing.some((x) => x.toLowerCase() === o.toLowerCase())) {
        nextDeps[fieldKey][p] = [...existing, o];
      }
    };

    if (bulkMode === 'pipe_format') {
      lines.forEach((line) => {
        const sepIdx = line.indexOf('::') !== -1 ? line.indexOf('::') : line.indexOf('|');
        const sepLen = line.indexOf('::') !== -1 ? 2 : 1;
        if (sepIdx === -1) return;
        const pVal = line.slice(0, sepIdx).trim();
        const optVal = line.slice(sepIdx + sepLen).trim();
        appendOption(pVal, optVal);
      });
    } else {
      const pVal = bulkParentValue.trim();
      if (!pVal) return;
      lines.forEach((optVal) => appendOption(pVal, optVal));
    }

    setEditingEvent({
      ...editingEvent,
      dependent_options: nextDeps,
    });
    setBulkText('');
  };

  const handleClearParentDeps = (fieldKey: string, parentValue: string) => {
    if (!editingEvent) return;
    const nextFieldMap = { ...(editingEvent.dependent_options[fieldKey] || {}) };
    delete nextFieldMap[parentValue];
    setEditingEvent({
      ...editingEvent,
      dependent_options: {
        ...editingEvent.dependent_options,
        [fieldKey]: nextFieldMap,
      },
    });
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEvent) return;

    setSaving(true);
    setFeedback(null);
    try {
      await zoomApi.saveEvent(adminCode, editingEvent);
      await onRefreshAll();
      setEditingEvent(null);
      setFullZoomPaste('');
      setBulkFieldKey(null);
      setFeedback({ type: 'success', text: 'Agenda dan skema form berhasil disimpan.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan agenda.',
      });
    } finally {
      setSaving(false);
    }
  };

  const liveExampleZoomUrl = React.useMemo(() => {
    if (!editingEvent) return '';
    const sampleAnswers: Record<string, string> = {};
    editingEvent.fields.forEach((f) => {
      if (f.field_key === 'nama') sampleAnswers[f.field_key] = 'M Hatta';
      else if (f.field_key === 'wilayah_daerah') sampleAnswers[f.field_key] = 'DPW Aceh';
      else if (f.field_key === 'unit') sampleAnswers[f.field_key] = 'DPW';
      else if (f.options.length > 0) sampleAnswers[f.field_key] = parseOptionEntry(f.options[0]).zoomValue;
      else sampleAnswers[f.field_key] = f.label || f.field_key;
    });
    const exampleName = renderDisplayName(
      editingEvent.rename_template,
      sampleAnswers,
      '6281234567890'
    );
    return buildTelkomselZoomUrl(
      editingEvent.zoom_base_url,
      editingEvent.zoom_pwd,
      exampleName
    );
  }, [editingEvent]);

  if (editingEvent) {
    return (
      <form onSubmit={handleSaveEvent} className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {editingEvent.created_at ? 'Edit Agenda & Form Builder' : 'Buat Agenda Baru'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tempel link Zoom Telkomsel, atur template nama otomatis, dan susun pertanyaan dinamis sesuai kebutuhan agenda.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setEditingEvent(null);
                setFullZoomPaste('');
                setBulkFieldKey(null);
              }}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              Kembali
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <Save className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>Simpan Agenda</span>
            </button>
          </div>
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

        {/* Metadata & Auto-Extract Zoom Link */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              ID Agenda (URL ?event=...) <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={editingEvent.event_id}
              onChange={(e) =>
                setEditingEvent({
                  ...editingEvent,
                  event_id: e.target.value.replace(/[^A-Za-z0-9_-]/g, '').toUpperCase(),
                })
              }
              placeholder="EVT-RAKERNAS-2026"
              className="glass-input w-full h-10 px-3.5 rounded-xl text-sm font-mono-tabular text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Judul Agenda <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={editingEvent.title}
              onChange={(e) => setEditingEvent({ ...editingEvent, title: e.target.value })}
              placeholder="Contoh: Rapat Koordinasi Nasional Q1 2026"
              className="glass-input w-full h-10 px-3.5 rounded-xl text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Jadwal Pelaksanaan
            </label>
            <input
              type="text"
              value={editingEvent.schedule_text}
              onChange={(e) => setEditingEvent({ ...editingEvent, schedule_text: e.target.value })}
              placeholder="Contoh: Kamis, 15 Januari 2026 · 09:00 WIB"
              className="glass-input w-full h-10 px-3.5 rounded-xl text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="space-y-1.5 flex flex-col justify-end">
            <label className="inline-flex items-center gap-2.5 h-10 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={editingEvent.is_active}
                onChange={(e) => setEditingEvent({ ...editingEvent, is_active: e.target.checked })}
                className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
              />
              <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Agenda Aktif (dibuka untuk registrasi publik)
              </span>
            </label>
          </div>

          <div className="space-y-1.5 md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Deskripsi Singkat
            </label>
            <textarea
              rows={2}
              value={editingEvent.description}
              onChange={(e) => setEditingEvent({ ...editingEvent, description: e.target.value })}
              placeholder="Penjelasan ringkas rapat untuk peserta..."
              className="glass-input w-full px-3.5 py-2.5 rounded-xl text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          {/* Paste Full Zoom Link Auto-Extractor */}
          <div className="md:col-span-2 p-4 rounded-2xl bg-slate-100/75 dark:bg-slate-800/45 border border-slate-200/80 dark:border-slate-700/70 space-y-3">
            <div className="space-y-1">
              <label className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-700 dark:text-sky-300">
                <Link2 className="w-3.5 h-3.5 shrink-0" />
                <span>Tempel Link Zoom Lengkap (Otomatis Ekstrak Base URL &amp; Passcode)</span>
              </label>
              <input
                type="url"
                value={fullZoomPaste}
                onChange={(e) => handleFullZoomPaste(e.target.value)}
                placeholder="Tempel link penuh: https://telkomsel.zoom.us/j/93256699072?pwd=..."
                className="glass-input w-full h-10 px-3.5 rounded-xl text-xs font-mono-tabular text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Zoom Base URL <span className="text-red-500">*</span>
                </label>
                <input
                  type="url"
                  required
                  value={editingEvent.zoom_base_url}
                  onChange={(e) =>
                    setEditingEvent({ ...editingEvent, zoom_base_url: e.target.value })
                  }
                  placeholder="https://telkomsel.zoom.us/j/93256699072"
                  className="glass-input w-full h-10 px-3.5 rounded-xl text-xs font-mono-tabular text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Passcode / Parameter pwd
                </label>
                <input
                  type="text"
                  value={editingEvent.zoom_pwd}
                  onChange={(e) => setEditingEvent({ ...editingEvent, zoom_pwd: e.target.value })}
                  placeholder="HQxlO6ku9T4vWgLpo8vMQrJH08UYLo.1"
                  className="glass-input w-full h-10 px-3.5 rounded-xl text-xs font-mono-tabular text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          </div>

          <div className="space-y-2 md:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Template Auto-Rename Zoom (uname) <span className="text-red-500">*</span>
              </label>
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-slate-500 dark:text-slate-400">Sisipkan variabel:</span>
                {editingEvent.fields.map((f) => (
                  <button
                    key={f.field_id}
                    type="button"
                    onClick={() =>
                      setEditingEvent({
                        ...editingEvent,
                        rename_template: `${editingEvent.rename_template}${
                          editingEvent.rename_template ? ' ' : ''
                        }{{${f.field_key}}}`,
                      })
                    }
                    className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-sky-900/40 text-sky-700 dark:text-sky-300 font-mono-tabular transition-colors"
                  >
                    {`{{${f.field_key}}}`}
                  </button>
                ))}
              </div>
            </div>
            <input
              type="text"
              required
              value={editingEvent.rename_template}
              onChange={(e) =>
                setEditingEvent({ ...editingEvent, rename_template: e.target.value })
              }
              placeholder="{{wilayah_daerah}} - {{nama}}"
              className="glass-input w-full h-10 px-3.5 rounded-xl text-sm font-mono-tabular text-slate-900 dark:text-slate-100"
            />
            {liveExampleZoomUrl && (
              <p className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400 break-all">
                Contoh output link: {liveExampleZoomUrl}
              </p>
            )}
          </div>
        </div>

        {/* Dynamic Questions Builder */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Daftar Pertanyaan Dinamis ({editingEvent.fields.length})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Nomor WhatsApp otomatis diletakkan di bagian paling atas. Anda dapat menambah 2, 3, 4+ pertanyaan dengan tipe dan ketergantungan berbeda tiap agenda.
              </p>
            </div>
            <button
              type="button"
              onClick={handleAddField}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900/80 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Tambah Pertanyaan</span>
            </button>
          </div>

          <div className="divide-y divide-slate-200/80 dark:divide-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden">
            {editingEvent.fields.map((field, idx) => {
              const potentialParents = editingEvent.fields.filter(
                (other) =>
                  other.field_key !== field.field_key &&
                  other.field_type !== 'text' &&
                  other.field_type !== 'number'
              );
              const parentField = potentialParents.find(
                (p) => p.field_key === field.parent_field_key
              );
              const depMapForField = editingEvent.dependent_options[field.field_key] || {};
              const totalDepCount = Object.values(depMapForField).reduce(
                (sum, list) => sum + list.length,
                0
              );
              const isChoiceType =
                field.field_type === 'radio' ||
                field.field_type === 'select' ||
                field.field_type === 'autosearch';

              return (
                <div
                  key={field.field_id}
                  className="p-4 sm:p-5 bg-white/50 dark:bg-slate-900/35 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                      Pertanyaan {idx + 1}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveField(idx, -1)}
                        aria-label="Geser ke atas"
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === editingEvent.fields.length - 1}
                        onClick={() => handleMoveField(idx, 1)}
                        aria-label="Geser ke bawah"
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={editingEvent.fields.length <= 1}
                        onClick={() => handleRemoveField(idx)}
                        aria-label="Hapus pertanyaan"
                        className="p-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-30"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                        Label Pertanyaan
                      </label>
                      <input
                        type="text"
                        required
                        value={field.label}
                        onChange={(e) => handleUpdateField(idx, { label: e.target.value })}
                        className="glass-input w-full h-9 px-3 rounded-lg text-xs text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                        Field Key (Variabel)
                      </label>
                      <input
                        type="text"
                        required
                        value={field.field_key}
                        onChange={(e) =>
                          handleUpdateField(idx, {
                            field_key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_'),
                          })
                        }
                        className="glass-input w-full h-9 px-3 rounded-lg text-xs font-mono-tabular text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                        Tipe Jawaban
                      </label>
                      <select
                        value={field.field_type}
                        onChange={(e) => {
                          const nextType = e.target.value as FieldType;
                          handleUpdateField(idx, {
                            field_type: nextType,
                            parent_field_key:
                              nextType === 'text' || nextType === 'number'
                                ? ''
                                : field.parent_field_key,
                          });
                        }}
                        className="glass-input w-full h-9 px-2.5 rounded-lg text-xs text-slate-900 dark:text-slate-100"
                      >
                        <option value="text" className="bg-white dark:bg-slate-900">
                          Isian Teks (text)
                        </option>
                        <option value="number" className="bg-white dark:bg-slate-900">
                          Angka / Nomor (number)
                        </option>
                        <option value="radio" className="bg-white dark:bg-slate-900">
                          Pilihan Ganda (radio)
                        </option>
                        <option value="select" className="bg-white dark:bg-slate-900">
                          Dropdown Standar (select)
                        </option>
                        <option value="autosearch" className="bg-white dark:bg-slate-900">
                          Dropdown Autosearch
                        </option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                        Parent Field (Cascading)
                      </label>
                      <select
                        disabled={!isChoiceType}
                        value={field.parent_field_key}
                        onChange={(e) =>
                          handleUpdateField(idx, { parent_field_key: e.target.value })
                        }
                        className="glass-input w-full h-9 px-2.5 rounded-lg text-xs text-slate-900 dark:text-slate-100 disabled:opacity-50"
                      >
                        <option value="" className="bg-white dark:bg-slate-900">
                          Mandiri (tidak bergantung)
                        </option>
                        {potentialParents.map((p) => (
                          <option
                            key={p.field_id}
                            value={p.field_key}
                            className="bg-white dark:bg-slate-900"
                          >
                            Bergantung pada: {p.label} ({p.field_key})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                    <input
                      type="text"
                      value={field.placeholder}
                      onChange={(e) => handleUpdateField(idx, { placeholder: e.target.value })}
                      placeholder="Placeholder input..."
                      className="glass-input w-full h-9 px-3 rounded-lg text-xs text-slate-900 dark:text-slate-100"
                    />
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={field.required}
                        onChange={(e) => handleUpdateField(idx, { required: e.target.checked })}
                        className="w-4 h-4 rounded border-slate-300 text-sky-600"
                      />
                      <span>Wajib diisi peserta</span>
                    </label>
                  </div>

                  {/* Independent options editor */}
                  {isChoiceType && !field.parent_field_key && (
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                        Daftar Pilihan (1 baris = 1 opsi; opsional alias: <span className="font-mono-tabular">Label | NilaiZoom</span> atau <span className="font-mono-tabular">{'{Label} {NilaiZoom}'}</span>)
                      </label>
                      <textarea
                        rows={3}
                        value={field.options.join('\n')}
                        onChange={(e) =>
                          handleUpdateField(idx, {
                            options: e.target.value
                              .split(/\r?\n/)
                              .map((s) => s.trim())
                              .filter(Boolean),
                          })
                        }
                        placeholder={'DPP\nDPW\nDPD'}
                        className="glass-input w-full p-3 rounded-xl text-xs font-mono-tabular text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  )}

                  {/* Dependent cascading options + Bulk Importer */}
                  {isChoiceType && field.parent_field_key && (
                    <div className="p-4 rounded-xl bg-slate-100/70 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs">
                          <span className="font-semibold text-slate-800 dark:text-slate-100">
                            Opsi Bercabang untuk "{field.field_key}"
                          </span>
                          <span className="text-slate-500 dark:text-slate-400 ml-2 tabular-nums">
                            Total {totalDepCount} opsi tersimpan
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (bulkFieldKey === field.field_key) {
                              setBulkFieldKey(null);
                            } else {
                              setBulkFieldKey(field.field_key);
                              const firstParent = parentField?.options[0]
                                ? parseOptionEntry(parentField.options[0]).label
                                : '';
                              setBulkParentValue(firstParent);
                              setBulkText('');
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                        >
                          <Upload className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {bulkFieldKey === field.field_key
                              ? 'Tutup Impor Massal'
                              : 'Impor Massal Opsi'}
                          </span>
                        </button>
                      </div>

                      {Object.keys(depMapForField).length > 0 && (
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600 dark:text-slate-300">
                          {Object.entries(depMapForField).map(([pVal, list]) => (
                            <div key={pVal} className="inline-flex items-center gap-1.5">
                              <span className="font-semibold">{pVal}:</span>
                              <span className="tabular-nums">{list.length} opsi</span>
                              <button
                                type="button"
                                onClick={() => handleClearParentDeps(field.field_key, pVal)}
                                title={`Hapus semua opsi milik ${pVal}`}
                                className="text-red-500 hover:text-red-700 p-0.5"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {bulkFieldKey === field.field_key && (
                        <div className="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setBulkMode('single_parent')}
                              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                                bulkMode === 'single_parent'
                                  ? 'bg-slate-900 dark:bg-sky-600 text-white'
                                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              Per Nilai Induk
                            </button>
                            <button
                              type="button"
                              onClick={() => setBulkMode('pipe_format')}
                              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                                bulkMode === 'pipe_format'
                                  ? 'bg-slate-900 dark:bg-sky-600 text-white'
                                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              Multi-Induk (Induk :: Opsi)
                            </button>
                          </div>

                          {bulkMode === 'single_parent' && (
                            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                Nilai Induk ({field.parent_field_key}):
                              </label>
                              {parentField && parentField.options.length > 0 ? (
                                <select
                                  value={bulkParentValue}
                                  onChange={(e) => setBulkParentValue(e.target.value)}
                                  className="glass-input h-9 px-3 rounded-lg text-xs text-slate-900 dark:text-slate-100 sm:w-56"
                                >
                                  {parentField.options.map((rawOpt) => {
                                    const label = parseOptionEntry(rawOpt).label;
                                    return (
                                      <option
                                        key={label}
                                        value={label}
                                        className="bg-white dark:bg-slate-900"
                                      >
                                        {label}
                                      </option>
                                    );
                                  })}
                                </select>
                              ) : (
                                <input
                                  type="text"
                                  value={bulkParentValue}
                                  onChange={(e) => setBulkParentValue(e.target.value)}
                                  placeholder="Misal: DPW"
                                  className="glass-input h-9 px-3 rounded-lg text-xs text-slate-900 dark:text-slate-100 sm:w-56"
                                />
                              )}
                            </div>
                          )}

                          <textarea
                            rows={5}
                            value={bulkText}
                            onChange={(e) => setBulkText(e.target.value)}
                            placeholder={
                              bulkMode === 'pipe_format'
                                ? 'DPP :: DPP - Bidang Organisasi\nDPW :: DPW Aceh\nDPD :: DPD Kota Makassar'
                                : 'Tempel daftar panjang (1 baris = 1 opsi; opsional alias: Label | NilaiZoom)...\nDPW Aceh\nDPW Sumatera Utara\nDPW Sulawesi Selatan | DPW Sulsel'
                            }
                            className="glass-input w-full p-3 rounded-xl text-xs font-mono-tabular text-slate-900 dark:text-slate-100"
                          />

                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={() => handleApplyBulkImport(field.field_key)}
                              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                            >
                              Tambahkan ke Daftar Opsi
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </form>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            Agenda Rapat &amp; Form Builder
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Setiap agenda memiliki tautan registrasi tersendiri (?event=ID) dan struktur pertanyaan yang sepenuhnya dinamis.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
            <button
              type="button"
              onClick={() => setViewMode('gallery')}
              aria-label="Tampilan Galeri"
              className={`p-1.5 rounded-lg transition-colors ${
                viewMode === 'gallery'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="Tampilan Daftar"
              className={`p-1.5 rounded-lg transition-colors ${
                viewMode === 'list'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <List className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setFeedback(null);
              setFullZoomPaste('');
              setEditingEvent(createEmptyEvent());
            }}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Buat Agenda Baru</span>
          </button>
        </div>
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

      {events.length === 0 ? (
        <div className="p-10 text-center border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl space-y-3">
          <Layers className="w-7 h-7 text-slate-400 mx-auto" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            Belum ada agenda yang dibuat.
          </p>
        </div>
      ) : viewMode === 'gallery' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {events.map((ev) => {
            const depCount = Object.values(ev.dependent_options || {}).reduce(
              (acc, parentMap) =>
                acc + Object.values(parentMap).reduce((s, arr) => s + arr.length, 0),
              0
            );
            const pendaftar = regCountByEvent[ev.event_id] || 0;
            return (
              <article
                key={ev.event_id}
                className="p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/55 dark:bg-slate-900/40 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono-tabular">{ev.event_id}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        ev.is_active
                          ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                          : 'text-slate-400 font-medium'
                      }
                    >
                      {ev.is_active ? 'Aktif' : 'Nonaktif'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{pendaftar} pendaftar</span>
                  </div>

                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 leading-snug">
                    {ev.title}
                  </h3>

                  {ev.schedule_text && (
                    <p className="text-xs text-slate-600 dark:text-slate-300">{ev.schedule_text}</p>
                  )}

                  <div className="pt-1 space-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                    <p className="tabular-nums">
                      {ev.fields.length} pertanyaan
                      {depCount > 0 ? ` · ${depCount} opsi bercabang` : ''}
                    </p>
                    <p className="font-mono-tabular truncate">Format: {ev.rename_template}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-200/70 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => void handleCopyEventLink(ev.event_id)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
                  >
                    {copiedEventId === ev.event_id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span>Link Disalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 shrink-0" />
                        <span>Salin Link</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={togglingId === ev.event_id}
                    onClick={() => void handleToggleStatus(ev)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap disabled:opacity-50"
                  >
                    {togglingId === ev.event_id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    ) : (
                      <Power className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{ev.is_active ? 'Nonaktifkan' : 'Aktifkan'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setFeedback(null);
                      setFullZoomPaste('');
                      setEditingEvent(JSON.parse(JSON.stringify(ev)) as ZoomEventSchema);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 text-xs font-semibold transition-opacity whitespace-nowrap"
                  >
                    <Edit3 className="w-3.5 h-3.5 shrink-0" />
                    <span>Edit Form</span>
                  </button>

                  <button
                    type="button"
                    disabled={deletingId === ev.event_id}
                    onClick={() => void handleDeleteEvent(ev.event_id)}
                    aria-label={`Hapus agenda ${ev.title}`}
                    className="ml-auto inline-flex items-center justify-center p-2 rounded-lg border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50 transition-colors"
                  >
                    {deletingId === ev.event_id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="divide-y divide-slate-200/80 dark:divide-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden">
          {events.map((ev) => {
            const pendaftar = regCountByEvent[ev.event_id] || 0;
            return (
              <div
                key={ev.event_id}
                className="p-4 sm:p-5 bg-white/55 dark:bg-slate-900/40 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono-tabular">{ev.event_id}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        ev.is_active
                          ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                          : 'text-slate-400 font-medium'
                      }
                    >
                      {ev.is_active ? 'Aktif' : 'Nonaktif'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{ev.fields.length} pertanyaan</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{pendaftar} pendaftar</span>
                  </div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                    {ev.title}
                  </h3>
                  <p className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400 truncate">
                    Template: {ev.rename_template}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopyEventLink(ev.event_id)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
                  >
                    {copiedEventId === ev.event_id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span>Link Disalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 shrink-0" />
                        <span>Salin Link</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={togglingId === ev.event_id}
                    onClick={() => void handleToggleStatus(ev)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap disabled:opacity-50"
                  >
                    <Power className="w-3.5 h-3.5 shrink-0" />
                    <span>{ev.is_active ? 'Nonaktifkan' : 'Aktifkan'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setFeedback(null);
                      setFullZoomPaste('');
                      setEditingEvent(JSON.parse(JSON.stringify(ev)) as ZoomEventSchema);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 text-xs font-semibold transition-opacity whitespace-nowrap"
                  >
                    <Edit3 className="w-3.5 h-3.5 shrink-0" />
                    <span>Edit Form</span>
                  </button>

                  <button
                    type="button"
                    disabled={deletingId === ev.event_id}
                    onClick={() => void handleDeleteEvent(ev.event_id)}
                    aria-label={`Hapus agenda ${ev.title}`}
                    className="inline-flex items-center justify-center p-2 rounded-lg border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50 transition-colors"
                  >
                    {deletingId === ev.event_id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
