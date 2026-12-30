import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ClipboardCopy,
  Copy,
  Download,
  Filter,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  JoinHistoryRecord,
  RegistrationRecord,
  ZoomEventSchema,
} from '../../types/zoom';
import { zoomApi } from '../../services/zoomApi';
import { downloadExcelWorkbook } from '../../utils/excel';
import { formatDateTimeID, renderDisplayName } from '../../utils/zoomLink';
import { SignalSyncLoader } from '../ui/LoadingEffects';

interface RecapHistoryTabProps {
  adminCode: string;
  events: ZoomEventSchema[];
  initialRegistrations: RegistrationRecord[];
  initialHistory: JoinHistoryRecord[];
  focusTarget?: { eventId: string; nonce: number } | null;
}

interface DynamicColumn {
  key: string;
  label: string;
  fieldType?: string;
}

type SortDirection = 'asc' | 'desc';

interface SortConfig {
  key: string;
  direction: SortDirection;
}

type CopyMode = 'name_only' | 'custom_format' | 'full_data';
type NameCopySource = 'field_name' | 'zoom_name';
type CustomCopyStyle = 'columns' | 'template';
type FullCopyFormat = 'excel_tsv' | 'whatsapp_list';

async function copyToClipboardSafe(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }
}

function prettifyKeyLabel(key: string): string {
  return key
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export const RecapHistoryTab: React.FC<RecapHistoryTabProps> = ({
  adminCode,
  events,
  initialRegistrations,
  initialHistory,
  focusTarget,
}) => {
  const [subTab, setSubTab] = React.useState<'registrations' | 'history'>('registrations');
  const [selectedEventId, setSelectedEventId] = React.useState<string>(() => {
    if (focusTarget?.eventId) return focusTarget.eventId;
    return events[0]?.event_id || '';
  });
  const [search, setSearch] = React.useState('');
  const [registrations, setRegistrations] =
    React.useState<RegistrationRecord[]>(initialRegistrations);
  const [history, setHistory] = React.useState<JoinHistoryRecord[]>(initialHistory);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [copiedId, setCopiedId] = React.useState<string | null>(null);

  // Filter dinamis per variabel pertanyaan + status join
  const [showFilters, setShowFilters] = React.useState(true);
  const [fieldFilters, setFieldFilters] = React.useState<Record<string, string>>({});
  const [joinStatusFilter, setJoinStatusFilter] = React.useState<'all' | 'first' | 'rejoin'>('all');

  // Sort setiap kolom
  const [regSort, setRegSort] = React.useState<SortConfig>({
    key: 'first_join_at',
    direction: 'desc',
  });
  const [histSort, setHistSort] = React.useState<SortConfig>({
    key: 'joined_at',
    direction: 'desc',
  });

  // Modal Salin Data Peserta (sesuai filter & sort aktif)
  const [copyModalOpen, setCopyModalOpen] = React.useState(false);
  const [copyMode, setCopyMode] = React.useState<CopyMode>('name_only');
  const [nameCopySource, setNameCopySource] = React.useState<NameCopySource>('field_name');
  const [copyNumbered, setCopyNumbered] = React.useState(true);
  const [copyIncludeHeader, setCopyIncludeHeader] = React.useState(false);
  const [customCopyStyle, setCustomCopyStyle] = React.useState<CustomCopyStyle>('columns');
  const [customSelectedCols, setCustomSelectedCols] = React.useState<string[]>([]);
  const [customSeparator, setCustomSeparator] = React.useState<' - ' | ' | ' | ', ' | '\t'>(' - ');
  const [customTemplate, setCustomTemplate] = React.useState('');
  const [fullCopyFormat, setFullCopyFormat] = React.useState<FullCopyFormat>('excel_tsv');
  const [bulkCopiedFeedback, setBulkCopiedFeedback] = React.useState(false);

  // Tangani pintasan "Rincian Peserta" dari kartu agenda
  React.useEffect(() => {
    if (focusTarget?.eventId) {
      setSelectedEventId(focusTarget.eventId);
      setSubTab('registrations');
      setFieldFilters({});
      setJoinStatusFilter('all');
      setSearch('');
    }
  }, [focusTarget?.eventId, focusTarget?.nonce]);

  // Jika daftar agenda baru termuat & selectedEventId masih kosong saat pertama kali
  const hasAutoSelectedRef = React.useRef(Boolean(selectedEventId));
  React.useEffect(() => {
    if (!hasAutoSelectedRef.current && events.length > 0 && !selectedEventId) {
      hasAutoSelectedRef.current = true;
      setSelectedEventId(events[0].event_id);
    }
  }, [events, selectedEventId]);

  React.useEffect(() => {
    if (!selectedEventId) {
      setRegistrations(initialRegistrations);
      setHistory(initialHistory);
    }
  }, [initialRegistrations, initialHistory, selectedEventId]);

  const eventMap = React.useMemo(() => {
    const map: Record<string, ZoomEventSchema> = {};
    events.forEach((ev) => {
      map[ev.event_id] = ev;
    });
    return map;
  }, [events]);

  const activeEventSchema = React.useMemo(
    () => (selectedEventId ? eventMap[selectedEventId] || null : null),
    [selectedEventId, eventMap]
  );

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

  // Reset filter variabel saat berganti agenda
  React.useEffect(() => {
    setFieldFilters({});
    setJoinStatusFilter('all');
  }, [selectedEventId]);

  // Bangun daftar kolom variabel pertanyaan secara dinamis sesuai agenda terpilih
  const dynamicFieldColumns = React.useMemo<DynamicColumn[]>(() => {
    const cols: DynamicColumn[] = [];
    const seen = new Set<string>();

    // Peta label fallback dari seluruh agenda
    const globalLabelMap: Record<string, { label: string; fieldType?: string }> = {};
    events.forEach((ev) => {
      ev.fields.forEach((f) => {
        if (!globalLabelMap[f.field_key]) {
          globalLabelMap[f.field_key] = { label: f.label || f.field_key, fieldType: f.field_type };
        }
      });
    });

    if (activeEventSchema) {
      activeEventSchema.fields.forEach((f) => {
        if (!seen.has(f.field_key)) {
          seen.add(f.field_key);
          cols.push({
            key: f.field_key,
            label: f.label || prettifyKeyLabel(f.field_key),
            fieldType: f.field_type,
          });
        }
      });
    }

    // Tambahkan kolom jawaban lain yang mungkin ada di data historis
    registrations.forEach((reg) => {
      Object.keys(reg.answers || {}).forEach((k) => {
        if (!k || seen.has(k)) return;
        seen.add(k);
        const foundMeta = globalLabelMap[k];
        cols.push({
          key: k,
          label: foundMeta?.label || prettifyKeyLabel(k),
          fieldType: foundMeta?.fieldType,
        });
      });
    });

    return cols;
  }, [activeEventSchema, events, registrations]);

  // Deteksi kolom "nama" utama pada agenda ini (jika ada)
  const primaryNameKey = React.useMemo(() => {
    const exactNama = dynamicFieldColumns.find((c) => c.key === 'nama');
    if (exactNama) return exactNama.key;
    const namedLike = dynamicFieldColumns.find(
      (c) => c.key.includes('nama') || c.label.toLowerCase().includes('nama')
    );
    if (namedLike) return namedLike.key;
    return dynamicFieldColumns[0]?.key || '';
  }, [dynamicFieldColumns]);

  // Opsi filter untuk setiap variabel pertanyaan yang ada di agenda
  const filterableFieldConfigs = React.useMemo(() => {
    return dynamicFieldColumns
      .map((col) => {
        const valueCounts = new Map<string, number>();
        let emptyCount = 0;

        registrations.forEach((reg) => {
          const val = String(reg.answers?.[col.key] || '').trim();
          if (!val) {
            emptyCount += 1;
          } else {
            valueCounts.set(val, (valueCounts.get(val) || 0) + 1);
          }
        });

        const sortedOptions = Array.from(valueCounts.entries())
          .sort((a, b) => a[0].localeCompare(b[0], 'id', { numeric: true, sensitivity: 'base' }))
          .map(([value, count]) => ({ value, count }));

        return {
          col,
          options: sortedOptions,
          emptyCount,
        };
      })
      .filter((cfg) => {
        // Jangan penuhi panel filter dengan dropdown ratusan nama unik (sudah ada kotak Cari),
        // tetapi tetap tampilkan semua pertanyaan pilihan & variabel kategori/wilayah/instansi.
        const isChoice =
          cfg.col.fieldType === 'radio' ||
          cfg.col.fieldType === 'select' ||
          cfg.col.fieldType === 'autosearch';
        if (isChoice) return cfg.options.length > 0 || cfg.emptyCount > 0;
        if (cfg.col.key === primaryNameKey) return false;
        return cfg.options.length > 0 && cfg.options.length <= 150;
      });
  }, [dynamicFieldColumns, registrations, primaryNameKey]);

  const activeFilterCount = React.useMemo(() => {
    const fieldActive = Object.values(fieldFilters).filter(Boolean).length;
    const statusActive = joinStatusFilter !== 'all' ? 1 : 0;
    return fieldActive + statusActive;
  }, [fieldFilters, joinStatusFilter]);

  // Sinkronkan pilihan kolom default di modal Salin saat daftar kolom berubah
  React.useEffect(() => {
    const defaultKeys: string[] = [];
    if (primaryNameKey) {
      defaultKeys.push(`field:${primaryNameKey}`);
    } else {
      defaultKeys.push('display_name');
    }
    dynamicFieldColumns.forEach((c) => {
      if (c.key !== primaryNameKey && defaultKeys.length < 3) {
        defaultKeys.push(`field:${c.key}`);
      }
    });
    setCustomSelectedCols(defaultKeys);

    const tplParts = dynamicFieldColumns.slice(0, 3).map((c) => `{{${c.key}}}`);
    setCustomTemplate(tplParts.length > 0 ? tplParts.join(' - ') : '{{display_name}}');
  }, [selectedEventId, dynamicFieldColumns, primaryNameKey]);

  // Filter + Search + Sort untuk Rekap Peserta
  const filteredAndSortedRegistrations = React.useMemo(() => {
    const q = search.trim().toLowerCase();

    const filtered = registrations.filter((r) => {
      // Filter status masuk
      if (joinStatusFilter === 'first' && r.join_count > 1) return false;
      if (joinStatusFilter === 'rejoin' && r.join_count <= 1) return false;

      // Filter per variabel pertanyaan
      for (const [fKey, expected] of Object.entries(fieldFilters)) {
        if (!expected) continue;
        const actual = String(r.answers?.[fKey] || '').trim();
        if (expected === '__EMPTY__') {
          if (actual !== '') return false;
        } else if (actual.toLowerCase() !== expected.toLowerCase()) {
          return false;
        }
      }

      // Pencarian bebas
      if (!q) return true;
      const eventTitle = (eventMap[r.event_id]?.title || r.event_id || '').toLowerCase();
      const answersStr = Object.values(r.answers || {}).join(' ').toLowerCase();
      return (
        r.wa_number.toLowerCase().includes(q) ||
        r.display_name.toLowerCase().includes(q) ||
        eventTitle.includes(q) ||
        answersStr.includes(q)
      );
    });

    const dir = regSort.direction === 'asc' ? 1 : -1;
    const sorted = [...filtered].sort((a, b) => {
      if (regSort.key === 'join_count') {
        return (a.join_count - b.join_count) * dir;
      }
      if (regSort.key === 'first_join_at' || regSort.key === 'last_join_at') {
        const ta = new Date(a[regSort.key] || 0).getTime() || 0;
        const tb = new Date(b[regSort.key] || 0).getTime() || 0;
        return (ta - tb) * dir;
      }
      if (regSort.key === 'wa_number') {
        return a.wa_number.localeCompare(b.wa_number, 'id', { numeric: true }) * dir;
      }
      if (regSort.key === 'display_name') {
        return (
          a.display_name.localeCompare(b.display_name, 'id', {
            numeric: true,
            sensitivity: 'base',
          }) * dir
        );
      }
      if (regSort.key === 'event_title') {
        const ea = eventMap[a.event_id]?.title || a.event_id;
        const eb = eventMap[b.event_id]?.title || b.event_id;
        return ea.localeCompare(eb, 'id', { numeric: true, sensitivity: 'base' }) * dir;
      }
      if (regSort.key.startsWith('field:')) {
        const fKey = regSort.key.slice(6);
        const va = String(a.answers?.[fKey] || '').trim();
        const vb = String(b.answers?.[fKey] || '').trim();
        if (!va && vb) return 1; // Letakkan yang kosong di bawah agar enak dibaca
        if (va && !vb) return -1;
        return va.localeCompare(vb, 'id', { numeric: true, sensitivity: 'base' }) * dir;
      }
      return 0;
    });

    return sorted;
  }, [registrations, search, fieldFilters, joinStatusFilter, regSort, eventMap]);

  // Filter + Search + Sort untuk Riwayat Masuk
  const filteredAndSortedHistory = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = !q
      ? history
      : history.filter((h) => {
          const answersStr = Object.values(h.answers || {}).join(' ').toLowerCase();
          const statusText = h.join_type === 'REJOIN_UPDATE' ? 'masuk ulang' : 'masuk pertama';
          const eventTitle = (eventMap[h.event_id]?.title || h.event_id || '').toLowerCase();
          return (
            h.wa_number.toLowerCase().includes(q) ||
            h.display_name.toLowerCase().includes(q) ||
            statusText.includes(q) ||
            eventTitle.includes(q) ||
            answersStr.includes(q)
          );
        });

    const dir = histSort.direction === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (histSort.key === 'joined_at') {
        const ta = new Date(a.joined_at || 0).getTime() || 0;
        const tb = new Date(b.joined_at || 0).getTime() || 0;
        return (ta - tb) * dir;
      }
      if (histSort.key === 'wa_number') {
        return a.wa_number.localeCompare(b.wa_number, 'id', { numeric: true }) * dir;
      }
      if (histSort.key === 'join_type') {
        return a.join_type.localeCompare(b.join_type) * dir;
      }
      if (histSort.key === 'display_name') {
        return (
          a.display_name.localeCompare(b.display_name, 'id', {
            numeric: true,
            sensitivity: 'base',
          }) * dir
        );
      }
      if (histSort.key === 'event_title') {
        const ea = eventMap[a.event_id]?.title || a.event_id;
        const eb = eventMap[b.event_id]?.title || b.event_id;
        return ea.localeCompare(eb, 'id', { numeric: true, sensitivity: 'base' }) * dir;
      }
      return 0;
    });
  }, [history, search, histSort, eventMap]);

  const metrics = React.useMemo(() => {
    const uniqueCount = registrations.length;
    const filteredCount = filteredAndSortedRegistrations.length;
    const totalJoins = history.length;
    const firstJoins = history.filter((h) => h.join_type === 'JOIN_FIRST').length;
    const rejoins = history.filter((h) => h.join_type === 'REJOIN_UPDATE').length;
    return { uniqueCount, filteredCount, totalJoins, firstJoins, rejoins };
  }, [registrations, filteredAndSortedRegistrations, history]);

  const toggleRegSort = (colKey: string) => {
    setRegSort((prev) =>
      prev.key === colKey
        ? { key: colKey, direction: prev.direction === 'asc' ? 'desc' : 'asc' }
        : {
            key: colKey,
            direction: colKey === 'join_count' || colKey === 'first_join_at' ? 'desc' : 'asc',
          }
    );
  };

  const toggleHistSort = (colKey: string) => {
    setHistSort((prev) =>
      prev.key === colKey
        ? { key: colKey, direction: prev.direction === 'asc' ? 'desc' : 'asc' }
        : { key: colKey, direction: colKey === 'joined_at' ? 'desc' : 'asc' }
    );
  };

  const renderSortIcon = (current: SortConfig, colKey: string) => {
    if (current.key !== colKey) {
      return <ArrowUpDown className="w-3.5 h-3.5 opacity-40 shrink-0" />;
    }
    return current.direction === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
    );
  };

  // Daftar seluruh kolom yang tersedia untuk fitur Salin Format Pilihan
  const copyableColumnDefs = React.useMemo(() => {
    const list: Array<{ id: string; token: string; label: string }> = [
      { id: 'wa_number', token: 'wa_number', label: 'Nomor WA' },
    ];
    if (!selectedEventId) {
      list.push({ id: 'event_title', token: 'agenda', label: 'Agenda' });
    }
    dynamicFieldColumns.forEach((col) => {
      list.push({ id: `field:${col.key}`, token: col.key, label: col.label });
    });
    list.push(
      { id: 'display_name', token: 'display_name', label: 'Nama di Zoom' },
      { id: 'first_join_at', token: 'pertama_join', label: 'Pertama Kali Join' },
      { id: 'join_count', token: 'jml_join', label: 'Jml Join' }
    );
    return list;
  }, [dynamicFieldColumns, selectedEventId]);

  const getCellValueForCopy = React.useCallback(
    (reg: RegistrationRecord, colId: string): string => {
      if (colId === 'wa_number') return reg.wa_number;
      if (colId === 'event_title') return eventMap[reg.event_id]?.title || reg.event_id;
      if (colId === 'display_name') return reg.display_name;
      if (colId === 'first_join_at') return formatDateTimeID(reg.first_join_at);
      if (colId === 'last_join_at') return formatDateTimeID(reg.last_join_at);
      if (colId === 'join_count') return `${reg.join_count}x`;
      if (colId.startsWith('field:')) {
        const fKey = colId.slice(6);
        return String(reg.answers?.[fKey] || '').trim();
      }
      return '';
    },
    [eventMap]
  );

  // Bangun teks salinan sesuai mode, filter, dan sort aktif
  const generatedCopyText = React.useMemo(() => {
    const rows = filteredAndSortedRegistrations;
    if (rows.length === 0) return '';

    if (copyMode === 'name_only') {
      return rows
        .map((reg, idx) => {
          const nameVal =
            nameCopySource === 'field_name' && primaryNameKey
              ? String(reg.answers?.[primaryNameKey] || '').trim() || reg.display_name
              : reg.display_name;
          return copyNumbered ? `${idx + 1}. ${nameVal}` : nameVal;
        })
        .join('\n');
    }

    if (copyMode === 'custom_format') {
      if (customCopyStyle === 'template') {
        const tpl = customTemplate.trim() || '{{display_name}}';
        return rows
          .map((reg, idx) => {
            const answerBag: Record<string, string> = {
              ...(reg.answers || {}),
              wa_number: reg.wa_number,
              agenda: eventMap[reg.event_id]?.title || reg.event_id,
              display_name: reg.display_name,
              pertama_join: formatDateTimeID(reg.first_join_at),
              jml_join: `${reg.join_count}x`,
            };
            const line = renderDisplayName(tpl, answerBag, reg.wa_number);
            return copyNumbered ? `${idx + 1}. ${line}` : line;
          })
          .join('\n');
      }

      // Mode centang kolom + pemisah
      const activeCols =
        customSelectedCols.length > 0 ? customSelectedCols : ['display_name'];
      const lines: string[] = [];

      if (copyIncludeHeader) {
        const headerLabels = activeCols.map(
          (id) => copyableColumnDefs.find((c) => c.id === id)?.label || id
        );
        const headerPrefix = copyNumbered ? (customSeparator === '\t' ? 'No\t' : 'No. ') : '';
        lines.push(`${headerPrefix}${headerLabels.join(customSeparator)}`);
      }

      rows.forEach((reg, idx) => {
        const values = activeCols.map((id) => getCellValueForCopy(reg, id));
        const body =
          customSeparator === '\t'
            ? values.join('\t')
            : values.filter(Boolean).join(customSeparator);
        const prefix = copyNumbered
          ? customSeparator === '\t'
            ? `${idx + 1}\t`
            : `${idx + 1}. `
          : '';
        lines.push(`${prefix}${body}`);
      });

      return lines.join('\n');
    }

    // Mode 3: Salin Keseluruhan Data (lengkap semua kolom)
    const allColIds = copyableColumnDefs.map((c) => c.id);
    if (fullCopyFormat === 'excel_tsv') {
      const header = ['No', ...copyableColumnDefs.map((c) => c.label)].join('\t');
      const dataLines = rows.map((reg, idx) =>
        [String(idx + 1), ...allColIds.map((id) => getCellValueForCopy(reg, id))].join('\t')
      );
      return [header, ...dataLines].join('\n');
    }

    // Format daftar teks rapi untuk dibagikan ke WhatsApp
    const titleHeader = activeEventSchema
      ? `Rekap Peserta: ${activeEventSchema.title} (${rows.length} peserta)`
      : `Rekap Peserta Semua Agenda (${rows.length} peserta)`;
    const itemLines = rows.map((reg, idx) => {
      const parts = allColIds
        .map((id) => {
          const val = getCellValueForCopy(reg, id);
          if (!val) return '';
          const lbl = copyableColumnDefs.find((c) => c.id === id)?.label || id;
          return `${lbl}: ${val}`;
        })
        .filter(Boolean);
      return `${idx + 1}. ${parts.join(' | ')}`;
    });
    return `${titleHeader}\n\n${itemLines.join('\n')}`;
  }, [
    filteredAndSortedRegistrations,
    copyMode,
    nameCopySource,
    primaryNameKey,
    copyNumbered,
    copyIncludeHeader,
    customCopyStyle,
    customTemplate,
    customSelectedCols,
    customSeparator,
    fullCopyFormat,
    copyableColumnDefs,
    getCellValueForCopy,
    eventMap,
    activeEventSchema,
  ]);

  const copyPreviewLines = React.useMemo(() => {
    if (!generatedCopyText) return '';
    const lines = generatedCopyText.split('\n');
    if (lines.length <= 7) return generatedCopyText;
    return `${lines.slice(0, 7).join('\n')}\n... (+${lines.length - 7} baris lainnya)`;
  }, [generatedCopyText]);

  const handleCopySingleText = async (id: string, text: string) => {
    const ok = await copyToClipboardSafe(text);
    if (ok) {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    }
  };

  const handleExecuteBulkCopy = async () => {
    if (!generatedCopyText) return;
    const ok = await copyToClipboardSafe(generatedCopyText);
    if (ok) {
      setBulkCopiedFeedback(true);
      window.setTimeout(() => setBulkCopiedFeedback(false), 2200);
    }
  };

  const handleToggleCustomCol = (colId: string) => {
    setCustomSelectedCols((prev) =>
      prev.includes(colId) ? prev.filter((id) => id !== colId) : [...prev, colId]
    );
  };

  const handleInsertCustomCopyToken = (token: string) => {
    const trimmed = customTemplate.replace(/\s+$/, '');
    if (!trimmed) {
      setCustomTemplate(`{{${token}}}`);
      return;
    }
    const endsWithSep = /[-–—|/,:([]$/.test(trimmed);
    setCustomTemplate(
      endsWithSep
        ? `${trimmed}${/[([\]]$/.test(trimmed) ? '' : ' '}{{${token}}}`
        : `${trimmed} - {{${token}}}`
    );
  };

  const handleResetFilters = () => {
    setFieldFilters({});
    setJoinStatusFilter('all');
    setSearch('');
  };

  const handleExportExcel = () => {
    const slug = selectedEventId || 'semua-agenda';
    const stamp = new Date().toISOString().slice(0, 10);

    if (subTab === 'registrations') {
      const headers = [
        'No',
        'Nomor WhatsApp',
        ...(selectedEventId ? [] : ['Agenda']),
        ...dynamicFieldColumns.map((c) => c.label),
        'Nama di Zoom',
        'Pertama Kali Join',
        'Terakhir Join',
        'Jml Join',
        'Status',
        'Tautan Zoom',
      ];
      const rows = filteredAndSortedRegistrations.map((r, idx) => [
        idx + 1,
        r.wa_number,
        ...(selectedEventId ? [] : [eventMap[r.event_id]?.title || r.event_id]),
        ...dynamicFieldColumns.map((c) => r.answers?.[c.key] || ''),
        r.display_name,
        formatDateTimeID(r.first_join_at),
        formatDateTimeID(r.last_join_at),
        r.join_count,
        r.last_join_type === 'REJOIN_UPDATE' ? 'Masuk Ulang' : 'Masuk Pertama',
        r.zoom_url,
      ]);
      downloadExcelWorkbook(`rincian-peserta-${slug}-${stamp}.xlsx`, [
        {
          name: 'Rincian Peserta',
          headers,
          rows,
          textColumnIndexes: [1],
        },
      ]);
    } else {
      const headers = [
        'No',
        'Waktu Masuk',
        'Agenda',
        'Nomor WhatsApp',
        'Keterangan',
        'Nama di Zoom',
        'Tautan Zoom',
      ];
      const rows = filteredAndSortedHistory.map((h, idx) => [
        idx + 1,
        formatDateTimeID(h.joined_at),
        eventMap[h.event_id]?.title || h.event_id,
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
          textColumnIndexes: [3],
        },
      ]);
    }
  };

  // Hitung total kolom tabel Rekap Peserta untuk colSpan baris kosong
  const regTableColSpan =
    1 + // No
    1 + // Nomor WA
    (selectedEventId ? 0 : 1) + // Agenda (jika semua agenda)
    dynamicFieldColumns.length + // Seluruh variabel pertanyaan
    1 + // Nama di Zoom
    1 + // Pertama Kali Join
    1 + // Jml Join
    1; // Tindakan

  return (
    <div className="space-y-5">
      {/* Header & Tombol Aksi Utama */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            Rincian Peserta &amp; Riwayat Masuk
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Lihat seluruh kolom pertanyaan per agenda, saring berdasarkan variabel apa saja, urutkan per kolom, salin sesuai tampilan aktif, atau unduh Excel (.xlsx).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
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

          {subTab === 'registrations' && (
            <button
              type="button"
              onClick={() => {
                setBulkCopiedFeedback(false);
                setCopyModalOpen(true);
              }}
              disabled={filteredAndSortedRegistrations.length === 0}
              className="btn-liquid btn-liquid-dark inline-flex items-center gap-1.5 px-4 py-2 rounded-xl disabled:opacity-50 text-xs font-semibold whitespace-nowrap"
            >
              <ClipboardCopy className="w-3.5 h-3.5 shrink-0" />
              <span>Salin Data ({filteredAndSortedRegistrations.length})</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleExportExcel}
            disabled={
              subTab === 'registrations'
                ? filteredAndSortedRegistrations.length === 0
                : filteredAndSortedHistory.length === 0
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
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {activeFilterCount > 0 || search.trim() ? 'Peserta Sesuai Filter' : 'Peserta Terdaftar'}
          </p>
          <p className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-slate-50">
            {activeFilterCount > 0 || search.trim()
              ? `${metrics.filteredCount} / ${metrics.uniqueCount}`
              : metrics.uniqueCount}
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

      {/* Pilihan Sub-Tab, Agenda, Pencarian, & Tombol Filter Variabel */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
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
            Rincian Peserta ({filteredAndSortedRegistrations.length})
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
            Riwayat Masuk ({filteredAndSortedHistory.length})
          </button>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1 xl:justify-end">
          <select
            value={selectedEventId}
            onChange={(e) => setSelectedEventId(e.target.value)}
            aria-label="Pilih agenda"
            className="glass-input h-10 px-3 rounded-xl text-xs font-semibold text-slate-900 dark:text-slate-100 sm:w-64"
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
              placeholder="Cari WA, nama, unit, wilayah..."
              className="glass-input w-full h-10 pl-9 pr-8 rounded-xl text-xs text-slate-900 dark:text-slate-100"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Hapus pencarian"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {subTab === 'registrations' && (
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              className={`btn-liquid inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap ${
                showFilters || activeFilterCount > 0
                  ? 'btn-liquid-primary'
                  : 'btn-liquid-subtle'
              }`}
            >
              <Filter className="w-3.5 h-3.5 shrink-0" />
              <span>Filter Variabel</span>
              {activeFilterCount > 0 && (
                <span className="ml-0.5 px-1.5 py-0.5 rounded-md bg-white/25 text-[10px] font-mono-tabular">
                  {activeFilterCount}
                </span>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Panel Filter Dinamis Berdasarkan Variabel / Pertanyaan Agenda */}
      {subTab === 'registrations' && showFilters && (
        <div className="p-4 rounded-2xl bg-slate-50/90 dark:bg-slate-900/50 border border-slate-200/85 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
              <SlidersHorizontal className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
              <span>
                Filter Berdasarkan Variabel Pertanyaan
                {activeEventSchema ? ` — ${activeEventSchema.title}` : ''}
              </span>
            </div>

            {(activeFilterCount > 0 || search.trim() !== '') && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:underline"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>Reset Semua Filter</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {filterableFieldConfigs.map(({ col, options, emptyCount }) => {
              const currentVal = fieldFilters[col.key] || '';
              return (
                <div key={col.key} className="space-y-1">
                  <label
                    htmlFor={`flt-${col.key}`}
                    className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate"
                  >
                    {col.label}
                  </label>
                  <select
                    id={`flt-${col.key}`}
                    value={currentVal}
                    onChange={(e) =>
                      setFieldFilters((prev) => ({
                        ...prev,
                        [col.key]: e.target.value,
                      }))
                    }
                    className={`glass-input w-full h-9 px-3 rounded-xl text-xs text-slate-900 dark:text-slate-100 ${
                      currentVal ? '!border-sky-500 dark:!border-sky-400 font-semibold' : ''
                    }`}
                  >
                    <option value="" className="bg-white dark:bg-slate-900">
                      Semua {col.label}
                    </option>
                    {options.map((opt) => (
                      <option
                        key={opt.value}
                        value={opt.value}
                        className="bg-white dark:bg-slate-900"
                      >
                        {opt.value} ({opt.count})
                      </option>
                    ))}
                    {emptyCount > 0 && (
                      <option value="__EMPTY__" className="bg-white dark:bg-slate-900">
                        (Kosong / Tanpa Pilihan) ({emptyCount})
                      </option>
                    )}
                  </select>
                </div>
              );
            })}

            {/* Filter Jumlah Join */}
            <div className="space-y-1">
              <label
                htmlFor="flt-join-status"
                className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
              >
                Status Kehadiran
              </label>
              <select
                id="flt-join-status"
                value={joinStatusFilter}
                onChange={(e) =>
                  setJoinStatusFilter(e.target.value as 'all' | 'first' | 'rejoin')
                }
                className={`glass-input w-full h-9 px-3 rounded-xl text-xs text-slate-900 dark:text-slate-100 ${
                  joinStatusFilter !== 'all'
                    ? '!border-sky-500 dark:!border-sky-400 font-semibold'
                    : ''
                }`}
              >
                <option value="all" className="bg-white dark:bg-slate-900">
                  Semua Status Join
                </option>
                <option value="first" className="bg-white dark:bg-slate-900">
                  Baru 1x Join (Masuk Pertama)
                </option>
                <option value="rejoin" className="bg-white dark:bg-slate-900">
                  Lebih dari 1x Join (Masuk Ulang)
                </option>
              </select>
            </div>
          </div>

          {filterableFieldConfigs.length === 0 && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Belum ada data variabel pilihan untuk disaring pada agenda ini. Gunakan kotak pencarian di atas untuk menyaring nama atau nomor WA.
            </p>
          )}
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs font-medium text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Info Baris & Petunjuk Urutan */}
      {subTab === 'registrations' && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <p className="tabular-nums">
            Menampilkan{' '}
            <strong className="text-slate-800 dark:text-slate-100">
              {filteredAndSortedRegistrations.length}
            </strong>{' '}
            dari{' '}
            <strong className="text-slate-800 dark:text-slate-100">{registrations.length}</strong>{' '}
            peserta. Klik judul kolom mana saja untuk mengurutkan.
          </p>
          {dynamicFieldColumns.length > 0 && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Geser tabel ke kanan bila kolom pertanyaan cukup banyak.
            </p>
          )}
        </div>
      )}

      {/* Tabel Data Lengkap dengan Warna Baris Ganjil-Genap (Zebra Striping) */}
      <div className="overflow-x-auto border border-slate-200/90 dark:border-slate-800 rounded-2xl shadow-xs">
        {subTab === 'registrations' ? (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b-2 border-slate-200 dark:border-slate-700 bg-slate-100/95 dark:bg-slate-800/90 text-xs font-bold text-slate-700 dark:text-slate-200">
                <th className="py-3 px-3.5 text-center whitespace-nowrap w-12">No</th>

                <th className="py-3 px-4 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleRegSort('wa_number')}
                    className="inline-flex items-center gap-1.5 hover:text-sky-700 dark:hover:text-sky-300 transition-colors"
                  >
                    <span>Nomor WA</span>
                    {renderSortIcon(regSort, 'wa_number')}
                  </button>
                </th>

                {!selectedEventId && (
                  <th className="py-3 px-4 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleRegSort('event_title')}
                      className="inline-flex items-center gap-1.5 hover:text-sky-700 dark:hover:text-sky-300 transition-colors"
                    >
                      <span>Agenda</span>
                      {renderSortIcon(regSort, 'event_title')}
                    </button>
                  </th>
                )}

                {dynamicFieldColumns.map((col) => (
                  <th key={col.key} className="py-3 px-4 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleRegSort(`field:${col.key}`)}
                      className="inline-flex items-center gap-1.5 hover:text-sky-700 dark:hover:text-sky-300 transition-colors"
                    >
                      <span>{col.label}</span>
                      {renderSortIcon(regSort, `field:${col.key}`)}
                    </button>
                  </th>
                ))}

                <th className="py-3 px-4 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleRegSort('display_name')}
                    className="inline-flex items-center gap-1.5 hover:text-sky-700 dark:hover:text-sky-300 transition-colors"
                  >
                    <span>Nama di Zoom</span>
                    {renderSortIcon(regSort, 'display_name')}
                  </button>
                </th>

                <th className="py-3 px-4 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleRegSort('first_join_at')}
                    className="inline-flex items-center gap-1.5 hover:text-sky-700 dark:hover:text-sky-300 transition-colors"
                  >
                    <span>Pertama Kali Join</span>
                    {renderSortIcon(regSort, 'first_join_at')}
                  </button>
                </th>

                <th className="py-3 px-4 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleRegSort('join_count')}
                    className="inline-flex items-center justify-end gap-1.5 ml-auto hover:text-sky-700 dark:hover:text-sky-300 transition-colors"
                  >
                    <span>Jml Join</span>
                    {renderSortIcon(regSort, 'join_count')}
                  </button>
                </th>

                <th className="py-3 px-4 text-right whitespace-nowrap">Tindakan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/75 dark:divide-slate-800/80 text-xs">
              {filteredAndSortedRegistrations.length === 0 ? (
                <tr>
                  <td
                    colSpan={regTableColSpan}
                    className="py-10 px-4 text-center text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-900/60"
                  >
                    {registrations.length === 0
                      ? 'Belum ada peserta yang tercatat pada agenda ini.'
                      : 'Tidak ada peserta yang cocok dengan kata kunci atau filter yang dipilih.'}
                  </td>
                </tr>
              ) : (
                filteredAndSortedRegistrations.map((reg, idx) => {
                  const isEvenRow = idx % 2 === 1;
                  return (
                    <tr
                      key={reg.registration_id}
                      className={`transition-colors ${
                        isEvenRow
                          ? 'bg-sky-50/70 dark:bg-slate-800/75'
                          : 'bg-white dark:bg-slate-900/70'
                      } hover:bg-sky-100/75 dark:hover:bg-sky-950/55`}
                    >
                      <td className="py-3 px-3.5 text-center font-mono-tabular text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {idx + 1}
                      </td>

                      <td className="py-3 px-4 font-mono-tabular font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {reg.wa_number}
                      </td>

                      {!selectedEventId && (
                        <td className="py-3 px-4 font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap">
                          {eventMap[reg.event_id]?.title || reg.event_id}
                        </td>
                      )}

                      {dynamicFieldColumns.map((col) => {
                        const cellVal = String(reg.answers?.[col.key] || '').trim();
                        const isNameCol = col.key === primaryNameKey;
                        return (
                          <td
                            key={col.key}
                            className={`py-3 px-4 whitespace-nowrap ${
                              isNameCol
                                ? 'font-semibold text-slate-900 dark:text-slate-50'
                                : 'text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {cellVal || (
                              <span className="text-slate-300 dark:text-slate-600">—</span>
                            )}
                          </td>
                        );
                      })}

                      <td className="py-3 px-4 font-medium text-sky-900 dark:text-sky-200 whitespace-nowrap">
                        {reg.display_name}
                      </td>

                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                        {formatDateTimeID(reg.first_join_at)}
                      </td>

                      <td className="py-3 px-4 text-right font-mono-tabular font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {reg.join_count}x
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopySingleText(reg.registration_id, reg.zoom_url)
                          }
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
                  );
                })
              )}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b-2 border-slate-200 dark:border-slate-700 bg-slate-100/95 dark:bg-slate-800/90 text-xs font-bold text-slate-700 dark:text-slate-200">
                <th className="py-3 px-3.5 text-center whitespace-nowrap w-12">No</th>
                <th className="py-3 px-4 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleHistSort('joined_at')}
                    className="inline-flex items-center gap-1.5 hover:text-sky-700 dark:hover:text-sky-300 transition-colors"
                  >
                    <span>Waktu Masuk</span>
                    {renderSortIcon(histSort, 'joined_at')}
                  </button>
                </th>
                <th className="py-3 px-4 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleHistSort('wa_number')}
                    className="inline-flex items-center gap-1.5 hover:text-sky-700 dark:hover:text-sky-300 transition-colors"
                  >
                    <span>Nomor WA</span>
                    {renderSortIcon(histSort, 'wa_number')}
                  </button>
                </th>
                <th className="py-3 px-4 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleHistSort('join_type')}
                    className="inline-flex items-center gap-1.5 hover:text-sky-700 dark:hover:text-sky-300 transition-colors"
                  >
                    <span>Keterangan</span>
                    {renderSortIcon(histSort, 'join_type')}
                  </button>
                </th>
                <th className="py-3 px-4 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleHistSort('display_name')}
                    className="inline-flex items-center gap-1.5 hover:text-sky-700 dark:hover:text-sky-300 transition-colors"
                  >
                    <span>Nama di Zoom</span>
                    {renderSortIcon(histSort, 'display_name')}
                  </button>
                </th>
                <th className="py-3 px-4 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleHistSort('event_title')}
                    className="inline-flex items-center gap-1.5 hover:text-sky-700 dark:hover:text-sky-300 transition-colors"
                  >
                    <span>Agenda</span>
                    {renderSortIcon(histSort, 'event_title')}
                  </button>
                </th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Tautan Zoom</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/75 dark:divide-slate-800/80 text-xs">
              {filteredAndSortedHistory.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-10 px-4 text-center text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-900/60"
                  >
                    Belum ada riwayat masuk yang tercatat.
                  </td>
                </tr>
              ) : (
                filteredAndSortedHistory.map((item, idx) => {
                  const isEvenRow = idx % 2 === 1;
                  return (
                    <tr
                      key={item.history_id}
                      className={`transition-colors ${
                        isEvenRow
                          ? 'bg-sky-50/70 dark:bg-slate-800/75'
                          : 'bg-white dark:bg-slate-900/70'
                      } hover:bg-sky-100/75 dark:hover:bg-sky-950/55`}
                    >
                      <td className="py-3 px-3.5 text-center font-mono-tabular text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {idx + 1}
                      </td>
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
                      <td className="py-3 px-4 font-medium text-slate-800 dark:text-slate-100 whitespace-nowrap">
                        {item.display_name}
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {eventMap[item.event_id]?.title || item.event_id}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => void handleCopySingleText(item.history_id, item.zoom_url)}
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
                  );
                })
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* MODAL SALIN DATA PESERTA (MENGIKUTI FILTER & SORT AKTIF) */}
      {copyModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
          onClick={() => setCopyModalOpen(false)}
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-5 sm:p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Salin Data Peserta ({filteredAndSortedRegistrations.length} baris)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Hasil salinan otomatis mengikuti pencarian, filter variabel, dan urutan kolom yang sedang aktif.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCopyModalOpen(false)}
                aria-label="Tutup jendela salin"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Pilihan 3 Mode Salin */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setCopyMode('name_only')}
                className={`p-3 rounded-xl border text-left transition-colors space-y-0.5 ${
                  copyMode === 'name_only'
                    ? 'border-sky-600 dark:border-sky-400 bg-sky-50/90 dark:bg-sky-950/45'
                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-300'
                }`}
              >
                <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  1. Nama Saja
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  Daftar nama peserta siap kirim ke grup WA atau dokumen.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setCopyMode('custom_format')}
                className={`p-3 rounded-xl border text-left transition-colors space-y-0.5 ${
                  copyMode === 'custom_format'
                    ? 'border-sky-600 dark:border-sky-400 bg-sky-50/90 dark:bg-sky-950/45'
                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-300'
                }`}
              >
                <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  2. Atur Variabel &amp; Format
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  Pilih kolom tertentu atau susun format teks sendiri.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setCopyMode('full_data')}
                className={`p-3 rounded-xl border text-left transition-colors space-y-0.5 ${
                  copyMode === 'full_data'
                    ? 'border-sky-600 dark:border-sky-400 bg-sky-50/90 dark:bg-sky-950/45'
                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-300'
                }`}
              >
                <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  3. Keseluruhan Data
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  Semua kolom lengkap, siap tempel ke Excel atau WA.
                </p>
              </button>
            </div>

            {/* Pengaturan per Mode */}
            {copyMode === 'name_only' && (
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 space-y-3">
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-slate-700 dark:text-slate-200">
                    <input
                      type="radio"
                      name="copy-name-source"
                      checked={nameCopySource === 'field_name'}
                      onChange={() => setNameCopySource('field_name')}
                      className="text-sky-600"
                    />
                    <span>Nama Asli Peserta</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-slate-700 dark:text-slate-200">
                    <input
                      type="radio"
                      name="copy-name-source"
                      checked={nameCopySource === 'zoom_name'}
                      onChange={() => setNameCopySource('zoom_name')}
                      className="text-sky-600"
                    />
                    <span>Nama Tampilan di Zoom</span>
                  </label>
                </div>

                <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={copyNumbered}
                    onChange={(e) => setCopyNumbered(e.target.checked)}
                    className="rounded text-sky-600"
                  />
                  <span>Sertakan nomor urut (1., 2., 3., ...)</span>
                </label>
              </div>
            )}

            {copyMode === 'custom_format' && (
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 space-y-4">
                <div className="inline-flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-slate-900/70">
                  <button
                    type="button"
                    onClick={() => setCustomCopyStyle('columns')}
                    className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                      customCopyStyle === 'columns'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Centang Kolom &amp; Pemisah
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomCopyStyle('template')}
                    className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                      customCopyStyle === 'template'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Susun Format Bebas
                  </button>
                </div>

                {customCopyStyle === 'columns' ? (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                        Pilih kolom yang ingin ikut disalin:
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {copyableColumnDefs.map((col) => {
                          const checked = customSelectedCols.includes(col.id);
                          return (
                            <button
                              key={col.id}
                              type="button"
                              onClick={() => handleToggleCustomCol(col.id)}
                              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                                checked
                                  ? 'bg-sky-600 text-white border-sky-600 dark:bg-sky-500 dark:border-sky-500'
                                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-sky-400'
                              }`}
                            >
                              {checked ? '✓ ' : '+ '}
                              {col.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        Pemisah:
                      </span>
                      {(
                        [
                          { val: ' - ', label: 'Strip (-)' },
                          { val: ' | ', label: 'Garis (|)' },
                          { val: ', ', label: 'Koma (,)' },
                          { val: '\t', label: 'Tab (Excel)' },
                        ] as const
                      ).map((sep) => (
                        <button
                          key={sep.label}
                          type="button"
                          onClick={() => setCustomSeparator(sep.val)}
                          className={`px-2.5 py-1 rounded-lg border font-semibold transition-colors ${
                            customSeparator === sep.val
                              ? 'border-sky-600 dark:border-sky-400 bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-200'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {sep.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs">
                      <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-slate-700 dark:text-slate-200">
                        <input
                          type="checkbox"
                          checked={copyNumbered}
                          onChange={(e) => setCopyNumbered(e.target.checked)}
                          className="rounded text-sky-600"
                        />
                        <span>Sertakan nomor urut</span>
                      </label>
                      <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-slate-700 dark:text-slate-200">
                        <input
                          type="checkbox"
                          checked={copyIncludeHeader}
                          onChange={(e) => setCopyIncludeHeader(e.target.checked)}
                          className="rounded text-sky-600"
                        />
                        <span>Sertakan baris judul kolom</span>
                      </label>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="text-slate-500 dark:text-slate-400">Sisipkan:</span>
                      {copyableColumnDefs.map((col) => (
                        <button
                          key={col.id}
                          type="button"
                          onClick={() => handleInsertCustomCopyToken(col.token)}
                          className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sky-700 dark:text-sky-300 font-semibold hover:border-sky-400"
                        >
                          + {col.label}
                        </button>
                      ))}
                      {customTemplate && (
                        <button
                          type="button"
                          onClick={() => setCustomTemplate('')}
                          className="px-2 py-1 text-[11px] font-semibold text-slate-500 hover:text-red-600"
                        >
                          Kosongkan
                        </button>
                      )}
                    </div>

                    <input
                      type="text"
                      value={customTemplate}
                      onChange={(e) => setCustomTemplate(e.target.value)}
                      placeholder="Contoh: {{nama}} ({{unit}} - {{provinsi}}) | {{wa_number}}"
                      className="glass-input w-full h-10 px-3.5 rounded-xl text-xs font-mono-tabular text-slate-900 dark:text-slate-100"
                    />

                    <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={copyNumbered}
                        onChange={(e) => setCopyNumbered(e.target.checked)}
                        className="rounded text-sky-600"
                      />
                      <span>Sertakan nomor urut (1., 2., 3., ...)</span>
                    </label>
                  </div>
                )}
              </div>
            )}

            {copyMode === 'full_data' && (
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 space-y-2.5">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Pilih bentuk hasil salinan keseluruhan data:
                </p>
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-slate-700 dark:text-slate-200">
                    <input
                      type="radio"
                      name="copy-full-format"
                      checked={fullCopyFormat === 'excel_tsv'}
                      onChange={() => setFullCopyFormat('excel_tsv')}
                      className="text-sky-600"
                    />
                    <span>Format Tabel (siap tempel ke Excel / Google Sheets)</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-slate-700 dark:text-slate-200">
                    <input
                      type="radio"
                      name="copy-full-format"
                      checked={fullCopyFormat === 'whatsapp_list'}
                      onChange={() => setFullCopyFormat('whatsapp_list')}
                      className="text-sky-600"
                    />
                    <span>Format Daftar Teks (siap kirim ke WhatsApp)</span>
                  </label>
                </div>
              </div>
            )}

            {/* Pratinjau Hasil Salinan */}
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Pratinjau Hasil yang Akan Disalin:
              </p>
              <pre className="p-3.5 rounded-xl bg-slate-100/90 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 text-[11px] font-mono-tabular text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words max-h-48 overflow-y-auto leading-relaxed">
                {copyPreviewLines || 'Tidak ada data untuk disalin.'}
              </pre>
            </div>

            {/* Tombol Eksekusi Salin */}
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setCopyModalOpen(false)}
                className="btn-liquid btn-liquid-subtle px-4 py-2 text-xs font-semibold"
              >
                Tutup
              </button>
              <button
                type="button"
                disabled={!generatedCopyText}
                onClick={() => void handleExecuteBulkCopy()}
                className="btn-liquid btn-liquid-primary inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold disabled:opacity-50"
              >
                {bulkCopiedFeedback ? (
                  <>
                    <Check className="w-4 h-4 shrink-0" />
                    <span>Berhasil Disalin ({filteredAndSortedRegistrations.length} data)</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 shrink-0" />
                    <span>Salin {filteredAndSortedRegistrations.length} Data Sekarang</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
