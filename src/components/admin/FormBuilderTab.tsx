import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Edit3,
  FileSpreadsheet,
  HelpCircle,
  LayoutGrid,
  Layers,
  Link2,
  List,
  Plus,
  Power,
  Save,
  Trash2,
  Upload,
  Users,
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
  getDependentOptionsForParent,
  parseOptionEntry,
  renderDisplayName,
} from '../../utils/zoomLink';
import { DotsWaveLoader } from '../ui/LoadingEffects';
import { NeumorphicToggle } from '../ui/NeumorphicToggle';

interface FormBuilderTabProps {
  adminCode: string;
  events: ZoomEventSchema[];
  registrations: RegistrationRecord[];
  onRefreshAll: () => Promise<void>;
  onOpenImportForEvent?: (eventId: string) => void;
  onOpenRecapForEvent?: (eventId: string) => void;
}

/**
 * Membuat kode tautan agenda dengan nomor urut 4 angka mulai dari 0001:
 * contoh: EVT-20261230-0001, EVT-20261230-0002, dst.
 */
function generateSequentialEventId(existingEvents: ZoomEventSchema[]): string {
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  let maxSeq = 0;

  existingEvents.forEach((ev) => {
    const id = (ev.event_id || '').trim();
    const datedMatch = id.match(/^EVT-\d{8}-(\d+)$/i);
    if (datedMatch) {
      const n = parseInt(datedMatch[1], 10);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
      return;
    }
    const trailingMatch = id.match(/-(\d{4})$/);
    if (trailingMatch) {
      const n = parseInt(trailingMatch[1], 10);
      // Abaikan angka tahun seperti 2026 agar urutan tetap mulai dari 0001
      if (Number.isFinite(n) && n < 1900 && n > maxSeq) {
        maxSeq = n;
      }
    }
  });

  const nextSeq = String(maxSeq + 1).padStart(4, '0');
  return `EVT-${today}-${nextSeq}`;
}

function createEmptyEvent(existingEvents: ZoomEventSchema[]): ZoomEventSchema {
  const slug = generateSequentialEventId(existingEvents);
  return {
    event_id: slug,
    title: '',
    description: '',
    schedule_text: '',
    zoom_base_url: 'https://telkomsel.zoom.us/j/',
    zoom_pwd: '',
    rename_template: '{{nama}}',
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
        auto_uppercase: false,
      },
    ],
    dependent_options: {},
  };
}

function slugifyFieldKey(text: string, fallback: string): string {
  const clean = text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return clean || fallback;
}

function isChoiceFieldType(type: FieldType): boolean {
  return type === 'radio' || type === 'select' || type === 'autosearch';
}

export const FormBuilderTab: React.FC<FormBuilderTabProps> = ({
  adminCode,
  events,
  registrations,
  onRefreshAll,
  onOpenImportForEvent,
  onOpenRecapForEvent,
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

  const [activeParentTabByField, setActiveParentTabByField] = React.useState<
    Record<string, string>
  >({});
  const [parentFilterByField, setParentFilterByField] = React.useState<Record<string, string>>({});
  const [bulkFieldKey, setBulkFieldKey] = React.useState<string | null>(null);
  const [bulkText, setBulkText] = React.useState<string>('');
  const [manualCategoryInput, setManualCategoryInput] = React.useState<Record<string, string>>({});
  const [presetVarTab, setPresetVarTab] = React.useState<number>(2);

  React.useEffect(() => {
    if (!editingEvent) return;
    const clamped = Math.min(Math.max(editingEvent.fields.length, 1), 5);
    setPresetVarTab(clamped);
  }, [editingEvent?.event_id, editingEvent?.fields.length]);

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
      // abaikan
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
        text: `Agenda "${ev.title}" berhasil ${!ev.is_active ? 'dibuka' : 'ditutup'}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Belum dapat mengubah status agenda.',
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
      setFeedback({ type: 'success', text: 'Agenda berhasil dihapus.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Belum dapat menghapus agenda.',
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
      auto_uppercase: false,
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

    const nextDeps: DependentOptionsMap = { ...editingEvent.dependent_options };
    if (patch.field_key && patch.field_key !== prevField.field_key) {
      if (nextDeps[prevField.field_key]) {
        nextDeps[patch.field_key] = nextDeps[prevField.field_key];
        delete nextDeps[prevField.field_key];
      }
      for (let i = 0; i < nextFields.length; i++) {
        if (nextFields[i].parent_field_key === prevField.field_key) {
          nextFields[i] = { ...nextFields[i], parent_field_key: patch.field_key };
        }
      }
    }

    // Jika tipe pertanyaan diubah jadi teks/angka, lepas kaitan pertanyaan di bawahnya
    if (patch.field_type && !isChoiceFieldType(patch.field_type)) {
      const targetKey = nextFields[idx].field_key;
      for (let i = 0; i < nextFields.length; i++) {
        if (nextFields[i].parent_field_key === targetKey) {
          nextFields[i] = { ...nextFields[i], parent_field_key: '' };
        }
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

    // Pastikan tidak ada pertanyaan yang mengikuti pertanyaan di bawahnya setelah dipindah urutan
    const reordered = copy.map((f, i) => {
      if (!f.parent_field_key) return { ...f, sort_order: i + 1 };
      const parentIdx = copy.findIndex((p) => p.field_key === f.parent_field_key);
      const validParent = parentIdx !== -1 && parentIdx < i && isChoiceFieldType(copy[parentIdx].field_type);
      return {
        ...f,
        parent_field_key: validParent ? f.parent_field_key : '',
        sort_order: i + 1,
      };
    });

    setEditingEvent({
      ...editingEvent,
      fields: reordered,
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

  const handleDependentTextareaChange = (
    fieldKey: string,
    parentValue: string,
    rawMultiline: string
  ) => {
    if (!editingEvent || !parentValue) return;
    const lines = rawMultiline === '' ? [] : rawMultiline.split('\n');
    setEditingEvent({
      ...editingEvent,
      dependent_options: {
        ...editingEvent.dependent_options,
        [fieldKey]: {
          ...(editingEvent.dependent_options[fieldKey] || {}),
          [parentValue]: lines,
        },
      },
    });
  };

  const handleApplyBulkMultiCategory = (fieldKey: string) => {
    if (!editingEvent || !bulkText.trim()) return;
    const lines = bulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const nextFieldMap: Record<string, string[]> = {
      ...(editingEvent.dependent_options[fieldKey] || {}),
    };

    lines.forEach((line) => {
      let pVal = '';
      let optVal = '';

      const colonSepIdx = line.indexOf('::');
      const tabSepIdx = line.indexOf('\t');
      if (colonSepIdx !== -1) {
        pVal = line.slice(0, colonSepIdx).trim();
        optVal = line.slice(colonSepIdx + 2).trim();
      } else if (tabSepIdx !== -1) {
        // Mendukung tempel langsung 2 kolom dari Microsoft Excel (Kategori [TAB] Pilihan)
        pVal = line.slice(0, tabSepIdx).trim();
        optVal = line.slice(tabSepIdx + 1).trim();
      } else {
        return;
      }

      if (!pVal || !optVal) return;
      const existing = nextFieldMap[pVal] || [];
      if (!existing.some((x) => x.trim().toLowerCase() === optVal.toLowerCase())) {
        nextFieldMap[pVal] = [...existing, optVal];
      }
    });

    setEditingEvent({
      ...editingEvent,
      dependent_options: {
        ...editingEvent.dependent_options,
        [fieldKey]: nextFieldMap,
      },
    });
    setBulkText('');
    setBulkFieldKey(null);
  };

  const handleAddManualParentCategory = (fieldKey: string) => {
    const label = (manualCategoryInput[fieldKey] || '').trim();
    if (!editingEvent || !label) return;
    const existingMap = editingEvent.dependent_options[fieldKey] || {};
    if (!existingMap[label]) {
      setEditingEvent({
        ...editingEvent,
        dependent_options: {
          ...editingEvent.dependent_options,
          [fieldKey]: {
            ...existingMap,
            [label]: [],
          },
        },
      });
    }
    setActiveParentTabByField((prev) => ({ ...prev, [fieldKey]: label }));
    setManualCategoryInput((prev) => ({ ...prev, [fieldKey]: '' }));
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEvent) return;

    const cleanedFields: FormFieldSchema[] = editingEvent.fields.map((f, idx) => {
      // Pastikan hanya boleh mengikuti pertanyaan di atasnya (bukan di bawahnya)
      let validParentKey = '';
      if (f.parent_field_key && isChoiceFieldType(f.field_type)) {
        const parentIdx = editingEvent.fields.findIndex((p) => p.field_key === f.parent_field_key);
        if (parentIdx !== -1 && parentIdx < idx && isChoiceFieldType(editingEvent.fields[parentIdx].field_type)) {
          validParentKey = f.parent_field_key;
        }
      }

      return {
        ...f,
        field_key: f.field_key.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_') || `kolom_${idx + 1}`,
        sort_order: idx + 1,
        options: (f.options || []).map((o) => o.trim()).filter(Boolean),
        parent_field_key: validParentKey,
        auto_uppercase: f.field_type === 'text' ? Boolean(f.auto_uppercase) : false,
      };
    });

    const cleanedDeps: DependentOptionsMap = {};
    Object.entries(editingEvent.dependent_options || {}).forEach(([fKey, byParent]) => {
      cleanedDeps[fKey] = {};
      Object.entries(byParent || {}).forEach(([pVal, list]) => {
        const cleanList = Array.from(
          new Set((list || []).map((item) => item.trim()).filter(Boolean))
        );
        if (cleanList.length > 0) {
          cleanedDeps[fKey][pVal] = cleanList;
        }
      });
    });

    const sanitizedEvent: ZoomEventSchema = {
      ...editingEvent,
      fields: cleanedFields,
      dependent_options: cleanedDeps,
    };

    setSaving(true);
    setFeedback(null);
    try {
      await zoomApi.saveEvent(adminCode, sanitizedEvent);
      await onRefreshAll();
      setEditingEvent(null);
      setFullZoomPaste('');
      setBulkFieldKey(null);
      setFeedback({ type: 'success', text: 'Agenda dan daftar pertanyaan berhasil disimpan.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Belum dapat menyimpan agenda.',
      });
    } finally {
      setSaving(false);
    }
  };

  const sampleAnswersForBuilder = React.useMemo(() => {
    if (!editingEvent) return { labels: {} as Record<string, string>, zoom: {} as Record<string, string> };
    const sampleAnswers: Record<string, string> = {};
    const sampleLabels: Record<string, string> = {};

    editingEvent.fields.forEach((f) => {
      const cleanOpts = (f.options || []).map((s) => s.trim()).filter(Boolean);
      let sampleLabel = '';
      let sampleZoom = '';

      if (f.field_key === 'nama') {
        sampleLabel = 'M Hatta';
        sampleZoom = 'M Hatta';
      } else if (f.parent_field_key) {
        const depMap = editingEvent.dependent_options?.[f.field_key] || {};
        const parentLbl = sampleLabels[f.parent_field_key] || '';
        const matchingKey =
          Object.keys(depMap).find((k) => k.toLowerCase() === parentLbl.toLowerCase()) ||
          Object.keys(depMap).find((k) => (depMap[k] || []).some((x) => x.trim())) ||
          '';
        const depList = (matchingKey ? depMap[matchingKey] || [] : [])
          .map((s) => s.trim())
          .filter(Boolean);
        if (depList.length > 0) {
          const parsed = parseOptionEntry(depList[0]);
          sampleLabel = parsed.label;
          sampleZoom = parsed.zoomValue;
        } else {
          sampleLabel = f.label || f.field_key;
          sampleZoom = sampleLabel;
        }
      } else if (cleanOpts.length > 0) {
        const parsed = parseOptionEntry(cleanOpts[0]);
        sampleLabel = parsed.label;
        sampleZoom = parsed.zoomValue;
      } else {
        sampleLabel = f.label || f.field_key;
        sampleZoom = sampleLabel;
      }

      if (f.field_type === 'text' && f.auto_uppercase) {
        sampleLabel = sampleLabel.toUpperCase();
        sampleZoom = sampleZoom.toUpperCase();
      }
      sampleLabels[f.field_key] = sampleLabel;
      sampleAnswers[f.field_key] = sampleZoom;
    });

    return { labels: sampleLabels, zoom: sampleAnswers };
  }, [editingEvent]);

  const liveExampleZoomName = React.useMemo(() => {
    if (!editingEvent) return '';
    return renderDisplayName(
      editingEvent.rename_template,
      sampleAnswersForBuilder.zoom,
      '6281234567890'
    );
  }, [editingEvent, sampleAnswersForBuilder]);

  const liveExampleZoomUrl = React.useMemo(() => {
    if (!editingEvent || !liveExampleZoomName) return '';
    return buildTelkomselZoomUrl(
      editingEvent.zoom_base_url,
      editingEvent.zoom_pwd,
      liveExampleZoomName
    );
  }, [editingEvent, liveExampleZoomName]);

  // Simulasi beberapa cabang otomatis (misal DPP tanpa lanjutan vs DPW 1 tingkat vs DPD lengkap)
  const branchPreviewScenarios = React.useMemo(() => {
    if (!editingEvent) return [] as Array<{ label: string; result: string }>;
    const hasDependent = editingEvent.fields.some((f) => Boolean(f.parent_field_key));
    if (!hasDependent) return [];

    // Cari pertanyaan induk utama (punya anak tetapi tidak punya induk sendiri)
    const childParentKeys = new Set(
      editingEvent.fields.map((f) => f.parent_field_key).filter(Boolean)
    );
    const rootChoiceField = editingEvent.fields.find(
      (f) => !f.parent_field_key && childParentKeys.has(f.field_key)
    );
    if (!rootChoiceField) return [];

    const rootOptions = (rootChoiceField.options || [])
      .map((s) => s.trim())
      .filter(Boolean)
      .map(parseOptionEntry);
    if (rootOptions.length === 0) return [];

    const simulateForRoot = (rootOpt: { label: string; zoomValue: string }) => {
      const simLabels: Record<string, string> = {};
      const simZoom: Record<string, string> = {};
      let activeBranchDepth = 1;

      editingEvent.fields.forEach((f) => {
        if (f.field_key === rootChoiceField.field_key) {
          simLabels[f.field_key] = rootOpt.label;
          simZoom[f.field_key] = rootOpt.zoomValue;
          return;
        }
        if (!f.parent_field_key) {
          simLabels[f.field_key] = sampleAnswersForBuilder.labels[f.field_key] || '';
          simZoom[f.field_key] = sampleAnswersForBuilder.zoom[f.field_key] || '';
          return;
        }
        const parentVal = simLabels[f.parent_field_key] || '';
        if (!parentVal) {
          simLabels[f.field_key] = '';
          simZoom[f.field_key] = '';
          return;
        }
        const depOpts = getDependentOptionsForParent(
          editingEvent.dependent_options,
          f.field_key,
          parentVal
        );
        if (depOpts.length > 0) {
          const parsed = parseOptionEntry(depOpts[0]);
          simLabels[f.field_key] = parsed.label;
          simZoom[f.field_key] = parsed.zoomValue;
          activeBranchDepth += 1;
        } else {
          simLabels[f.field_key] = '';
          simZoom[f.field_key] = '';
        }
      });

      return {
        rootLabel: rootOpt.label,
        depth: activeBranchDepth,
        rendered: renderDisplayName(editingEvent.rename_template, simZoom, '6281234567890'),
      };
    };

    const simulations = rootOptions.map(simulateForRoot);
    // Ambil maksimal 3 contoh dengan kedalaman cabang berbeda (mis. tanpa lanjutan, 1 lanjutan, penuh)
    const pickedByDepth = new Map<number, { rootLabel: string; depth: number; rendered: string }>();
    simulations.forEach((sim) => {
      if (!pickedByDepth.has(sim.depth)) {
        pickedByDepth.set(sim.depth, sim);
      }
    });

    const sorted = Array.from(pickedByDepth.values())
      .sort((a, b) => a.depth - b.depth)
      .slice(0, 3);

    if (sorted.length <= 1) return [];

    return sorted.map((s) => ({
      label:
        s.depth === 1
          ? `Jika pilih "${s.rootLabel}" (tanpa lanjutan)`
          : `Jika pilih "${s.rootLabel}" (${s.depth} bagian terisi)`,
      result: s.rendered,
    }));
  }, [editingEvent, sampleAnswersForBuilder]);

  // Preset format nama Zoom siap pakai untuk 1 s.d. 5 variabel
  const formatPresetsForActiveTab = React.useMemo(() => {
    if (!editingEvent) {
      return [] as Array<{
        title: string;
        template: string;
        preview: string;
        ready: boolean;
      }>;
    }

    const fields = editingEvent.fields;
    const ready = fields.length >= presetVarTab;

    // Utamakan kolom nama diletakkan sesuai kebiasaan Zoom (di belakang setelah asal/unit, atau di depan)
    const nameField =
      fields.find((f) => f.field_key === 'nama') ||
      fields.find((f) => f.field_type === 'text') ||
      fields[0];
    const otherFields = fields.filter((f) => f.field_id !== nameField?.field_id);

    const demoKeys = ['nama', 'unit', 'provinsi', 'kabupaten', 'jabatan'];
    const demoAnswers: Record<string, string> = {
      nama: 'M Hatta',
      unit: 'DPD',
      provinsi: 'Sulawesi Selatan',
      kabupaten: 'Makassar',
      jabatan: 'Ketua',
    };

    const nameKey = ready && nameField ? nameField.field_key : demoKeys[0];
    const pickedOthers: string[] = [];
    for (let i = 0; i < presetVarTab - 1; i++) {
      if (ready && otherFields[i]) {
        pickedOthers.push(otherFields[i].field_key);
      } else {
        pickedOthers.push(demoKeys[i + 1] || `pertanyaan_${i + 2}`);
      }
    }

    const previewAnswers = ready ? sampleAnswersForBuilder.zoom : demoAnswers;
    const makeItem = (title: string, template: string) => ({
      title,
      template,
      preview: renderDisplayName(template, previewAnswers, '6281234567890'),
      ready,
    });

    if (presetVarTab === 1) {
      const items = [makeItem('Nama Saja', `{{${nameKey}}}`)];
      if (ready && fields[0] && fields[0].field_key !== nameKey) {
        items.push(makeItem(`Hanya ${fields[0].label || 'Pertanyaan 1'}`, `{{${fields[0].field_key}}}`));
      }
      return items;
    }

    const joinedDash = pickedOthers.map((k) => `{{${k}}}`).join(' - ');

    if (presetVarTab === 2) {
      return [
        makeItem('Asal | Nama', `${joinedDash} | {{${nameKey}}}`),
        makeItem('Asal - Nama', `${joinedDash} - {{${nameKey}}}`),
        makeItem('Nama (Asal)', `{{${nameKey}}} (${joinedDash})`),
      ];
    }

    return [
      makeItem(`Asal (${presetVarTab - 1} bagian) | Nama`, `${joinedDash} | {{${nameKey}}}`),
      makeItem('Semua Pemisah Strip (-)', `${joinedDash} - {{${nameKey}}}`),
      makeItem('Nama di Depan', `{{${nameKey}}} | ${joinedDash}`),
    ];
  }, [editingEvent, presetVarTab, sampleAnswersForBuilder]);

  const handleInsertTokenToTemplate = (token: string) => {
    if (!editingEvent) return;
    const current = editingEvent.rename_template || '';
    const trimmedRight = current.replace(/\s+$/, '');

    if (!trimmedRight) {
      setEditingEvent({ ...editingEvent, rename_template: token });
      return;
    }

    // Jika akhir template sudah berupa tanda pemisah (|, -, /, (, [), cukup tambahkan spasi sebelum variabel
    const endsWithSeparator = /[-–—|/,:([]$/.test(trimmedRight);
    const nextTpl = endsWithSeparator
      ? `${trimmedRight}${/[([\]]$/.test(trimmedRight) ? '' : ' '}${token}`
      : `${trimmedRight} - ${token}`;

    setEditingEvent({ ...editingEvent, rename_template: nextTpl });
  };

  const handleAppendSeparatorToTemplate = (sep: '-' | '|') => {
    if (!editingEvent) return;
    const trimmedRight = (editingEvent.rename_template || '').replace(/\s+$/, '');
    if (!trimmedRight) return;
    // Ganti pemisah terakhir jika user menekan tombol pemisah dua kali
    const cleaned = trimmedRight.replace(/\s*[-–—|]+\s*$/, '');
    setEditingEvent({
      ...editingEvent,
      rename_template: `${cleaned} ${sep} `,
    });
  };

  if (editingEvent) {
    return (
      <form onSubmit={handleSaveEvent} className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {editingEvent.created_at ? 'Ubah Agenda & Pertanyaan' : 'Buat Agenda Pertemuan Baru'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tempel tautan Zoom, tentukan format nama peserta, lalu susun pertanyaan yang ingin diisi peserta.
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
              className="btn-liquid btn-liquid-subtle px-4 py-2 text-xs font-semibold whitespace-nowrap"
            >
              Kembali
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-liquid btn-liquid-primary inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold disabled:opacity-65 whitespace-nowrap"
            >
              {saving ? <DotsWaveLoader /> : <Save className="w-3.5 h-3.5 shrink-0" />}
              <span>{saving ? 'Menyimpan' : 'Simpan Agenda'}</span>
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

        {/* Informasi Dasar Agenda */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          <div className="space-y-1.5 xl:col-span-2">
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
              Kode Tautan Agenda <span className="text-red-500">*</span>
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
              placeholder="EVT-20261230-0001"
              className="glass-input w-full h-10 px-3.5 rounded-xl text-sm font-mono-tabular text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="space-y-1.5 xl:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Jadwal Pelaksanaan
            </label>
            <input
              type="text"
              value={editingEvent.schedule_text}
              onChange={(e) => setEditingEvent({ ...editingEvent, schedule_text: e.target.value })}
              placeholder="Contoh: Kamis, 15 Januari 2026 · 09:00 WITA"
              className="glass-input w-full h-10 px-3.5 rounded-xl text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="flex items-end pb-1">
            <NeumorphicToggle
              checked={editingEvent.is_active}
              onChange={(val) => setEditingEvent({ ...editingEvent, is_active: val })}
              label="Buka pendaftaran peserta"
              description={editingEvent.is_active ? 'Tautan aktif' : 'Sementara ditutup'}
            />
          </div>

          {/* Tautan Zoom */}
          <div className="md:col-span-2 xl:col-span-3 p-4 rounded-2xl bg-slate-100/75 dark:bg-slate-800/45 border border-slate-200/80 dark:border-slate-700/70 space-y-3">
            <div className="space-y-1">
              <label className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-700 dark:text-sky-300">
                <Link2 className="w-3.5 h-3.5 shrink-0" />
                <span>Tempel Tautan Zoom Lengkap (otomatis mengisi tautan &amp; kata sandi)</span>
              </label>
              <input
                type="url"
                value={fullZoomPaste}
                onChange={(e) => handleFullZoomPaste(e.target.value)}
                placeholder="Tempel tautan undangan Zoom di sini..."
                className="glass-input w-full h-10 px-3.5 rounded-xl text-xs font-mono-tabular text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Tautan Ruang Zoom <span className="text-red-500">*</span>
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
                  Kata Sandi Zoom (jika ada)
                </label>
                <input
                  type="text"
                  value={editingEvent.zoom_pwd}
                  onChange={(e) => setEditingEvent({ ...editingEvent, zoom_pwd: e.target.value })}
                  placeholder="Otomatis terisi saat menempel tautan lengkap"
                  className="glass-input w-full h-10 px-3.5 rounded-xl text-xs font-mono-tabular text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          </div>

          {/* Format Nama Peserta di Zoom */}
          <div className="space-y-3 md:col-span-2 xl:col-span-3 p-4 rounded-2xl bg-slate-100/65 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/70">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <label className="block text-xs font-bold text-slate-800 dark:text-slate-100">
                  Susunan Nama Peserta di Ruang Zoom <span className="text-red-500">*</span>
                </label>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Pilih template cepat (1–5 variabel) atau susun sendiri menggunakan tombol sisipkan.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-slate-500 dark:text-slate-400">Sisipkan:</span>
                {editingEvent.fields.map((f, fieldIdx) => (
                  <button
                    key={f.field_id}
                    type="button"
                    title={`${f.label || `Pertanyaan ${fieldIdx + 1}`} ({{${f.field_key}}})`}
                    onClick={() => handleInsertTokenToTemplate(`{{${f.field_key}}}`)}
                    className="btn-liquid btn-liquid-subtle px-2.5 py-1 text-xs font-semibold text-sky-700 dark:text-sky-300 whitespace-nowrap"
                  >
                    + Pertanyaan {fieldIdx + 1}
                  </button>
                ))}
                <button
                  type="button"
                  title="Tambahkan pemisah strip (-)"
                  onClick={() => handleAppendSeparatorToTemplate('-')}
                  className="btn-liquid btn-liquid-subtle px-2 py-1 text-xs font-mono-tabular font-bold text-slate-700 dark:text-slate-200"
                >
                  -
                </button>
                <button
                  type="button"
                  title="Tambahkan pemisah garis tegak (|)"
                  onClick={() => handleAppendSeparatorToTemplate('|')}
                  className="btn-liquid btn-liquid-subtle px-2 py-1 text-xs font-mono-tabular font-bold text-slate-700 dark:text-slate-200"
                >
                  |
                </button>
                {editingEvent.rename_template && (
                  <button
                    type="button"
                    onClick={() => setEditingEvent({ ...editingEvent, rename_template: '' })}
                    className="px-2 py-1 text-[11px] font-semibold text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 transition-colors"
                  >
                    Kosongkan
                  </button>
                )}
              </div>
            </div>

            {/* Template Cepat 1 - 5 Variabel */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">
                  Template Cepat:
                </span>
                {[1, 2, 3, 4, 5].map((count) => {
                  const isActiveTab = presetVarTab === count;
                  const isAvailable = editingEvent.fields.length >= count;
                  return (
                    <button
                      key={count}
                      type="button"
                      onClick={() => setPresetVarTab(count)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap border ${
                        isActiveTab
                          ? 'bg-sky-600 text-white border-sky-600 dark:bg-sky-500 dark:border-sky-500'
                          : isAvailable
                            ? 'bg-white/85 dark:bg-slate-900/60 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-sky-400'
                            : 'bg-slate-100/70 dark:bg-slate-900/30 text-slate-400 dark:text-slate-500 border-slate-200/70 dark:border-slate-800 hover:text-slate-600 dark:hover:text-slate-300'
                      }`}
                    >
                      {count} Variabel
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                {formatPresetsForActiveTab.map((preset) => {
                  const isSelected =
                    preset.ready && editingEvent.rename_template.trim() === preset.template.trim();
                  return (
                    <button
                      key={`${presetVarTab}-${preset.title}`}
                      type="button"
                      disabled={!preset.ready}
                      onClick={() =>
                        setEditingEvent({ ...editingEvent, rename_template: preset.template })
                      }
                      className={`p-2.5 rounded-xl border text-left transition-colors space-y-1 ${
                        isSelected
                          ? 'border-sky-600 dark:border-sky-400 bg-sky-50/90 dark:bg-sky-950/45'
                          : preset.ready
                            ? 'border-slate-200/90 dark:border-slate-700/80 bg-white/85 dark:bg-slate-900/60 hover:border-sky-400 dark:hover:border-sky-500'
                            : 'border-dashed border-slate-200 dark:border-slate-800 bg-white/40 dark:bg-slate-900/30 opacity-75 cursor-not-allowed'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100">
                          {preset.title}
                        </span>
                        {isSelected && (
                          <span className="text-[10px] font-bold text-sky-700 dark:text-sky-300">
                            Dipakai
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400 truncate">
                        {preset.template}
                      </p>
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        Contoh: {preset.preview}
                      </p>
                    </button>
                  );
                })}
              </div>

              {editingEvent.fields.length < presetVarTab && (
                <p className="text-[11px] text-amber-700 dark:text-amber-300">
                  Agenda ini baru memiliki {editingEvent.fields.length} pertanyaan. Tambahkan pertanyaan hingga minimal {presetVarTab} pertanyaan di bawah untuk langsung memakai template {presetVarTab} variabel.
                </p>
              )}
            </div>

            <input
              type="text"
              required
              value={editingEvent.rename_template}
              onChange={(e) =>
                setEditingEvent({ ...editingEvent, rename_template: e.target.value })
              }
              placeholder={
                editingEvent.fields.map((f) => `{{${f.field_key}}}`).join(' - ') || '{{nama}}'
              }
              className="glass-input w-full h-10 px-3.5 rounded-xl text-sm font-mono-tabular text-slate-900 dark:text-slate-100"
            />

            {liveExampleZoomName && (
              <div className="p-3 rounded-xl bg-white/85 dark:bg-slate-900/55 border border-slate-200/80 dark:border-slate-700/60 space-y-2 text-xs">
                <div className="space-y-0.5">
                  <p className="text-slate-600 dark:text-slate-300">
                    Contoh nama di Zoom:{' '}
                    <strong className="text-slate-900 dark:text-slate-100">
                      {liveExampleZoomName}
                    </strong>
                  </p>
                  {liveExampleZoomUrl && (
                    <p className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400 break-all">
                      {liveExampleZoomUrl}
                    </p>
                  )}
                </div>

                {branchPreviewScenarios.length > 0 && (
                  <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 space-y-1">
                    <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Simulasi otomatis jika ada pertanyaan lanjutan yang tertutup:
                    </p>
                    <div className="space-y-1">
                      {branchPreviewScenarios.map((sc) => (
                        <p key={sc.label} className="text-[11px] text-slate-600 dark:text-slate-300">
                          • {sc.label}:{' '}
                          <strong className="text-slate-900 dark:text-slate-100">{sc.result}</strong>
                        </p>
                      ))}
                    </div>
                  </div>
                )}

                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Tanda pemisah (<span className="font-mono-tabular">-</span> atau{' '}
                  <span className="font-mono-tabular">|</span>) otomatis merapikan diri bila suatu pilihan tidak memiliki pertanyaan lanjutan.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Penyusun Pertanyaan Dinamis */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Daftar Pertanyaan ({editingEvent.fields.length})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Dimulai dari Pertanyaan 1 (Nomor WhatsApp otomatis ditanyakan terpisah di awal dan tidak dihitung sebagai Pertanyaan 1).
            </p>
          </div>

          <div className="space-y-5">
            {editingEvent.fields.map((field, idx) => {
              // HANYA izinkan mengikuti pertanyaan PILIHAN yang berada DI ATAS pertanyaan ini (otherIdx < idx)
              const earlierChoiceQuestions = editingEvent.fields
                .map((other, otherIdx) => ({ other, otherIdx }))
                .filter(
                  ({ other, otherIdx }) => otherIdx < idx && isChoiceFieldType(other.field_type)
                );

              const validParentEntry = earlierChoiceQuestions.find(
                ({ other }) => other.field_key === field.parent_field_key
              );
              const parentField = validParentEntry ? validParentEntry.other : null;
              const isLinkedToEarlier = Boolean(parentField);

              const depMapForField = editingEvent.dependent_options[field.field_key] || {};
              const isChoiceType = isChoiceFieldType(field.field_type);

              // Kumpulkan semua pilihan dari pertanyaan induk:
              // 1) Jika induk memakai pilihan tetap -> ambil dari parentField.options
              // 2) Jika induk sendiri juga pertanyaan bertingkat (misal 3-4 tingkat: Prov -> Kab -> Kec -> Desa)
              //    -> ambil semua pilihan dari dependent_options[parentField.field_key]
              const parentOptionLabels: string[] = [];
              const addUniqueParentLabel = (rawOpt: string) => {
                const trimmed = rawOpt.trim();
                if (!trimmed) return;
                const lbl = parseOptionEntry(trimmed).label;
                if (lbl && !parentOptionLabels.includes(lbl)) {
                  parentOptionLabels.push(lbl);
                }
              };

              if (parentField) {
                if (parentField.parent_field_key) {
                  const parentDepMap = editingEvent.dependent_options[parentField.field_key] || {};
                  Object.values(parentDepMap).forEach((list) => {
                    (list || []).forEach(addUniqueParentLabel);
                  });
                } else {
                  (parentField.options || []).forEach(addUniqueParentLabel);
                }
              }
              Object.keys(depMapForField).forEach((k) => {
                if (k && !parentOptionLabels.includes(k)) {
                  parentOptionLabels.push(k);
                }
              });

              // Bangun jejak rantai tingkatan (contoh: Provinsi -> Kabupaten -> Kecamatan -> Desa)
              const chainTrail: string[] = [];
              if (isLinkedToEarlier) {
                let cursor: FormFieldSchema | undefined = field;
                const visited = new Set<string>();
                while (cursor && !visited.has(cursor.field_key)) {
                  visited.add(cursor.field_key);
                  chainTrail.unshift(cursor.label || cursor.field_key);
                  cursor = cursor.parent_field_key
                    ? editingEvent.fields.find((f) => f.field_key === cursor?.parent_field_key)
                    : undefined;
                }
              }

              const categoryQuery = (parentFilterByField[field.field_key] || '').trim().toLowerCase();
              const visibleParentLabels = categoryQuery
                ? parentOptionLabels.filter((lbl) => lbl.toLowerCase().includes(categoryQuery))
                : parentOptionLabels;

              const selectedParentTab =
                activeParentTabByField[field.field_key] &&
                parentOptionLabels.includes(activeParentTabByField[field.field_key])
                  ? activeParentTabByField[field.field_key]
                  : visibleParentLabels[0] || parentOptionLabels[0] || '';

              const currentDepLines = selectedParentTab
                ? depMapForField[selectedParentTab] || []
                : [];

              return (
                <div
                  key={field.field_id}
                  className="rounded-2xl border-2 border-slate-200/95 dark:border-slate-700/85 bg-white/80 dark:bg-slate-900/55 shadow-sm overflow-hidden"
                >
                  {/* Kepala Kartu Pertanyaan (Batas Jelas per Pertanyaan) */}
                  <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 bg-slate-100/90 dark:bg-slate-800/75 border-b border-slate-200/85 dark:border-slate-700/75">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-sky-600 dark:bg-sky-500 text-white text-xs font-bold font-mono-tabular shrink-0">
                        {idx + 1}
                      </span>
                      <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 truncate">
                        Pertanyaan {idx + 1}
                        {field.label &&
                        field.label.trim().toLowerCase() !== `pertanyaan ${idx + 1}` ? (
                          <span className="font-medium text-slate-500 dark:text-slate-400">
                            {' '}
                            — {field.label}
                          </span>
                        ) : null}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveField(idx, -1)}
                        aria-label="Naikkan urutan"
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-white dark:hover:bg-slate-700 disabled:opacity-30 transition-colors"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === editingEvent.fields.length - 1}
                        onClick={() => handleMoveField(idx, 1)}
                        aria-label="Turunkan urutan"
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-white dark:hover:bg-slate-700 disabled:opacity-30 transition-colors"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={editingEvent.fields.length <= 1}
                        onClick={() => handleRemoveField(idx)}
                        aria-label="Hapus pertanyaan"
                        className="p-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 disabled:opacity-30 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Isi Kartu Pertanyaan */}
                  <div className="p-4 sm:p-5 space-y-4">
                  {/* Baris Utama */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                        Judul Pertanyaan <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={field.label}
                        onChange={(e) => {
                          const newLabel = e.target.value;
                          const isDefaultKey = field.field_key.startsWith('pertanyaan_');
                          handleUpdateField(idx, {
                            label: newLabel,
                            ...(isDefaultKey
                              ? { field_key: slugifyFieldKey(newLabel, field.field_key) }
                              : {}),
                          });
                        }}
                        placeholder="Contoh: Nama Lengkap / Asal Daerah"
                        className="glass-input w-full h-10 px-3 rounded-xl text-xs text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                        Jenis Jawaban
                      </label>
                      <select
                        value={field.field_type}
                        onChange={(e) => {
                          const nextType = e.target.value as FieldType;
                          handleUpdateField(idx, {
                            field_type: nextType,
                            parent_field_key: isChoiceFieldType(nextType)
                              ? field.parent_field_key
                              : '',
                            auto_uppercase: nextType === 'text' ? field.auto_uppercase : false,
                          });
                        }}
                        className="glass-input w-full h-10 px-3 rounded-xl text-xs text-slate-900 dark:text-slate-100"
                      >
                        <option value="text" className="bg-white dark:bg-slate-900">
                          Isian Teks
                        </option>
                        <option value="number" className="bg-white dark:bg-slate-900">
                          Isian Angka
                        </option>
                        <option value="radio" className="bg-white dark:bg-slate-900">
                          Pilihan Tombol (Pilih Satu)
                        </option>
                        <option value="select" className="bg-white dark:bg-slate-900">
                          Daftar Pilihan (Dropdown)
                        </option>
                        <option value="autosearch" className="bg-white dark:bg-slate-900">
                          Daftar Pilihan + Pencarian
                        </option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                        Kode Singkat (untuk susunan nama)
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
                        className="glass-input w-full h-10 px-3 rounded-xl text-xs font-mono-tabular text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  </div>

                  {/* Baris Tambahan: Contoh Isian + Neumorphic Toggles */}
                  <div className="flex flex-wrap items-center gap-4">
                    <input
                      type="text"
                      value={field.placeholder}
                      onChange={(e) => handleUpdateField(idx, { placeholder: e.target.value })}
                      placeholder="Teks contoh di dalam kotak (opsional)..."
                      className="glass-input flex-1 min-w-[200px] h-9 px-3 rounded-xl text-xs text-slate-900 dark:text-slate-100"
                    />

                    <NeumorphicToggle
                      size="sm"
                      checked={field.required}
                      onChange={(val) => handleUpdateField(idx, { required: val })}
                      label="Wajib diisi"
                    />

                    {field.field_type === 'text' && (
                      <NeumorphicToggle
                        size="sm"
                        checked={Boolean(field.auto_uppercase)}
                        onChange={(val) => handleUpdateField(idx, { auto_uppercase: val })}
                        label="Otomatis Huruf Besar (CAPS)"
                      />
                    )}
                  </div>

                  {/* Pengaturan Daftar Pilihan (hanya untuk jenis Pilihan/Dropdown) */}
                  {isChoiceType && (
                    <div className="p-4 rounded-xl bg-slate-50/90 dark:bg-slate-800/45 border border-slate-200/80 dark:border-slate-700/70 space-y-4">
                      {/* Jika di atas pertanyaan ini SUDAH ada pertanyaan pilihan lain, tampilkan pilihan aturan */}
                      {earlierChoiceQuestions.length > 0 ? (
                        <div className="space-y-2">
                          <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                            Aturan Daftar Pilihan
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <button
                              type="button"
                              onClick={() => handleUpdateField(idx, { parent_field_key: '' })}
                              className={`p-3 rounded-xl border text-left transition-colors space-y-0.5 ${
                                !isLinkedToEarlier
                                  ? 'border-sky-600 dark:border-sky-400 bg-sky-50/90 dark:bg-sky-950/50'
                                  : 'border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/50 hover:border-slate-300'
                              }`}
                            >
                              <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                                Pilihan tetap (sama untuk semua)
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                                Semua peserta melihat daftar pilihan yang sama persis.
                              </p>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                if (!isLinkedToEarlier && earlierChoiceQuestions[0]) {
                                  handleUpdateField(idx, {
                                    parent_field_key: earlierChoiceQuestions[0].other.field_key,
                                  });
                                }
                              }}
                              className={`p-3 rounded-xl border text-left transition-colors space-y-0.5 ${
                                isLinkedToEarlier
                                  ? 'border-sky-600 dark:border-sky-400 bg-sky-50/90 dark:bg-sky-950/50'
                                  : 'border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/50 hover:border-slate-300'
                              }`}
                            >
                              <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                                Pilihan berubah sesuai pertanyaan di atasnya
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                                Contoh: jika di atas peserta pilih DPW, maka di sini hanya muncul daftar Provinsi.
                              </p>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Pertanyaan ini memakai <strong>daftar pilihan tetap</strong>. Jika ingin membuat daftar pilihan lanjutan yang berubah otomatis, buat pertanyaan pilihan baru di bawah pertanyaan ini.
                        </p>
                      )}

                      {/* Panduan Singkat Teks Pilihan vs Singkatan Nama Zoom */}
                      <div className="p-3 rounded-xl bg-white/85 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-700/60 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed flex items-start gap-2">
                        <HelpCircle className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <p>
                            <strong>Cara mengisi:</strong> Tulis 1 pilihan per baris (tekan{' '}
                            <strong>Enter</strong> untuk baris baru).
                          </p>
                          <p>
                            <strong>Ingin nama di Zoom lebih singkat?</strong> Pisahkan dengan tanda{' '}
                            <span className="font-mono-tabular font-bold">|</span>. Contoh:{' '}
                            <span className="font-mono-tabular">Sulawesi Selatan | SULSEL</span> → di
                            formulir tampil <strong>Sulawesi Selatan</strong>, di Zoom menjadi{' '}
                            <strong>SULSEL</strong>. Jika ingin sama, tulis biasa tanpa tanda{' '}
                            <span className="font-mono-tabular">|</span>.
                          </p>
                        </div>
                      </div>

                      {/* MODE 1: Pilihan Tetap */}
                      {!isLinkedToEarlier && (
                        <div className="space-y-1.5">
                          <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                            Isi Daftar Pilihan (1 baris = 1 pilihan)
                          </label>
                          <textarea
                            rows={4}
                            value={(field.options || []).join('\n')}
                            onChange={(e) => {
                              const rawVal = e.target.value;
                              handleUpdateField(idx, {
                                options: rawVal === '' ? [] : rawVal.split('\n'),
                              });
                            }}
                            placeholder={'DPP\nDPW\nDPD'}
                            className="glass-input w-full p-3 rounded-xl text-xs font-mono-tabular text-slate-900 dark:text-slate-100 leading-relaxed"
                          />
                        </div>
                      )}

                      {/* MODE 2: Pilihan Berubah Mengikuti Pertanyaan di Atasnya */}
                      {isLinkedToEarlier && parentField && (
                        <div className="space-y-3">
                          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                              Mengikuti jawaban dari:
                            </label>
                            <select
                              value={field.parent_field_key}
                              onChange={(e) =>
                                handleUpdateField(idx, { parent_field_key: e.target.value })
                              }
                              className="glass-input h-9 px-3 rounded-xl text-xs font-semibold text-slate-900 dark:text-slate-100 sm:max-w-sm w-full"
                            >
                              {earlierChoiceQuestions.map(({ other, otherIdx }) => (
                                <option
                                  key={other.field_id}
                                  value={other.field_key}
                                  className="bg-white dark:bg-slate-900"
                                >
                                  Pertanyaan {otherIdx + 1} — {other.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          {chainTrail.length >= 2 && (
                            <p className="text-[11px] font-medium text-sky-700 dark:text-sky-300">
                              Alur bertingkat ({chainTrail.length} tingkat):{' '}
                              <strong>{chainTrail.join(' → ')}</strong>
                            </p>
                          )}

                          {parentOptionLabels.length > 0 ? (
                            <div className="space-y-2.5">
                              {parentOptionLabels.length > 8 && (
                                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                                  <input
                                    type="text"
                                    value={parentFilterByField[field.field_key] || ''}
                                    onChange={(e) =>
                                      setParentFilterByField((prev) => ({
                                        ...prev,
                                        [field.field_key]: e.target.value,
                                      }))
                                    }
                                    placeholder={`Cari dari ${parentOptionLabels.length} pilihan "${parentField.label}"...`}
                                    className="glass-input h-9 px-3 rounded-xl text-xs text-slate-900 dark:text-slate-100 sm:max-w-xs w-full"
                                  />
                                  <select
                                    value={selectedParentTab}
                                    onChange={(e) =>
                                      setActiveParentTabByField((prev) => ({
                                        ...prev,
                                        [field.field_key]: e.target.value,
                                      }))
                                    }
                                    className="glass-input h-9 px-3 rounded-xl text-xs font-semibold text-slate-900 dark:text-slate-100 sm:max-w-xs w-full"
                                  >
                                    {visibleParentLabels.map((pLabel) => {
                                      const count = (depMapForField[pLabel] || []).filter((s) =>
                                        s.trim()
                                      ).length;
                                      return (
                                        <option
                                          key={pLabel}
                                          value={pLabel}
                                          className="bg-white dark:bg-slate-900"
                                        >
                                          {pLabel} ({count} pilihan)
                                        </option>
                                      );
                                    })}
                                  </select>
                                </div>
                              )}

                              <div className="flex flex-wrap items-center gap-1.5 max-h-28 overflow-y-auto pr-1">
                                {visibleParentLabels.map((pLabel) => {
                                  const count = (depMapForField[pLabel] || []).filter((s) =>
                                    s.trim()
                                  ).length;
                                  const isTabActive = selectedParentTab === pLabel;
                                  return (
                                    <button
                                      key={pLabel}
                                      type="button"
                                      onClick={() =>
                                        setActiveParentTabByField((prev) => ({
                                          ...prev,
                                          [field.field_key]: pLabel,
                                        }))
                                      }
                                      className={`btn-liquid px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                                        isTabActive
                                          ? 'btn-liquid-primary'
                                          : 'btn-liquid-subtle'
                                      }`}
                                    >
                                      {pLabel} ({count})
                                    </button>
                                  );
                                })}
                              </div>

                              {selectedParentTab && (
                                <div className="space-y-1.5">
                                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                                    Daftar pilihan khusus jika peserta memilih &ldquo;
                                    {selectedParentTab}&rdquo; (1 baris = 1 pilihan):
                                  </label>
                                  <textarea
                                    rows={5}
                                    value={currentDepLines.join('\n')}
                                    onChange={(e) =>
                                      handleDependentTextareaChange(
                                        field.field_key,
                                        selectedParentTab,
                                        e.target.value
                                      )
                                    }
                                    placeholder={`Tulis pilihan untuk ${selectedParentTab}, tekan Enter untuk baris baru...\nContoh:\nDPW Aceh\nDPW Sulawesi Selatan | DPW SULSEL`}
                                    className="glass-input w-full p-3 rounded-xl text-xs font-mono-tabular text-slate-900 dark:text-slate-100 leading-relaxed"
                                  />
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="p-3 rounded-xl bg-amber-50/90 dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-900/50 text-xs text-amber-800 dark:text-amber-300 space-y-2">
                              <p>
                                Pertanyaan <strong>{parentField.label}</strong> di atas belum memiliki
                                daftar pilihan. Isi daftar pilihan pada pertanyaan tersebut dulu,
                                atau tambahkan kategori manual di bawah ini:
                              </p>
                              <div className="flex items-center gap-2">
                                <input
                                  type="text"
                                  value={manualCategoryInput[field.field_key] || ''}
                                  onChange={(e) =>
                                    setManualCategoryInput((prev) => ({
                                      ...prev,
                                      [field.field_key]: e.target.value,
                                    }))
                                  }
                                  placeholder="Contoh: DPW"
                                  className="glass-input h-9 px-3 rounded-lg text-xs text-slate-900 dark:text-slate-100 w-44"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleAddManualParentCategory(field.field_key)}
                                  className="btn-liquid btn-liquid-primary px-3 py-2 text-xs font-semibold whitespace-nowrap"
                                >
                                  Tambah Kategori
                                </button>
                              </div>
                            </div>
                          )}

                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={() =>
                                setBulkFieldKey((prev) =>
                                  prev === field.field_key ? null : field.field_key
                                )
                              }
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline"
                            >
                              <Upload className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {bulkFieldKey === field.field_key
                                  ? 'Tutup tempel banyak kategori'
                                  : 'Tempel banyak kategori sekaligus (dari Excel 2 kolom atau format Induk :: Pilihan)'}
                              </span>
                            </button>

                            {bulkFieldKey === field.field_key && (
                              <div className="mt-2.5 space-y-2">
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  Bisa langsung salin 2 kolom dari Excel (Kolom 1: Jawaban Induk, Kolom 2: Pilihan) lalu tempel di bawah ini, atau pakai tanda <span className="font-mono-tabular font-semibold">::</span>.
                                </p>
                                <textarea
                                  rows={5}
                                  value={bulkText}
                                  onChange={(e) => setBulkText(e.target.value)}
                                  placeholder={
                                    'Sulawesi Selatan :: Kota Makassar\nSulawesi Selatan :: Kab. Gowa\nAceh :: Kota Banda Aceh'
                                  }
                                  className="glass-input w-full p-3 rounded-xl text-xs font-mono-tabular text-slate-900 dark:text-slate-100"
                                />
                                <div className="flex justify-end">
                                  <button
                                    type="button"
                                    onClick={() => handleApplyBulkMultiCategory(field.field_key)}
                                    className="btn-liquid btn-liquid-emerald px-4 py-2 text-xs font-semibold whitespace-nowrap"
                                  >
                                    Masukkan ke Daftar Pilihan
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Tombol Tambah Pertanyaan di Bawah */}
          <div className="pt-1 flex justify-center sm:justify-start">
            <button
              type="button"
              onClick={handleAddField}
              className="btn-liquid btn-liquid-subtle w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 text-xs font-bold text-sky-700 dark:text-sky-300 border-dashed whitespace-nowrap"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Tambah Pertanyaan Baru (Pertanyaan {editingEvent.fields.length + 1})</span>
            </button>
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
            Agenda &amp; Formulir Pendaftaran
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Setiap agenda memiliki tautan pendaftaran dan susunan pertanyaan tersendiri.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
            <button
              type="button"
              onClick={() => setViewMode('gallery')}
              aria-label="Tampilan Kartu"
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
              setEditingEvent(createEmptyEvent(events));
            }}
            className="btn-liquid btn-liquid-primary inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold whitespace-nowrap"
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
            Belum ada agenda pertemuan yang dibuat.
          </p>
        </div>
      ) : viewMode === 'gallery' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4">
          {events.map((ev) => {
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
                      {ev.is_active ? 'Dibuka' : 'Ditutup'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{pendaftar} peserta hadir</span>
                  </div>

                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 leading-snug">
                    {ev.title}
                  </h3>

                  {ev.schedule_text && (
                    <p className="text-xs text-slate-600 dark:text-slate-300">{ev.schedule_text}</p>
                  )}

                  <div className="pt-1 space-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                    <p className="tabular-nums">{ev.fields.length} pertanyaan</p>
                    <p className="font-mono-tabular truncate">Nama Zoom: {ev.rename_template}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-200/70 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => void handleCopyEventLink(ev.event_id)}
                    className="btn-liquid btn-liquid-subtle inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold whitespace-nowrap"
                  >
                    {copiedEventId === ev.event_id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span>Tautan Disalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 shrink-0" />
                        <span>Salin Tautan</span>
                      </>
                    )}
                  </button>

                  {onOpenRecapForEvent && (
                    <button
                      type="button"
                      onClick={() => onOpenRecapForEvent(ev.event_id)}
                      className="btn-liquid btn-liquid-subtle inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-sky-700 dark:text-sky-300 whitespace-nowrap"
                    >
                      <Users className="w-3.5 h-3.5 shrink-0" />
                      <span>Rincian Peserta</span>
                    </button>
                  )}

                  {onOpenImportForEvent && (
                    <button
                      type="button"
                      onClick={() => onOpenImportForEvent(ev.event_id)}
                      className="btn-liquid btn-liquid-subtle inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 whitespace-nowrap"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                      <span>Impor Excel</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={togglingId === ev.event_id}
                    onClick={() => void handleToggleStatus(ev)}
                    className="btn-liquid btn-liquid-subtle inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                  >
                    {togglingId === ev.event_id ? (
                      <DotsWaveLoader />
                    ) : (
                      <Power className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{ev.is_active ? 'Tutup' : 'Buka'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setFeedback(null);
                      setFullZoomPaste('');
                      setEditingEvent(JSON.parse(JSON.stringify(ev)) as ZoomEventSchema);
                    }}
                    className="btn-liquid btn-liquid-dark inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold whitespace-nowrap"
                  >
                    <Edit3 className="w-3.5 h-3.5 shrink-0" />
                    <span>Ubah</span>
                  </button>

                  <button
                    type="button"
                    disabled={deletingId === ev.event_id}
                    onClick={() => void handleDeleteEvent(ev.event_id)}
                    aria-label={`Hapus agenda ${ev.title}`}
                    className="ml-auto inline-flex items-center justify-center p-2 rounded-lg border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50 transition-colors"
                  >
                    {deletingId === ev.event_id ? (
                      <DotsWaveLoader />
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
                      {ev.is_active ? 'Dibuka' : 'Ditutup'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{ev.fields.length} pertanyaan</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{pendaftar} peserta hadir</span>
                  </div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                    {ev.title}
                  </h3>
                  <p className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400 truncate">
                    Nama Zoom: {ev.rename_template}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopyEventLink(ev.event_id)}
                    className="btn-liquid btn-liquid-subtle inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold whitespace-nowrap"
                  >
                    {copiedEventId === ev.event_id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span>Tautan Disalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 shrink-0" />
                        <span>Salin Tautan</span>
                      </>
                    )}
                  </button>

                  {onOpenRecapForEvent && (
                    <button
                      type="button"
                      onClick={() => onOpenRecapForEvent(ev.event_id)}
                      className="btn-liquid btn-liquid-subtle inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-sky-700 dark:text-sky-300 whitespace-nowrap"
                    >
                      <Users className="w-3.5 h-3.5 shrink-0" />
                      <span>Rincian Peserta</span>
                    </button>
                  )}

                  {onOpenImportForEvent && (
                    <button
                      type="button"
                      onClick={() => onOpenImportForEvent(ev.event_id)}
                      className="btn-liquid btn-liquid-subtle inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 whitespace-nowrap"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                      <span>Impor Excel</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={togglingId === ev.event_id}
                    onClick={() => void handleToggleStatus(ev)}
                    className="btn-liquid btn-liquid-subtle inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                  >
                    {togglingId === ev.event_id ? (
                      <DotsWaveLoader />
                    ) : (
                      <Power className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{ev.is_active ? 'Tutup' : 'Buka'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setFeedback(null);
                      setFullZoomPaste('');
                      setEditingEvent(JSON.parse(JSON.stringify(ev)) as ZoomEventSchema);
                    }}
                    className="btn-liquid btn-liquid-dark inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold whitespace-nowrap"
                  >
                    <Edit3 className="w-3.5 h-3.5 shrink-0" />
                    <span>Ubah</span>
                  </button>

                  <button
                    type="button"
                    disabled={deletingId === ev.event_id}
                    onClick={() => void handleDeleteEvent(ev.event_id)}
                    aria-label={`Hapus agenda ${ev.title}`}
                    className="inline-flex items-center justify-center p-2 rounded-lg border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50 transition-colors"
                  >
                    {deletingId === ev.event_id ? (
                      <DotsWaveLoader />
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
