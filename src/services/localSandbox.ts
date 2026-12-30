import type {
  AdminBootstrapResult,
  AppPublicSettings,
  BulkImportParticipantsResult,
  DependentOptionsMap,
  JoinHistoryRecord,
  LookupParticipantResult,
  ParticipantRecord,
  PublicBootstrapResult,
  RegistrationRecord,
  SubmitRegistrationResult,
  ZoomEventSchema,
} from '../types/zoom';
import { sanitizeWhatsAppInput, validateWhatsAppNumber } from '../utils/whatsapp';
import {
  buildTelkomselZoomUrl,
  getDependentOptionsForParent,
  isFieldActiveForAnswers,
  parseOptionEntry,
  renderDisplayName,
} from '../utils/zoomLink';

const STORAGE_KEY = 'ruangzoom_sandbox_db_v3';

interface SandboxDatabase {
  events: ZoomEventSchema[];
  participants: ParticipantRecord[];
  registrations: RegistrationRecord[];
  history: JoinHistoryRecord[];
  settings: {
    admin_access_code: string;
    app_title: string;
    organization_name: string;
    timezone: string;
  };
}

function createInitialDatabase(): SandboxDatabase {
  const now = new Date().toISOString();
  return {
    settings: {
      admin_access_code: '.',
      app_title: 'RuangZoom',
      organization_name: 'Sekretariat Nasional',
      timezone: 'Asia/Makassar',
    },
    events: [
      {
        event_id: 'EVT-RAKERNAS-2026',
        title: 'Rapat Koordinasi Nasional & Konsolidasi Wilayah',
        description:
          'Rapat koordinasi resmi pengurus DPP, DPW, dan DPD seluruh Indonesia. Masukkan nomor WhatsApp Anda terlebih dahulu agar data terisi otomatis.',
        schedule_text: 'Kamis, 15 Januari 2026 · 09:00 – 12:00 WITA',
        zoom_base_url: 'https://telkomsel.zoom.us/j/93256699072',
        zoom_pwd: 'HQxlO6ku9T4vWgLpo8vMQrJH08UYLo.1',
        rename_template: '{{wilayah_daerah}} - {{nama}}',
        is_active: true,
        created_at: now,
        updated_at: now,
        fields: [
          {
            field_id: 'FLD-001',
            event_id: 'EVT-RAKERNAS-2026',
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
          {
            field_id: 'FLD-002',
            event_id: 'EVT-RAKERNAS-2026',
            field_key: 'unit',
            label: 'Tingkat Kepengurusan / Unit',
            field_type: 'radio',
            required: true,
            sort_order: 2,
            placeholder: 'Pilih DPP, DPW, atau DPD',
            options: ['DPP', 'DPW', 'DPD'],
            parent_field_key: '',
            auto_uppercase: false,
          },
          {
            field_id: 'FLD-003',
            event_id: 'EVT-RAKERNAS-2026',
            field_key: 'wilayah_daerah',
            label: 'Asal Bidang / Provinsi / Kabupaten-Kota',
            field_type: 'autosearch',
            required: true,
            sort_order: 3,
            placeholder: 'Ketik untuk mencari wilayah atau bidang...',
            options: [],
            parent_field_key: 'unit',
            auto_uppercase: false,
          },
          {
            field_id: 'FLD-004',
            event_id: 'EVT-RAKERNAS-2026',
            field_key: 'jabatan',
            label: 'Jabatan',
            field_type: 'text',
            required: false,
            sort_order: 4,
            placeholder: 'Contoh: Ketua, Sekretaris, Koordinator',
            options: [],
            parent_field_key: '',
            auto_uppercase: false,
          },
        ],
        dependent_options: {
          wilayah_daerah: {
            DPP: [
              'DPP - Sekretariat Jenderal',
              'DPP - Bidang Organisasi & Kaderisasi',
              'DPP - Bidang Infokom & Digital',
              'DPP - Bidang Kebijakan Publik',
              'DPP - Bendahara Umum',
            ],
            DPW: [
              'DPW Aceh',
              'DPW Sumatera Utara',
              'DPW Sumatera Barat',
              'DPW Riau',
              'DPW Kepulauan Riau',
              'DPW Jambi',
              'DPW Sumatera Selatan',
              'DPW Kepulauan Bangka Belitung',
              'DPW Bengkulu',
              'DPW Lampung',
              'DPW DKI Jakarta',
              'DPW Jawa Barat',
              'DPW Banten',
              'DPW Jawa Tengah',
              'DPW DI Yogyakarta',
              'DPW Jawa Timur',
              'DPW Bali',
              'DPW Nusa Tenggara Barat',
              'DPW Nusa Tenggara Timur',
              'DPW Kalimantan Barat',
              'DPW Kalimantan Tengah',
              'DPW Kalimantan Selatan',
              'DPW Kalimantan Timur',
              'DPW Kalimantan Utara',
              'DPW Sulawesi Utara',
              'DPW Gorontalo',
              'DPW Sulawesi Tengah',
              'DPW Sulawesi Barat',
              'DPW Sulawesi Selatan',
              'DPW Sulawesi Tenggara',
              'DPW Maluku',
              'DPW Maluku Utara',
              'DPW Papua',
              'DPW Papua Barat',
              'DPW Papua Barat Daya',
              'DPW Papua Selatan',
              'DPW Papua Tengah',
              'DPW Papua Pegunungan',
            ],
            DPD: [
              'DPD Kota Jakarta Pusat',
              'DPD Kota Jakarta Selatan',
              'DPD Kota Bandung',
              'DPD Kab. Bogor',
              'DPD Kota Bekasi',
              'DPD Kota Semarang',
              'DPD Kota Surakarta',
              'DPD Kota Surabaya',
              'DPD Kab. Sidoarjo',
              'DPD Kota Malang',
              'DPD Kota Medan',
              'DPD Kota Makassar',
              'DPD Kota Denpasar',
              'DPD Kota Balikpapan',
            ],
          },
        },
      },
      {
        event_id: 'EVT-WEBINAR-DIGITAL',
        title: 'Klinik Transformasi Digital & Manajemen Data Anggota',
        description:
          'Sesi praktik pendaftaran cepat dan pelaporan terpadu untuk pengurus dan koordinator divisi.',
        schedule_text: 'Selasa, 20 Januari 2026 · 14:00 – 16:00 WIB',
        zoom_base_url: 'https://telkomsel.zoom.us/j/91288345001',
        zoom_pwd: 'Dig2026Meet',
        rename_template: '{{instansi}} - {{nama}} ({{jabatan}})',
        is_active: true,
        created_at: now,
        updated_at: now,
        fields: [
          {
            field_id: 'FLD-101',
            event_id: 'EVT-WEBINAR-DIGITAL',
            field_key: 'nama',
            label: 'Nama Lengkap',
            field_type: 'text',
            required: true,
            sort_order: 1,
            placeholder: 'Masukkan nama lengkap Anda',
            options: [],
            parent_field_key: '',
            auto_uppercase: false,
          },
          {
            field_id: 'FLD-102',
            event_id: 'EVT-WEBINAR-DIGITAL',
            field_key: 'instansi',
            label: 'Divisi / Instansi',
            field_type: 'autosearch',
            required: true,
            sort_order: 2,
            placeholder: 'Ketik atau pilih divisi...',
            options: [
              'Sekretariat Jenderal',
              'Divisi Teknologi Informasi',
              'Divisi Humas & Media',
              'Divisi Kaderisasi',
              'Divisi Hukum & Advokasi',
              'Tim Administrasi Wilayah',
            ],
            parent_field_key: '',
            auto_uppercase: false,
          },
          {
            field_id: 'FLD-103',
            event_id: 'EVT-WEBINAR-DIGITAL',
            field_key: 'jabatan',
            label: 'Peran / Jabatan',
            field_type: 'select',
            required: true,
            sort_order: 3,
            placeholder: 'Pilih peran Anda',
            options: ['Koordinator', 'Operator Zoom', 'Admin Data', 'Peserta Umum'],
            parent_field_key: '',
            auto_uppercase: false,
          },
        ],
        dependent_options: {},
      },
    ],
    participants: [
      {
        wa_number: '6281234567890',
        full_name: 'M Hatta',
        default_unit: 'DPW',
        default_region: 'DPW Aceh',
        default_role: 'Ketua Wilayah',
        extra_fields: { instansi: 'Tim Administrasi Wilayah' },
        notes: 'Perwakilan DPW Aceh',
        created_at: now,
        updated_at: now,
      },
      {
        wa_number: '6285611223344',
        full_name: 'Siti Rahmawati',
        default_unit: 'DPP',
        default_region: 'DPP - Bidang Infokom & Digital',
        default_role: 'Koordinator',
        extra_fields: { instansi: 'Divisi Teknologi Informasi' },
        notes: 'PIC Digitalisasi Pusat',
        created_at: now,
        updated_at: now,
      },
      {
        wa_number: '6281399887766',
        full_name: 'Budi Santoso',
        default_unit: 'DPD',
        default_region: 'DPD Kota Surabaya',
        default_role: 'Ketua DPD',
        extra_fields: { instansi: 'Sekretariat Jenderal' },
        notes: 'Perwakilan Jawa Timur',
        created_at: now,
        updated_at: now,
      },
    ],
    registrations: [],
    history: [],
  };
}

function loadDb(): SandboxDatabase {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = createInitialDatabase();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw) as SandboxDatabase;
    if (!parsed || !Array.isArray(parsed.events)) {
      const seed = createInitialDatabase();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    return parsed;
  } catch {
    return createInitialDatabase();
  }
}

function saveDb(db: SandboxDatabase): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
}

function genId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
}

export const localSandbox = {
  getPublicBootstrap(requestedEventId = ''): PublicBootstrapResult {
    const db = loadDb();
    const activeEvents = db.events
      .filter((e) => e.is_active)
      .map((e) => ({
        ...e,
        fields: [...e.fields].sort((a, b) => a.sort_order - b.sort_order),
      }));

    let selectedId = requestedEventId;
    if (!selectedId || !activeEvents.some((e) => e.event_id === selectedId)) {
      selectedId = activeEvents[0]?.event_id || '';
    }

    return {
      ok: true,
      events: activeEvents,
      selected_event_id: selectedId,
      organization_name: db.settings.organization_name,
      app_title: db.settings.app_title,
    };
  },

  verifyAdmin(accessCode: string): { ok: boolean; verified: boolean; organization_name: string } {
    const db = loadDb();
    if (accessCode.trim() !== db.settings.admin_access_code) {
      throw new Error('Kode masuk admin tidak sesuai. Silakan periksa kembali.');
    }
    return {
      ok: true,
      verified: true,
      organization_name: db.settings.organization_name,
    };
  },

  getAdminBootstrap(): AdminBootstrapResult {
    const db = loadDb();
    return {
      ok: true,
      events: db.events.map((e) => ({
        ...e,
        fields: [...e.fields].sort((a, b) => a.sort_order - b.sort_order),
      })),
      participants: [...db.participants].sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
      registrations: [...db.registrations].sort((a, b) => b.last_join_at.localeCompare(a.last_join_at)),
      history: [...db.history].sort((a, b) => b.joined_at.localeCompare(a.joined_at)),
      settings: {
        app_title: db.settings.app_title,
        organization_name: db.settings.organization_name,
        timezone: db.settings.timezone,
      },
    };
  },

  lookupParticipant(waNumber: string, eventId: string): LookupParticipantResult {
    const check = validateWhatsAppNumber(waNumber);
    if (!check.valid) throw new Error(check.error || 'Nomor WhatsApp belum sesuai.');

    const db = loadDb();
    const eventReg =
      db.registrations.find((r) => r.wa_number === waNumber && r.event_id === eventId) || null;
    const latestAnyReg =
      db.registrations
        .filter((r) => r.wa_number === waNumber)
        .sort((a, b) => b.last_join_at.localeCompare(a.last_join_at))[0] || null;
    const masterPart = db.participants.find((p) => p.wa_number === waNumber) || null;

    if (!eventReg && !latestAnyReg && !masterPart) {
      return {
        ok: true,
        found: false,
        wa_number: waNumber,
        source: null,
        already_registered_in_event: false,
        join_count: 0,
        last_display_name: '',
        answers: {},
      };
    }

    const mergedAnswers: Record<string, string> = {};
    if (masterPart) {
      Object.entries(masterPart.extra_fields || {}).forEach(([k, v]) => {
        if (v && v.trim()) mergedAnswers[k] = v;
      });
      if (masterPart.full_name) {
        mergedAnswers.nama = masterPart.full_name;
        mergedAnswers.nama_lengkap = masterPart.full_name;
      }
      if (masterPart.default_unit) mergedAnswers.unit = masterPart.default_unit;
      if (masterPart.default_region) {
        mergedAnswers.wilayah_daerah = masterPart.default_region;
        mergedAnswers.wilayah = masterPart.default_region;
        mergedAnswers.daerah = masterPart.default_region;
      }
      if (masterPart.default_role) mergedAnswers.jabatan = masterPart.default_role;
    }

    let source: LookupParticipantResult['source'] = 'participant_master';
    if (latestAnyReg) {
      Object.entries(latestAnyReg.answers || {}).forEach(([k, v]) => {
        if (v && v.trim()) mergedAnswers[k] = v;
      });
      source = 'recent_registration';
    }
    if (eventReg) {
      Object.entries(eventReg.answers || {}).forEach(([k, v]) => {
        if (v && v.trim()) mergedAnswers[k] = v;
      });
      source = 'event_registration';
    }

    return {
      ok: true,
      found: true,
      wa_number: waNumber,
      source,
      already_registered_in_event: Boolean(eventReg),
      join_count: eventReg ? eventReg.join_count : 0,
      last_display_name: eventReg ? eventReg.display_name : '',
      answers: mergedAnswers,
    };
  },

  submitRegistration(payload: {
    event_id: string;
    wa_number: string;
    answers: Record<string, string>;
  }): SubmitRegistrationResult {
    const check = validateWhatsAppNumber(payload.wa_number);
    if (!check.valid) throw new Error(check.error || 'Nomor WhatsApp belum sesuai.');

    const db = loadDb();
    const event = db.events.find((e) => e.event_id === payload.event_id);
    if (!event) throw new Error('Agenda pertemuan tidak ditemukan.');
    if (!event.is_active) throw new Error('Pendaftaran untuk agenda ini sedang ditutup.');

    const cleanAnswers: Record<string, string> = {};
    const zoomValueAnswers: Record<string, string> = {};

    for (const field of event.fields) {
      const isActive = isFieldActiveForAnswers(
        field,
        event.fields,
        event.dependent_options,
        payload.answers
      );
      if (!isActive) {
        cleanAnswers[field.field_key] = '';
        zoomValueAnswers[field.field_key] = '';
        continue;
      }

      let strVal = (payload.answers[field.field_key] || '').trim();
      if (field.auto_uppercase && field.field_type === 'text' && strVal) {
        strVal = strVal.toUpperCase();
      }
      if (field.required && !strVal) {
        throw new Error(`Isian "${field.label}" wajib dilengkapi.`);
      }

      let zoomVal = strVal;
      if (strVal && field.parent_field_key) {
        const parentVal = (payload.answers[field.parent_field_key] || '').trim();
        const allowedRaw = getDependentOptionsForParent(
          event.dependent_options,
          field.field_key,
          parentVal
        );
        if (allowedRaw.length > 0) {
          const parsedList = allowedRaw.map(parseOptionEntry);
          const matched = parsedList.find(
            (p) =>
              p.label.toLowerCase() === strVal.toLowerCase() ||
              p.zoomValue.toLowerCase() === strVal.toLowerCase() ||
              p.raw.toLowerCase() === strVal.toLowerCase()
          );
          if (!matched) {
            throw new Error(
              `Pilihan "${strVal}" pada "${field.label}" tidak cocok dengan "${parentVal}".`
            );
          }
          strVal = matched.label;
          zoomVal = matched.zoomValue;
        }
      } else if (strVal && field.options.length > 0) {
        const parsedList = field.options.map(parseOptionEntry);
        const matched = parsedList.find(
          (p) =>
            p.label.toLowerCase() === strVal.toLowerCase() ||
            p.zoomValue.toLowerCase() === strVal.toLowerCase() ||
            p.raw.toLowerCase() === strVal.toLowerCase()
        );
        if (matched) {
          strVal = matched.label;
          zoomVal = matched.zoomValue;
        }
      }

      cleanAnswers[field.field_key] = strVal;
      zoomValueAnswers[field.field_key] = zoomVal;
    }

    const displayName = renderDisplayName(
      event.rename_template,
      zoomValueAnswers,
      payload.wa_number
    );
    const zoomUrl = buildTelkomselZoomUrl(event.zoom_base_url, event.zoom_pwd, displayName);
    const now = new Date().toISOString();

    const existingIdx = db.registrations.findIndex(
      (r) => r.event_id === event.event_id && r.wa_number === payload.wa_number
    );
    const joinType: 'JOIN_FIRST' | 'REJOIN_UPDATE' =
      existingIdx >= 0 ? 'REJOIN_UPDATE' : 'JOIN_FIRST';
    const joinCount = existingIdx >= 0 ? db.registrations[existingIdx].join_count + 1 : 1;
    const registrationId =
      existingIdx >= 0 ? db.registrations[existingIdx].registration_id : genId('REG');

    if (existingIdx >= 0) {
      db.registrations[existingIdx] = {
        ...db.registrations[existingIdx],
        display_name: displayName,
        answers: cleanAnswers,
        zoom_url: zoomUrl,
        join_count: joinCount,
        last_join_at: now,
        last_join_type: joinType,
      };
    } else {
      db.registrations.unshift({
        registration_id: registrationId,
        event_id: event.event_id,
        wa_number: payload.wa_number,
        display_name: displayName,
        answers: cleanAnswers,
        zoom_url: zoomUrl,
        join_count: 1,
        first_join_at: now,
        last_join_at: now,
        last_join_type: joinType,
      });
    }

    const historyId = genId('HIS');
    db.history.unshift({
      history_id: historyId,
      event_id: event.event_id,
      wa_number: payload.wa_number,
      join_type: joinType,
      display_name: displayName,
      answers: cleanAnswers,
      zoom_url: zoomUrl,
      joined_at: now,
    });

    saveDb(db);

    return {
      ok: true,
      registration_id: registrationId,
      history_id: historyId,
      event_id: event.event_id,
      event_title: event.title,
      wa_number: payload.wa_number,
      display_name: displayName,
      zoom_url: zoomUrl,
      join_type: joinType,
      join_count: joinCount,
      joined_at: now,
      answers: cleanAnswers,
    };
  },

  saveEvent(eventInput: ZoomEventSchema): ZoomEventSchema {
    const db = loadDb();
    const cleanId =
      (eventInput.event_id || '')
        .trim()
        .replace(/[^A-Za-z0-9_-]/g, '')
        .toUpperCase() || `EVT-${Date.now().toString().slice(-6)}`;

    if (!eventInput.title.trim()) throw new Error('Judul agenda wajib diisi.');
    if (!eventInput.zoom_base_url.trim()) throw new Error('Tautan ruang Zoom wajib diisi.');
    if (!eventInput.rename_template.trim()) throw new Error('Format nama Zoom wajib diisi.');
    if (!eventInput.fields.length) throw new Error('Minimal harus ada 1 pertanyaan.');

    const now = new Date().toISOString();
    const cleanDeps: DependentOptionsMap = {};
    Object.entries(eventInput.dependent_options || {}).forEach(([fKey, byParent]) => {
      cleanDeps[fKey] = {};
      Object.entries(byParent || {}).forEach(([pVal, list]) => {
        const deduped = Array.from(new Set((list || []).map((s) => s.trim()).filter(Boolean)));
        if (deduped.length > 0) {
          cleanDeps[fKey][pVal] = deduped;
        }
      });
    });

    const normalized: ZoomEventSchema = {
      ...eventInput,
      event_id: cleanId,
      title: eventInput.title.trim(),
      description: eventInput.description.trim(),
      schedule_text: eventInput.schedule_text.trim(),
      zoom_base_url: eventInput.zoom_base_url.trim(),
      zoom_pwd: eventInput.zoom_pwd.trim(),
      rename_template: eventInput.rename_template.trim(),
      created_at: eventInput.created_at || now,
      updated_at: now,
      fields: eventInput.fields.map((f, idx) => ({
        ...f,
        field_id: f.field_id || genId('FLD'),
        event_id: cleanId,
        field_key: f.field_key.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_'),
        sort_order: idx + 1,
        auto_uppercase: Boolean(f.auto_uppercase),
      })),
      dependent_options: cleanDeps,
    };

    const idx = db.events.findIndex((e) => e.event_id === cleanId);
    if (idx >= 0) {
      db.events[idx] = normalized;
    } else {
      db.events.unshift(normalized);
    }

    saveDb(db);
    return normalized;
  },

  toggleEventStatus(eventId: string, isActive: boolean): void {
    const db = loadDb();
    const idx = db.events.findIndex((e) => e.event_id === eventId);
    if (idx === -1) throw new Error('Agenda tidak ditemukan.');
    db.events[idx] = {
      ...db.events[idx],
      is_active: isActive,
      updated_at: new Date().toISOString(),
    };
    saveDb(db);
  },

  deleteEvent(eventId: string): void {
    const db = loadDb();
    db.events = db.events.filter((e) => e.event_id !== eventId);
    saveDb(db);
  },

  getParticipants(): ParticipantRecord[] {
    return loadDb().participants;
  },

  saveParticipant(
    participant: Omit<ParticipantRecord, 'created_at' | 'updated_at'>
  ): ParticipantRecord {
    const check = validateWhatsAppNumber(participant.wa_number);
    if (!check.valid) throw new Error(check.error || 'Nomor WhatsApp belum sesuai.');
    if (!participant.full_name.trim()) throw new Error('Nama lengkap peserta wajib diisi.');

    const db = loadDb();
    const now = new Date().toISOString();
    const idx = db.participants.findIndex((p) => p.wa_number === participant.wa_number);
    const record: ParticipantRecord = {
      wa_number: participant.wa_number,
      full_name: participant.full_name.trim(),
      default_unit: participant.default_unit.trim(),
      default_region: participant.default_region.trim(),
      default_role: participant.default_role.trim(),
      extra_fields: participant.extra_fields || {},
      notes: participant.notes.trim(),
      created_at: idx >= 0 ? db.participants[idx].created_at : now,
      updated_at: now,
    };

    if (idx >= 0) {
      db.participants[idx] = record;
    } else {
      db.participants.unshift(record);
    }

    saveDb(db);
    return record;
  },

  bulkSaveParticipants(
    items: Array<Omit<ParticipantRecord, 'created_at' | 'updated_at'>>
  ): BulkImportParticipantsResult {
    const db = loadDb();
    const now = new Date().toISOString();
    let inserted = 0;
    let updated = 0;
    let skipped = 0;

    for (const raw of items) {
      const cleanWa = sanitizeWhatsAppInput(raw.wa_number || '');
      const check = validateWhatsAppNumber(cleanWa);
      const name = String(raw.full_name || '').trim();
      if (!check.valid || !name) {
        skipped++;
        continue;
      }

      const idx = db.participants.findIndex((p) => p.wa_number === cleanWa);
      if (idx >= 0) {
        const existing = db.participants[idx];
        db.participants[idx] = {
          ...existing,
          full_name: name || existing.full_name,
          default_unit: (raw.default_unit || '').trim() || existing.default_unit,
          default_region: (raw.default_region || '').trim() || existing.default_region,
          default_role: (raw.default_role || '').trim() || existing.default_role,
          extra_fields: { ...(existing.extra_fields || {}), ...(raw.extra_fields || {}) },
          notes: (raw.notes || '').trim() || existing.notes,
          updated_at: now,
        };
        updated++;
      } else {
        db.participants.unshift({
          wa_number: cleanWa,
          full_name: name,
          default_unit: (raw.default_unit || '').trim(),
          default_region: (raw.default_region || '').trim(),
          default_role: (raw.default_role || '').trim(),
          extra_fields: raw.extra_fields || {},
          notes: (raw.notes || '').trim(),
          created_at: now,
          updated_at: now,
        });
        inserted++;
      }
    }

    saveDb(db);
    return { ok: true, inserted, updated, skipped };
  },

  deleteParticipant(waNumber: string): void {
    const db = loadDb();
    db.participants = db.participants.filter((p) => p.wa_number !== waNumber);
    saveDb(db);
  },

  getRegistrations(eventId = ''): RegistrationRecord[] {
    const db = loadDb();
    return db.registrations
      .filter((r) => (!eventId ? true : r.event_id === eventId))
      .sort((a, b) => b.last_join_at.localeCompare(a.last_join_at));
  },

  getHistory(eventId = ''): JoinHistoryRecord[] {
    const db = loadDb();
    return db.history
      .filter((h) => (!eventId ? true : h.event_id === eventId))
      .sort((a, b) => b.joined_at.localeCompare(a.joined_at));
  },

  updateSettings(settings: {
    app_title?: string;
    organization_name?: string;
    admin_access_code?: string;
  }): AppPublicSettings {
    const db = loadDb();
    if (settings.app_title?.trim()) db.settings.app_title = settings.app_title.trim();
    if (settings.organization_name !== undefined) {
      db.settings.organization_name = settings.organization_name.trim();
    }
    if (settings.admin_access_code?.trim()) {
      db.settings.admin_access_code = settings.admin_access_code.trim();
    }
    saveDb(db);
    return {
      app_title: db.settings.app_title,
      organization_name: db.settings.organization_name,
      timezone: db.settings.timezone,
    };
  },
};
