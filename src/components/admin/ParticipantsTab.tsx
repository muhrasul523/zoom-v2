import React from 'react';
import {
  CheckCircle2,
  Download,
  Edit3,
  FileSpreadsheet,
  Save,
  Search,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import type { ParticipantRecord, ZoomEventSchema } from '../../types/zoom';
import { zoomApi } from '../../services/zoomApi';
import { downloadExcelWorkbook, parseSpreadsheetFile } from '../../utils/excel';
import { sanitizeWhatsAppInput, validateWhatsAppNumber } from '../../utils/whatsapp';
import { formatDateTimeID, parseOptionEntry } from '../../utils/zoomLink';
import { WhatsAppInput } from '../WhatsAppInput';
import { DotsWaveLoader } from '../ui/LoadingEffects';

interface ParticipantsTabProps {
  adminCode: string;
  events: ZoomEventSchema[];
  initialParticipants: ParticipantRecord[];
  onChanged: () => Promise<void>;
  importTarget?: { eventId: string; nonce: number } | null;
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

interface ParsedImportRow {
  rowNumber: number;
  wa_number: string;
  full_name: string;
  default_unit: string;
  default_region: string;
  default_role: string;
  extra_fields: Record<string, string>;
  notes: string;
  valid: boolean;
  reason?: string;
}

function extractKeyFromHeader(headerText: string, event: ZoomEventSchema | null): string {
  const trimmed = headerText.trim();
  const parenMatch = trimmed.match(/\(([a-zA-Z0-9_]+)\)\s*$/);
  if (parenMatch) {
    return parenMatch[1].toLowerCase();
  }

  const lower = trimmed.toLowerCase();
  if (
    lower.includes('whatsapp') ||
    lower === 'wa' ||
    lower === 'no wa' ||
    lower === 'nomor wa' ||
    lower === 'no_wa' ||
    lower === 'wa_number' ||
    lower.includes('telepon') ||
    lower.includes('hp')
  ) {
    return 'wa_number';
  }
  if (lower === 'catatan' || lower === 'notes' || lower === 'keterangan') {
    return 'notes';
  }

  if (event) {
    const matchedField = event.fields.find(
      (f) => f.label.trim().toLowerCase() === lower || f.field_key.toLowerCase() === lower
    );
    if (matchedField) return matchedField.field_key;
  }

  if (lower === 'nama' || lower === 'nama lengkap' || lower === 'full_name') return 'nama';
  if (lower === 'unit' || lower.includes('tingkat') || lower === 'default_unit') return 'unit';
  if (
    lower.includes('wilayah') ||
    lower.includes('daerah') ||
    lower.includes('provinsi') ||
    lower === 'default_region'
  ) {
    return 'wilayah_daerah';
  }
  if (lower.includes('jabatan') || lower.includes('peran') || lower === 'default_role') {
    return 'jabatan';
  }
  if (lower.includes('instansi') || lower.includes('divisi')) return 'instansi';

  return lower.replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

export const ParticipantsTab: React.FC<ParticipantsTabProps> = ({
  adminCode,
  events,
  initialParticipants,
  onChanged,
  importTarget,
}) => {
  const [participants, setParticipants] = React.useState<ParticipantRecord[]>(initialParticipants);
  const [search, setSearch] = React.useState('');
  const [activePanel, setActivePanel] = React.useState<'none' | 'manual' | 'import'>(() =>
    importTarget ? 'import' : 'none'
  );

  // Form tambah / ubah satuan
  const [form, setForm] = React.useState(EMPTY_FORM);
  const [editingWa, setEditingWa] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [deletingWa, setDeletingWa] = React.useState<string | null>(null);
  const [waError, setWaError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Impor Excel (.xlsx) per agenda
  const [importEventId, setImportEventId] = React.useState<string>(
    () => importTarget?.eventId || events[0]?.event_id || ''
  );
  const [importFileName, setImportFileName] = React.useState<string>('');
  const [importRows, setImportRows] = React.useState<ParsedImportRow[]>([]);
  const [readingFile, setReadingFile] = React.useState(false);
  const [importing, setImporting] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    setParticipants(initialParticipants);
  }, [initialParticipants]);

  React.useEffect(() => {
    if (importTarget?.eventId) {
      setImportEventId(importTarget.eventId);
      setActivePanel('import');
      setImportRows([]);
      setImportFileName('');
      setFeedback(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }, [importTarget]);

  React.useEffect(() => {
    if (!importEventId && events.length > 0) {
      setImportEventId(events[0].event_id);
    }
  }, [events, importEventId]);

  const selectedImportEvent = React.useMemo(
    () => events.find((ev) => ev.event_id === importEventId) || null,
    [events, importEventId]
  );

  const reloadList = React.useCallback(async () => {
    try {
      const data = await zoomApi.getParticipants(adminCode);
      setParticipants(data);
    } catch {
      // biarkan daftar saat ini tetap terlihat
    }
  }, [adminCode]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setWaError(null);

    const check = validateWhatsAppNumber(form.wa_number);
    if (!check.valid) {
      setWaError(check.error || 'Periksa kembali nomor WhatsApp.');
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
      const savedWa = form.wa_number;
      setForm(EMPTY_FORM);
      setEditingWa(null);
      setActivePanel('none');
      setFeedback({
        type: 'success',
        text: `Data peserta ${savedWa} berhasil disimpan.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Belum dapat menyimpan data peserta.',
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
        text: err instanceof Error ? err.message : 'Belum dapat menghapus peserta.',
      });
    } finally {
      setDeletingWa(null);
    }
  };

  // Unduh format Excel asli (.xlsx) sesuai pertanyaan agenda yang dipilih
  const handleDownloadTemplate = () => {
    if (selectedImportEvent) {
      const headers = [
        'Nomor WhatsApp (wa_number)',
        ...selectedImportEvent.fields.map((f) => `${f.label} (${f.field_key})`),
        'Catatan (notes)',
      ];

      const sampleRow: string[] = ['6281234567890'];
      const sampleByKey: Record<string, string> = {};

      selectedImportEvent.fields.forEach((f) => {
        if (f.field_key === 'nama' || f.field_key === 'nama_lengkap') {
          sampleRow.push('M Hatta');
          sampleByKey[f.field_key] = 'M Hatta';
          return;
        }
        if (f.parent_field_key) {
          const depMap = selectedImportEvent.dependent_options?.[f.field_key] || {};
          const parentSample = sampleByKey[f.parent_field_key] || '';
          const matchedParentKey =
            Object.keys(depMap).find((k) => k.toLowerCase() === parentSample.toLowerCase()) ||
            Object.keys(depMap)[0] ||
            '';
          const depList = matchedParentKey ? depMap[matchedParentKey] || [] : [];
          const val = depList[0] ? parseOptionEntry(depList[0]).label : `Contoh ${f.label}`;
          sampleRow.push(val);
          sampleByKey[f.field_key] = val;
          return;
        }
        if (f.options && f.options.length > 0) {
          const firstLbl = parseOptionEntry(f.options[0]).label;
          sampleRow.push(firstLbl);
          sampleByKey[f.field_key] = firstLbl;
          return;
        }
        const fallback = f.placeholder
          ? f.placeholder.replace(/^Contoh:\s*/i, '')
          : `Contoh ${f.label}`;
        sampleRow.push(fallback);
        sampleByKey[f.field_key] = fallback;
      });

      sampleRow.push('Contoh baris - silakan ganti atau hapus');

      // Lembar kedua berisi panduan pengisian & daftar pilihan sah per pertanyaan
      const guideRows: Array<Array<string>> = [
        [
          'Nomor WhatsApp',
          'Wajib',
          'Tulis angka saja tanpa spasi atau tanda + (contoh: 6281234567890 atau 081234567890).',
        ],
      ];

      selectedImportEvent.fields.forEach((f) => {
        const wajibText = f.required ? 'Wajib' : 'Opsional';
        if (f.parent_field_key) {
          const depMap = selectedImportEvent.dependent_options?.[f.field_key] || {};
          const parentField = selectedImportEvent.fields.find(
            (pf) => pf.field_key === f.parent_field_key
          );
          const summaryParts = Object.entries(depMap).map(([parentKey, items]) => {
            const labels = items.map((item) => parseOptionEntry(item).label).join(', ');
            return `${parentKey}: ${labels}`;
          });
          guideRows.push([
            f.label,
            wajibText,
            summaryParts.length > 0
              ? `Mengikuti jawaban "${parentField?.label || f.parent_field_key}". Pilihan -> ${summaryParts.join(' | ')}`
              : `Isi sesuai pilihan "${parentField?.label || f.parent_field_key}".`,
          ]);
        } else if (f.options && f.options.length > 0) {
          const labels = f.options.map((item) => parseOptionEntry(item).label).join(', ');
          guideRows.push([f.label, wajibText, `Pilihan tersedia: ${labels}`]);
        } else {
          guideRows.push([
            f.label,
            wajibText,
            f.auto_uppercase ? 'Isian teks (otomatis huruf besar saat masuk Zoom).' : 'Isian teks bebas.',
          ]);
        }
      });

      guideRows.push([
        'Catatan',
        'Opsional',
        'Keterangan tambahan untuk panitia (boleh dikosongkan).',
      ]);

      const safeSlug = selectedImportEvent.event_id.toLowerCase();
      downloadExcelWorkbook(`format-impor-peserta-${safeSlug}.xlsx`, [
        {
          name: 'Data Peserta',
          headers,
          rows: [sampleRow],
          textColumnIndexes: [0],
        },
        {
          name: 'Panduan Pengisian',
          headers: ['Kolom', 'Status', 'Petunjuk & Daftar Pilihan'],
          rows: guideRows,
          columnWidths: [26, 12, 72],
        },
      ]);
      return;
    }

    // Format umum jika tidak memilih agenda tertentu
    const generalHeaders = [
      'Nomor WhatsApp (wa_number)',
      'Nama Lengkap (nama)',
      'Unit (unit)',
      'Wilayah / Daerah (wilayah_daerah)',
      'Jabatan (jabatan)',
      'Divisi / Instansi (instansi)',
      'Catatan (notes)',
    ];
    const generalSample = [
      '6281234567890',
      'M Hatta',
      'DPW',
      'DPW Aceh',
      'Ketua Wilayah',
      'Tim Administrasi Wilayah',
      'Contoh baris - silakan ganti atau hapus',
    ];
    downloadExcelWorkbook('format-impor-peserta-umum.xlsx', [
      {
        name: 'Data Peserta',
        headers: generalHeaders,
        rows: [generalSample],
        textColumnIndexes: [0],
      },
      {
        name: 'Panduan Pengisian',
        headers: ['Kolom', 'Status', 'Petunjuk Pengisian'],
        rows: [
          ['Nomor WhatsApp', 'Wajib', 'Masukkan angka saja (contoh: 6281234567890 atau 081234567890).'],
          ['Nama Lengkap', 'Wajib', 'Nama peserta yang akan tampil di ruang Zoom.'],
          ['Unit', 'Opsional', 'Contoh: DPP, DPW, atau DPD.'],
          ['Wilayah / Daerah', 'Opsional', 'Contoh: DPW Aceh, DPD Makassar, atau nama bidang.'],
          ['Jabatan', 'Opsional', 'Contoh: Ketua Wilayah, Sekretaris, atau Peserta.'],
          ['Divisi / Instansi', 'Opsional', 'Nama bidang, lembaga, atau instansi peserta.'],
          ['Catatan', 'Opsional', 'Keterangan tambahan untuk panitia (boleh dikosongkan).'],
        ],
        columnWidths: [24, 12, 66],
      },
    ]);
  };

  // Baca berkas Excel (.xlsx / .xls) atau CSV yang diunggah
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedback(null);
    setImportFileName(file.name);
    setReadingFile(true);

    try {
      const rawRows = await parseSpreadsheetFile(file);
      if (rawRows.length < 2) {
        setImportRows([]);
        setFeedback({
          type: 'error',
          text: 'Berkas kosong atau hanya berisi judul kolom. Pastikan sudah diisi minimal 1 baris data peserta pada lembar pertama.',
        });
        return;
      }

      const headerKeys = rawRows[0].map((col) => extractKeyFromHeader(col, selectedImportEvent));
      const waColIdx = headerKeys.indexOf('wa_number');
      if (waColIdx === -1) {
        setImportRows([]);
        setFeedback({
          type: 'error',
          text: 'Kolom "Nomor WhatsApp" tidak ditemukan. Gunakan tombol Unduh Format Excel agar susunan kolom sesuai.',
        });
        return;
      }

      const parsed: ParsedImportRow[] = [];

      for (let i = 1; i < rawRows.length; i++) {
        const cols = rawRows[i];
        const rowMap: Record<string, string> = {};
        headerKeys.forEach((key, colIdx) => {
          if (!key) return;
          rowMap[key] = String(cols[colIdx] || '').trim();
        });

        const cleanWa = sanitizeWhatsAppInput(rowMap.wa_number || '');
        const waCheck = validateWhatsAppNumber(cleanWa);

        // Tentukan nama lengkap (prioritas kolom nama/nama_lengkap, lalu kolom teks pertama)
        let fullName = rowMap.nama || rowMap.nama_lengkap || '';
        if (!fullName && selectedImportEvent) {
          const firstTextField = selectedImportEvent.fields.find((f) => f.field_type === 'text');
          if (firstTextField) fullName = rowMap[firstTextField.field_key] || '';
        }

        const extraFields: Record<string, string> = {};
        Object.entries(rowMap).forEach(([k, v]) => {
          if (k === 'wa_number' || k === 'notes' || !v) return;
          extraFields[k] = v;
        });

        let valid = true;
        let reason: string | undefined;
        if (!waCheck.valid) {
          valid = false;
          reason = waCheck.error || 'Nomor WhatsApp belum sesuai.';
        } else if (!fullName) {
          valid = false;
          reason = 'Nama peserta masih kosong.';
        }

        parsed.push({
          rowNumber: i + 1,
          wa_number: cleanWa,
          full_name: fullName,
          default_unit: rowMap.unit || '',
          default_region: rowMap.wilayah_daerah || rowMap.wilayah || rowMap.daerah || '',
          default_role: rowMap.jabatan || rowMap.peran || '',
          extra_fields: extraFields,
          notes: rowMap.notes || '',
          valid,
          reason,
        });
      }

      setImportRows(parsed);
    } catch {
      setImportRows([]);
      setFeedback({
        type: 'error',
        text: 'Berkas belum dapat dibaca. Pastikan berkas berformat Excel (.xlsx) dan tidak dikunci kata sandi.',
      });
    } finally {
      setReadingFile(false);
    }
  };

  const validImportRows = React.useMemo(() => importRows.filter((r) => r.valid), [importRows]);
  const invalidImportRows = React.useMemo(() => importRows.filter((r) => !r.valid), [importRows]);

  const handleConfirmImport = async () => {
    if (validImportRows.length === 0) return;
    setImporting(true);
    setFeedback(null);
    try {
      const result = await zoomApi.bulkSaveParticipants(
        adminCode,
        validImportRows.map((r) => ({
          wa_number: r.wa_number,
          full_name: r.full_name,
          default_unit: r.default_unit,
          default_region: r.default_region,
          default_role: r.default_role,
          extra_fields: r.extra_fields,
          notes: r.notes,
        }))
      );
      await reloadList();
      await onChanged();
      setImportRows([]);
      setImportFileName('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      setActivePanel('none');
      setFeedback({
        type: 'success',
        text: `Impor selesai: ${result.inserted} peserta baru ditambahkan dan ${result.updated} peserta diperbarui.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Belum dapat menyimpan data impor.',
      });
    } finally {
      setImporting(false);
    }
  };

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return participants;
    return participants.filter((p) => {
      const extras = Object.values(p.extra_fields || {}).join(' ').toLowerCase();
      return (
        p.wa_number.toLowerCase().includes(q) ||
        p.full_name.toLowerCase().includes(q) ||
        p.default_unit.toLowerCase().includes(q) ||
        p.default_region.toLowerCase().includes(q) ||
        p.default_role.toLowerCase().includes(q) ||
        extras.includes(q)
      );
    });
  }, [participants, search]);

  return (
    <div className="space-y-6">
      {/* Kepala Bagian + Tombol Aksi Utama */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">Daftar Peserta</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Peserta yang sudah tersimpan di sini akan langsung terisi otomatis datanya saat memasukkan nomor WhatsApp.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setFeedback(null);
              setActivePanel((prev) => (prev === 'import' ? 'none' : 'import'));
            }}
            className={`btn-liquid inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap ${
              activePanel === 'import' ? 'btn-liquid-primary' : 'btn-liquid-subtle'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4 shrink-0" />
            <span>Impor Excel</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setFeedback(null);
              setEditingWa(null);
              setForm(EMPTY_FORM);
              setWaError(null);
              setActivePanel((prev) => (prev === 'manual' ? 'none' : 'manual'));
            }}
            className="btn-liquid btn-liquid-primary inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4 shrink-0" />
            <span>Tambah Peserta</span>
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

      {/* PANEL IMPOR EXCEL (.XLSX) PER AGENDA */}
      {activePanel === 'import' && (
        <div className="p-5 rounded-2xl bg-slate-50/90 dark:bg-slate-900/55 border border-slate-200/80 dark:border-slate-800 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 inline-flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                <span>Impor Daftar Peserta dari Microsoft Excel (.xlsx)</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Setiap agenda memiliki pertanyaan yang berbeda. Pilih agenda terlebih dahulu, unduh format Excel aslinya, isi di Excel, lalu unggah kembali berkasnya.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActivePanel('none')}
              aria-label="Tutup panel impor"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Panduan Singkat Pengisian */}
          <div className="p-3.5 rounded-xl bg-sky-50/75 dark:bg-sky-950/35 border border-sky-200/70 dark:border-sky-900/60 text-xs text-slate-700 dark:text-slate-200 space-y-1.5">
            <p className="font-bold text-sky-900 dark:text-sky-200">Panduan Singkat Impor Excel:</p>
            <ol className="list-decimal list-inside space-y-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
              <li>
                Pilih agenda di bawah lalu klik <strong>Unduh Format Excel (.xlsx)</strong>. Berkas otomatis berisi lembar <strong>Data Peserta</strong> (sesuai pertanyaan agenda) dan lembar <strong>Panduan Pengisian</strong> (berisi daftar pilihan yang tersedia).
              </li>
              <li>
                Isi data peserta mulai baris ke-2 tanpa mengubah judul kolom pada baris ke-1. Nomor WhatsApp cukup angka saja (contoh: <span className="font-mono-tabular">081234567890</span> atau <span className="font-mono-tabular">6281234567890</span>).
              </li>
              <li>
                Simpan berkas di Microsoft Excel, unggah di Langkah 2, periksa pratinjau, lalu klik <strong>Simpan Peserta</strong>. Jika nomor WA sudah ada, datanya otomatis diperbarui.
              </li>
            </ol>
          </div>

          {/* Langkah 1: Pilih Agenda & Unduh Format Excel (.xlsx) */}
          <div className="p-4 rounded-xl bg-white/85 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 space-y-3">
            <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
              Langkah 1 — Pilih Agenda &amp; Unduh Format Excel (.xlsx)
            </p>
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <select
                value={importEventId}
                onChange={(e) => {
                  setImportEventId(e.target.value);
                  setImportRows([]);
                  setImportFileName('');
                  if (fileInputRef.current) fileInputRef.current.value = '';
                }}
                className="glass-input h-10 px-3 rounded-xl text-xs font-semibold text-slate-900 dark:text-slate-100 flex-1"
              >
                {events.map((ev) => (
                  <option
                    key={ev.event_id}
                    value={ev.event_id}
                    className="bg-white dark:bg-slate-900"
                  >
                    Agenda: {ev.title} ({ev.fields.length} pertanyaan)
                  </option>
                ))}
                <option value="" className="bg-white dark:bg-slate-900">
                  Format Umum (Nama, Unit, Wilayah, Jabatan)
                </option>
              </select>

              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="btn-liquid btn-liquid-dark inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>Unduh Format Excel (.xlsx)</span>
              </button>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Kolom pada berkas Excel ini:{' '}
              <strong className="text-slate-700 dark:text-slate-300">
                Nomor WhatsApp,{' '}
                {selectedImportEvent
                  ? selectedImportEvent.fields.map((f) => f.label).join(', ')
                  : 'Nama Lengkap, Unit, Wilayah / Daerah, Jabatan, Divisi / Instansi'}
                , Catatan
              </strong>{' '}
              (dilengkapi lembar <em>Panduan Pengisian</em> di dalam berkas Excel).
            </p>
          </div>

          {/* Langkah 2: Unggah Berkas Excel (.xlsx) */}
          <div className="p-4 rounded-xl bg-white/85 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 space-y-3">
            <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
              Langkah 2 — Unggah Berkas Excel yang Sudah Diisi
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Isi data peserta langsung di Microsoft Excel (.xlsx), simpan seperti biasa, lalu pilih berkasnya di bawah ini. Awalan nomor 08 otomatis disesuaikan menjadi 628.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <label className="btn-liquid btn-liquid-subtle inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border-sky-600/40 dark:border-sky-400/40 bg-sky-50/80 dark:bg-sky-950/40 text-sky-800 dark:text-sky-200 text-xs font-semibold cursor-pointer whitespace-nowrap">
                {readingFile ? (
                  <DotsWaveLoader />
                ) : (
                  <Upload className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{readingFile ? 'Membaca berkas...' : 'Pilih Berkas Excel (.xlsx)'}</span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
                  onChange={(e) => void handleFileUpload(e)}
                  className="sr-only"
                />
              </label>

              {importFileName && (
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300 truncate">
                  Berkas dipilih: <strong>{importFileName}</strong>
                </span>
              )}
            </div>
          </div>

          {/* Langkah 3: Pratinjau & Simpan */}
          {importRows.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3 text-xs font-semibold tabular-nums">
                  <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    {validImportRows.length} peserta siap disimpan
                  </span>
                  {invalidImportRows.length > 0 && (
                    <span className="text-amber-700 dark:text-amber-400">
                      {invalidImportRows.length} baris dilewati (data belum lengkap)
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  disabled={importing || validImportRows.length === 0}
                  onClick={() => void handleConfirmImport()}
                  className="btn-liquid btn-liquid-emerald inline-flex items-center gap-2 px-5 py-2.5 rounded-xl disabled:opacity-50 text-xs font-semibold whitespace-nowrap"
                >
                  {importing ? (
                    <DotsWaveLoader />
                  ) : (
                    <Save className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    {importing
                      ? 'Menyimpan...'
                      : `Simpan ${validImportRows.length} Peserta`}
                  </span>
                </button>
              </div>

              <div className="overflow-x-auto border border-slate-200/80 dark:border-slate-800 rounded-xl bg-white/90 dark:bg-slate-900/70">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200/80 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 font-semibold">
                      <th className="py-2.5 px-3 whitespace-nowrap">Baris</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Nomor WA</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Nama</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Rincian Isian</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
                    {importRows.slice(0, 10).map((row) => (
                      <tr key={row.rowNumber}>
                        <td className="py-2 px-3 font-mono-tabular text-slate-500">
                          #{row.rowNumber}
                        </td>
                        <td className="py-2 px-3 font-mono-tabular font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {row.wa_number || '—'}
                        </td>
                        <td className="py-2 px-3 font-medium text-slate-800 dark:text-slate-100 whitespace-nowrap">
                          {row.full_name || '—'}
                        </td>
                        <td className="py-2 px-3 text-slate-600 dark:text-slate-300">
                          {Object.entries(row.extra_fields)
                            .filter(([k]) => k !== 'nama' && k !== 'nama_lengkap')
                            .map(([, v]) => v)
                            .join(' · ') || '—'}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          {row.valid ? (
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                              Siap disimpan
                            </span>
                          ) : (
                            <span className="font-medium text-red-600 dark:text-red-400">
                              {row.reason}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {importRows.length > 10 && (
                  <p className="px-3 py-2 text-[11px] text-slate-500 dark:text-slate-400 border-t border-slate-200/70 dark:border-slate-800">
                    Menampilkan 10 baris pertama dari total {importRows.length} baris.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* FORM TAMBAH / UBAH PESERTA SATUAN */}
      {activePanel === 'manual' && (
        <form
          onSubmit={handleSave}
          className="p-5 rounded-2xl bg-slate-50/85 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 inline-flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
              <span>
                {editingWa ? `Ubah Data Peserta (${editingWa})` : 'Tambah Peserta Satuan'}
              </span>
            </h3>
            <button
              type="button"
              onClick={() => {
                setForm(EMPTY_FORM);
                setEditingWa(null);
                setWaError(null);
                setActivePanel('none');
              }}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              Tutup
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <WhatsAppInput
                id="admin-participant-wa"
                label="Nomor WhatsApp"
                value={form.wa_number}
                onChange={(val) => {
                  setForm((prev) => ({ ...prev, wa_number: val }));
                  if (waError) setWaError(null);
                }}
                externalError={waError}
                helperText="Cukup masukkan angka (contoh: 081234567890). Awalan 08 otomatis diubah menjadi 628."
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
                Unit (Misal: DPP / DPW / DPD)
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
                Wilayah / Daerah / Bidang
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
                Jabatan / Peran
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
                placeholder="Catatan panitia..."
                className="glass-input w-full h-10 px-3.5 rounded-xl text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={saving}
              className="btn-liquid btn-liquid-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-xl disabled:opacity-60 text-xs font-semibold whitespace-nowrap"
            >
              {saving ? (
                <DotsWaveLoader />
              ) : (
                <Save className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{saving ? 'Menyimpan...' : 'Simpan Peserta'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Pencarian & Tabel Daftar Peserta */}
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
                <th className="py-3 px-4 whitespace-nowrap">Jabatan / Rincian</th>
                <th className="py-3 px-4 whitespace-nowrap">Diperbarui</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Tindakan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/80 text-xs">
              {filtered.length === 0 ? (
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
                            setActivePanel('manual');
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/60"
                          aria-label={`Ubah ${p.full_name}`}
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
                            <DotsWaveLoader />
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
