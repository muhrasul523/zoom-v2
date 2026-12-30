/**
 * ============================================================================
 * RUANGZOOM — LAYANAN PENYIMPANAN GOOGLE APPS SCRIPT (Code.gs)
 * ============================================================================
 * Fitur:
 * - Setup otomatis 7 tab: EVENTS, FORM_FIELDS, DEPENDENT_OPTIONS,
 *   PARTICIPANTS, REGISTRATIONS, JOIN_HISTORY, SETTINGS
 * - Pemetaan kolom dinamis berdasarkan nama header baris 1
 * - LockService.getScriptLock() pada seluruh operasi tulis
 * - Validasi ketat nomor WhatsApp murni 628... (/^628\d{7,13}$/) + format teks (@)
 * - Proteksi formula injection pada semua input
 * - Dukungan 5 jenis pertanyaan (text, number, radio, select, autosearch),
 *   auto_uppercase (huruf besar otomatis), opsi bercabang, dan alias nama Zoom
 * - Dukungan import massal peserta (bulkSaveParticipants) dalam satu kali kirim
 * ============================================================================
 */

var SPREADSHEET_ID = '';

var SHEET_NAMES = {
  EVENTS: 'EVENTS',
  FORM_FIELDS: 'FORM_FIELDS',
  DEPENDENT_OPTIONS: 'DEPENDENT_OPTIONS',
  PARTICIPANTS: 'PARTICIPANTS',
  REGISTRATIONS: 'REGISTRATIONS',
  JOIN_HISTORY: 'JOIN_HISTORY',
  SETTINGS: 'SETTINGS',
};

var SHEET_SCHEMAS = {
  EVENTS: [
    'event_id',
    'title',
    'description',
    'schedule_text',
    'zoom_base_url',
    'zoom_pwd',
    'rename_template',
    'is_active',
    'created_at',
    'updated_at',
  ],
  FORM_FIELDS: [
    'field_id',
    'event_id',
    'field_key',
    'label',
    'field_type',
    'required',
    'sort_order',
    'placeholder',
    'options_json',
    'parent_field_key',
    'auto_uppercase',
  ],
  DEPENDENT_OPTIONS: [
    'option_id',
    'event_id',
    'field_key',
    'parent_value',
    'option_value',
    'sort_order',
  ],
  PARTICIPANTS: [
    'wa_number',
    'full_name',
    'default_unit',
    'default_region',
    'default_role',
    'extra_fields_json',
    'notes',
    'created_at',
    'updated_at',
  ],
  REGISTRATIONS: [
    'registration_id',
    'event_id',
    'wa_number',
    'display_name',
    'answers_json',
    'zoom_url',
    'join_count',
    'first_join_at',
    'last_join_at',
    'last_join_type',
  ],
  JOIN_HISTORY: [
    'history_id',
    'event_id',
    'wa_number',
    'join_type',
    'display_name',
    'answers_json',
    'zoom_url',
    'joined_at',
  ],
  SETTINGS: [
    'setting_key',
    'setting_value',
    'description',
    'updated_at',
  ],
};

function setupDatabase() {
  var ss = getSpreadsheet_();
  var now = getNowIso_();

  Object.keys(SHEET_SCHEMAS).forEach(function (sheetName) {
    var headers = SHEET_SCHEMAS[sheetName];
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      sheet = ss.insertSheet(sheetName);
    }

    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      styleHeaderRow_(sheet, headers.length);
    } else {
      ensureHeadersExist_(sheet, headers);
    }

    var headerMap = getHeaderMap_(sheet);
    if (headerMap.hasOwnProperty('wa_number')) {
      var waCol = headerMap['wa_number'] + 1;
      sheet.getRange(2, waCol, Math.max(sheet.getMaxRows() - 1, 1000), 1).setNumberFormat('@');
    }
  });

  var settingsSheet = ss.getSheetByName(SHEET_NAMES.SETTINGS);
  if (settingsSheet.getLastRow() <= 1) {
    var defaultSettings = [
      {
        setting_key: 'admin_access_code',
        setting_value: '.',
        description: 'Kode masuk rahasia untuk halaman pengelola',
        updated_at: now,
      },
      {
        setting_key: 'app_title',
        setting_value: 'RuangZoom',
        description: 'Nama portal pendaftaran Zoom',
        updated_at: now,
      },
      {
        setting_key: 'organization_name',
        setting_value: 'Sekretariat Nasional',
        description: 'Nama penyelenggara rapat',
        updated_at: now,
      },
      {
        setting_key: 'timezone',
        setting_value: 'Asia/Makassar',
        description: 'Zona waktu pencatatan (WITA - Makassar)',
        updated_at: now,
      },
    ];
    defaultSettings.forEach(function (item) {
      appendObjectRow_(settingsSheet, item, ['setting_value']);
    });
  }

  var eventsSheet = ss.getSheetByName(SHEET_NAMES.EVENTS);
  if (eventsSheet.getLastRow() <= 1) {
    var sampleEvents = [
      {
        event_id: 'EVT-RAKERNAS-2026',
        title: 'Rapat Koordinasi Nasional & Konsolidasi Wilayah',
        description:
          'Rapat koordinasi resmi pengurus DPP, DPW, dan DPD seluruh Indonesia.',
        schedule_text: 'Kamis, 15 Januari 2026 · 09:00 – 12:00 WITA',
        zoom_base_url: 'https://telkomsel.zoom.us/j/93256699072',
        zoom_pwd: 'HQxlO6ku9T4vWgLpo8vMQrJH08UYLo.1',
        rename_template: '{{wilayah_daerah}} - {{nama}}',
        is_active: 'TRUE',
        created_at: now,
        updated_at: now,
      },
      {
        event_id: 'EVT-WEBINAR-DIGITAL',
        title: 'Pertemuan Koordinasi & Evaluasi Program',
        description:
          'Sesi pemaparan pembaruan operasional dan tanya jawab lintas bidang.',
        schedule_text: 'Selasa, 20 Januari 2026 · 14:00 – 16:00 WITA',
        zoom_base_url: 'https://telkomsel.zoom.us/j/91288345001',
        zoom_pwd: 'Dig2026Meet',
        rename_template: '{{instansi}} - {{nama}} ({{jabatan}})',
        is_active: 'TRUE',
        created_at: now,
        updated_at: now,
      },
    ];
    sampleEvents.forEach(function (ev) {
      appendObjectRow_(eventsSheet, ev, []);
    });

    var fieldsSheet = ss.getSheetByName(SHEET_NAMES.FORM_FIELDS);
    var sampleFields = [
      {
        field_id: 'FLD-001',
        event_id: 'EVT-RAKERNAS-2026',
        field_key: 'nama',
        label: 'Nama Lengkap',
        field_type: 'text',
        required: 'TRUE',
        sort_order: 1,
        placeholder: 'Contoh: M Hatta',
        options_json: '[]',
        parent_field_key: '',
        auto_uppercase: 'FALSE',
      },
      {
        field_id: 'FLD-002',
        event_id: 'EVT-RAKERNAS-2026',
        field_key: 'unit',
        label: 'Tingkat Kepengurusan / Unit',
        field_type: 'radio',
        required: 'TRUE',
        sort_order: 2,
        placeholder: 'Pilih DPP, DPW, atau DPD',
        options_json: JSON.stringify(['DPP', 'DPW', 'DPD']),
        parent_field_key: '',
        auto_uppercase: 'FALSE',
      },
      {
        field_id: 'FLD-003',
        event_id: 'EVT-RAKERNAS-2026',
        field_key: 'wilayah_daerah',
        label: 'Asal Bidang / Provinsi / Kabupaten-Kota',
        field_type: 'autosearch',
        required: 'TRUE',
        sort_order: 3,
        placeholder: 'Ketik untuk mencari wilayah atau bidang...',
        options_json: '[]',
        parent_field_key: 'unit',
        auto_uppercase: 'FALSE',
      },
      {
        field_id: 'FLD-004',
        event_id: 'EVT-RAKERNAS-2026',
        field_key: 'jabatan',
        label: 'Jabatan',
        field_type: 'text',
        required: 'FALSE',
        sort_order: 4,
        placeholder: 'Contoh: Ketua, Sekretaris, Koordinator',
        options_json: '[]',
        parent_field_key: '',
        auto_uppercase: 'FALSE',
      },
      {
        field_id: 'FLD-101',
        event_id: 'EVT-WEBINAR-DIGITAL',
        field_key: 'nama',
        label: 'Nama Lengkap',
        field_type: 'text',
        required: 'TRUE',
        sort_order: 1,
        placeholder: 'Masukkan nama lengkap Anda',
        options_json: '[]',
        parent_field_key: '',
        auto_uppercase: 'FALSE',
      },
      {
        field_id: 'FLD-102',
        event_id: 'EVT-WEBINAR-DIGITAL',
        field_key: 'instansi',
        label: 'Divisi / Instansi',
        field_type: 'autosearch',
        required: 'TRUE',
        sort_order: 2,
        placeholder: 'Ketik atau pilih divisi...',
        options_json: JSON.stringify([
          'Sekretariat Jenderal',
          'Divisi Teknologi Informasi',
          'Divisi Humas & Media',
          'Divisi Kaderisasi',
          'Divisi Hukum & Advokasi',
          'Tim Administrasi Wilayah',
        ]),
        parent_field_key: '',
        auto_uppercase: 'FALSE',
      },
      {
        field_id: 'FLD-103',
        event_id: 'EVT-WEBINAR-DIGITAL',
        field_key: 'jabatan',
        label: 'Peran / Jabatan',
        field_type: 'select',
        required: 'TRUE',
        sort_order: 3,
        placeholder: 'Pilih peran Anda',
        options_json: JSON.stringify(['Koordinator', 'Operator Zoom', 'Admin Data', 'Peserta Umum']),
        parent_field_key: '',
        auto_uppercase: 'FALSE',
      },
    ];
    sampleFields.forEach(function (fld) {
      appendObjectRow_(fieldsSheet, fld, []);
    });

    var depSheet = ss.getSheetByName(SHEET_NAMES.DEPENDENT_OPTIONS);
    var depData = {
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
    };

    var depIdx = 1;
    Object.keys(depData).forEach(function (parentVal) {
      depData[parentVal].forEach(function (optVal, idx) {
        appendObjectRow_(
          depSheet,
          {
            option_id: 'OPT-' + String(depIdx++).padStart(4, '0'),
            event_id: 'EVT-RAKERNAS-2026',
            field_key: 'wilayah_daerah',
            parent_value: parentVal,
            option_value: optVal,
            sort_order: idx + 1,
          },
          []
        );
      });
    });
  }

  var participantsSheet = ss.getSheetByName(SHEET_NAMES.PARTICIPANTS);
  if (participantsSheet.getLastRow() <= 1) {
    var sampleParticipants = [
      {
        wa_number: '6281234567890',
        full_name: 'M Hatta',
        default_unit: 'DPW',
        default_region: 'DPW Aceh',
        default_role: 'Ketua Wilayah',
        extra_fields_json: JSON.stringify({ instansi: 'Tim Administrasi Wilayah' }),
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
        extra_fields_json: JSON.stringify({ instansi: 'Divisi Teknologi Informasi' }),
        notes: 'Perwakilan Pusat',
        created_at: now,
        updated_at: now,
      },
      {
        wa_number: '6281399887766',
        full_name: 'Budi Santoso',
        default_unit: 'DPD',
        default_region: 'DPD Kota Surabaya',
        default_role: 'Ketua DPD',
        extra_fields_json: JSON.stringify({ instansi: 'Sekretariat Jenderal' }),
        notes: 'Perwakilan Jawa Timur',
        created_at: now,
        updated_at: now,
      },
    ];
    sampleParticipants.forEach(function (p) {
      appendObjectRow_(participantsSheet, p, ['wa_number']);
    });
  }

  var defaultSheet = ss.getSheetByName('Sheet1');
  if (defaultSheet && ss.getSheets().length > 1 && defaultSheet.getLastRow() === 0) {
    ss.deleteSheet(defaultSheet);
  }

  Logger.log('setupDatabase() selesai! Seluruh 7 tab siap digunakan.');
  return { ok: true, message: 'Setup selesai.' };
}

/* ==========================================================================
 * HTTP ENTRYPOINTS: doGet & doPost
 * ========================================================================== */

function doGet(e) {
  try {
    var params = (e && e.parameter) || {};
    var action = String(params.action || 'ping').trim();

    if (action === 'ping') {
      var settings = getSettingsMap_();
      return jsonResponse_({
        ok: true,
        service: 'RuangZoom',
        app_title: settings.app_title || 'RuangZoom',
        organization_name: settings.organization_name || 'Sekretariat Nasional',
        timestamp: getNowIso_(),
      });
    }

    if (action === 'getPublicBootstrap') {
      return jsonResponse_(handleGetPublicBootstrap_(params.event_id || ''));
    }

    if (action === 'getEventSchema') {
      return jsonResponse_(handleGetEventSchema_(params.event_id || ''));
    }

    if (action === 'lookupParticipant') {
      return jsonResponse_(
        handleLookupParticipant_(params.wa_number || '', params.event_id || '')
      );
    }

    if (action === 'adminBootstrap') {
      assertAdminCode_(params.admin_code || '');
      return jsonResponse_(handleAdminBootstrap_());
    }

    if (action === 'registrations') {
      assertAdminCode_(params.admin_code || '');
      return jsonResponse_(handleGetRegistrations_(params.event_id || ''));
    }

    if (action === 'history') {
      assertAdminCode_(params.admin_code || '');
      return jsonResponse_(handleGetHistory_(params.event_id || ''));
    }

    if (action === 'participants') {
      assertAdminCode_(params.admin_code || '');
      return jsonResponse_(handleGetParticipants_());
    }

    return jsonResponse_({ ok: false, error: 'Permintaan tidak dikenali.' });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? err.message : 'Terjadi kendala sementara. Silakan coba lagi.',
    });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  var lockAcquired = false;

  try {
    var rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var payload = JSON.parse(rawBody);
    var action = String(payload.action || '').trim();

    if (action === 'verifyAdmin') {
      return jsonResponse_(handleVerifyAdmin_(payload.access_code || payload.admin_code || ''));
    }

    lockAcquired = lock.tryLock(25000);
    if (!lockAcquired) {
      return jsonResponse_({
        ok: false,
        error: 'Sedang ramai diakses. Silakan coba beberapa detik lagi.',
      });
    }

    if (action === 'submitRegistration') {
      return jsonResponse_(handleSubmitRegistration_(payload));
    }

    if (action === 'saveEvent') {
      assertAdminCode_(payload.admin_code || '');
      return jsonResponse_(handleSaveEvent_(payload));
    }

    if (action === 'toggleEventStatus') {
      assertAdminCode_(payload.admin_code || '');
      return jsonResponse_(handleToggleEventStatus_(payload.event_id || '', payload.is_active));
    }

    if (action === 'deleteEvent') {
      assertAdminCode_(payload.admin_code || '');
      return jsonResponse_(handleDeleteEvent_(payload.event_id || ''));
    }

    if (action === 'saveParticipant') {
      assertAdminCode_(payload.admin_code || '');
      return jsonResponse_(handleSaveParticipant_(payload.participant || payload));
    }

    if (action === 'bulkSaveParticipants') {
      assertAdminCode_(payload.admin_code || '');
      return jsonResponse_(handleBulkSaveParticipants_(payload.participants || []));
    }

    if (action === 'deleteParticipant') {
      assertAdminCode_(payload.admin_code || '');
      return jsonResponse_(handleDeleteParticipant_(payload.wa_number || ''));
    }

    if (action === 'updateSettings') {
      assertAdminCode_(payload.admin_code || '');
      return jsonResponse_(handleUpdateSettings_(payload.settings || {}));
    }

    return jsonResponse_({ ok: false, error: 'Permintaan tidak dikenali.' });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? err.message : 'Terjadi kendala sementara. Silakan coba lagi.',
    });
  } finally {
    if (lockAcquired) {
      lock.releaseLock();
    }
  }
}

/* ==========================================================================
 * PUBLIC HANDLERS
 * ========================================================================== */

function handleGetPublicBootstrap_(requestedEventId) {
  var allEvents = buildFullEventsList_(true);
  var settings = getSettingsMap_();

  var selectedEventId = requestedEventId;
  if (selectedEventId) {
    var exists = allEvents.some(function (ev) {
      return ev.event_id === selectedEventId;
    });
    if (!exists) {
      var rawEvents = getSheetObjects_(getSheetOrThrow_(SHEET_NAMES.EVENTS));
      var foundInactive = rawEvents.some(function (ev) {
        return String(ev.event_id) === selectedEventId;
      });
      if (foundInactive) {
        return {
          ok: true,
          events: allEvents,
          selected_event_id: allEvents.length > 0 ? allEvents[0].event_id : '',
          warning: 'Agenda yang diminta sedang ditutup pendaftarannya.',
          organization_name: settings.organization_name || 'Sekretariat Nasional',
          app_title: settings.app_title || 'RuangZoom',
        };
      }
      selectedEventId = allEvents.length > 0 ? allEvents[0].event_id : '';
    }
  } else if (allEvents.length > 0) {
    selectedEventId = allEvents[0].event_id;
  }

  return {
    ok: true,
    events: allEvents,
    selected_event_id: selectedEventId,
    organization_name: settings.organization_name || 'Sekretariat Nasional',
    app_title: settings.app_title || 'RuangZoom',
  };
}

function handleGetEventSchema_(eventId) {
  if (!eventId) {
    throw new Error('Silakan pilih agenda rapat terlebih dahulu.');
  }
  var allEvents = buildFullEventsList_(false);
  var found = null;
  for (var i = 0; i < allEvents.length; i++) {
    if (allEvents[i].event_id === eventId) {
      found = allEvents[i];
      break;
    }
  }
  if (!found) {
    throw new Error('Agenda rapat tidak ditemukan.');
  }
  return { ok: true, event: found };
}

function handleLookupParticipant_(rawWaNumber, eventId) {
  var waNumber = validateWhatsAppStrict_(rawWaNumber);

  var regSheet = getSheetOrThrow_(SHEET_NAMES.REGISTRATIONS);
  var partSheet = getSheetOrThrow_(SHEET_NAMES.PARTICIPANTS);

  var registrations = getSheetObjects_(regSheet);
  var participants = getSheetObjects_(partSheet);

  var eventReg = null;
  var latestAnyReg = null;

  registrations.forEach(function (row) {
    if (cleanStoredWa_(row.wa_number) === waNumber) {
      if (eventId && String(row.event_id) === String(eventId)) {
        eventReg = row;
      }
      if (!latestAnyReg || String(row.last_join_at || '') >= String(latestAnyReg.last_join_at || '')) {
        latestAnyReg = row;
      }
    }
  });

  var masterPart = null;
  for (var i = 0; i < participants.length; i++) {
    if (cleanStoredWa_(participants[i].wa_number) === waNumber) {
      masterPart = participants[i];
      break;
    }
  }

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

  var mergedAnswers = {};
  if (masterPart) {
    var extra = safeJsonParse_(masterPart.extra_fields_json, {});
    Object.keys(extra).forEach(function (k) {
      if (extra[k] !== undefined && extra[k] !== null && String(extra[k]).trim() !== '') {
        mergedAnswers[k] = String(extra[k]);
      }
    });
    if (masterPart.full_name) {
      mergedAnswers.nama = String(masterPart.full_name);
      mergedAnswers.nama_lengkap = String(masterPart.full_name);
    }
    if (masterPart.default_unit) {
      mergedAnswers.unit = String(masterPart.default_unit);
    }
    if (masterPart.default_region) {
      mergedAnswers.wilayah_daerah = String(masterPart.default_region);
      mergedAnswers.wilayah = String(masterPart.default_region);
      mergedAnswers.daerah = String(masterPart.default_region);
    }
    if (masterPart.default_role) {
      mergedAnswers.jabatan = String(masterPart.default_role);
    }
  }

  var source = 'participant_master';
  if (latestAnyReg) {
    var anyAns = safeJsonParse_(latestAnyReg.answers_json, {});
    Object.keys(anyAns).forEach(function (k) {
      if (anyAns[k] !== undefined && anyAns[k] !== null && String(anyAns[k]).trim() !== '') {
        mergedAnswers[k] = String(anyAns[k]);
      }
    });
    source = 'recent_registration';
  }

  if (eventReg) {
    var evAns = safeJsonParse_(eventReg.answers_json, {});
    Object.keys(evAns).forEach(function (k) {
      if (evAns[k] !== undefined && evAns[k] !== null && String(evAns[k]).trim() !== '') {
        mergedAnswers[k] = String(evAns[k]);
      }
    });
    source = 'event_registration';
  }

  return {
    ok: true,
    found: true,
    wa_number: waNumber,
    source: source,
    already_registered_in_event: Boolean(eventReg),
    join_count: eventReg ? Number(eventReg.join_count || 0) : 0,
    last_display_name: eventReg ? String(eventReg.display_name || '') : '',
    answers: mergedAnswers,
  };
}

function handleSubmitRegistration_(payload) {
  var eventId = String(payload.event_id || '').trim();
  if (!eventId) {
    throw new Error('Silakan pilih agenda rapat terlebih dahulu.');
  }

  var waNumber = validateWhatsAppStrict_(payload.wa_number || '');
  var answers = payload.answers && typeof payload.answers === 'object' ? payload.answers : {};

  var eventSchema = handleGetEventSchema_(eventId).event;
  if (!eventSchema.is_active) {
    throw new Error('Pendaftaran untuk agenda ini sedang ditutup.');
  }

  var cleanAnswers = {};
  var zoomValueAnswers = {};

  eventSchema.fields.forEach(function (field) {
    var isActive = isFieldActiveForAnswers_(
      field,
      eventSchema.fields,
      eventSchema.dependent_options,
      answers,
      {}
    );

    if (!isActive) {
      cleanAnswers[field.field_key] = '';
      zoomValueAnswers[field.field_key] = '';
      return;
    }

    var rawVal = answers[field.field_key];
    var strVal = rawVal !== undefined && rawVal !== null ? String(rawVal).trim() : '';

    if (field.auto_uppercase && field.field_type === 'text') {
      strVal = strVal.toUpperCase();
    }

    if (field.required && !strVal) {
      throw new Error('Mohon lengkapi bagian "' + field.label + '" terlebih dahulu.');
    }

    var resolvedZoomVal = strVal;

    if (strVal && field.parent_field_key) {
      var parentVal = String(answers[field.parent_field_key] || '').trim();
      var allowedRaw = getDependentOptionsForParent_(
        eventSchema.dependent_options,
        field.field_key,
        parentVal
      );
      if (allowedRaw.length > 0) {
        var matchedOpt = findParsedOptionMatch_(allowedRaw, strVal);
        if (!matchedOpt) {
          throw new Error(
            'Pilihan "' + strVal + '" pada "' + field.label + '" tidak cocok dengan "' + parentVal + '".'
          );
        }
        strVal = matchedOpt.label;
        resolvedZoomVal = matchedOpt.zoomValue;
      }
    } else if (strVal && Array.isArray(field.options) && field.options.length > 0) {
      var matchedStandalone = findParsedOptionMatch_(field.options, strVal);
      if (matchedStandalone) {
        strVal = matchedStandalone.label;
        resolvedZoomVal = matchedStandalone.zoomValue;
      }
    }

    cleanAnswers[field.field_key] = strVal;
    zoomValueAnswers[field.field_key] = resolvedZoomVal;
  });

  var displayName = buildDisplayName_(eventSchema.rename_template, zoomValueAnswers, waNumber);
  var zoomUrl = buildZoomTelkomselUrl_(eventSchema.zoom_base_url, eventSchema.zoom_pwd, displayName);
  var now = getNowIso_();

  var regSheet = getSheetOrThrow_(SHEET_NAMES.REGISTRATIONS);
  var histSheet = getSheetOrThrow_(SHEET_NAMES.JOIN_HISTORY);

  var existingRows = getSheetObjectsWithRowIndex_(regSheet);
  var existingMatch = null;
  for (var i = 0; i < existingRows.length; i++) {
    var item = existingRows[i];
    if (
      String(item.data.event_id) === eventId &&
      cleanStoredWa_(item.data.wa_number) === waNumber
    ) {
      existingMatch = item;
      break;
    }
  }

  var joinType = existingMatch ? 'REJOIN_UPDATE' : 'JOIN_FIRST';
  var joinCount = existingMatch ? Number(existingMatch.data.join_count || 1) + 1 : 1;
  var registrationId = existingMatch
    ? String(existingMatch.data.registration_id)
    : generateId_('REG');

  var regRecord = {
    registration_id: registrationId,
    event_id: eventId,
    wa_number: waNumber,
    display_name: displayName,
    answers_json: JSON.stringify(cleanAnswers),
    zoom_url: zoomUrl,
    join_count: joinCount,
    first_join_at: existingMatch ? String(existingMatch.data.first_join_at || now) : now,
    last_join_at: now,
    last_join_type: joinType,
  };

  if (existingMatch) {
    updateObjectRow_(regSheet, existingMatch.rowIndex, regRecord, ['wa_number']);
  } else {
    appendObjectRow_(regSheet, regRecord, ['wa_number']);
  }

  var historyId = generateId_('HIS');
  var historyRecord = {
    history_id: historyId,
    event_id: eventId,
    wa_number: waNumber,
    join_type: joinType,
    display_name: displayName,
    answers_json: JSON.stringify(cleanAnswers),
    zoom_url: zoomUrl,
    joined_at: now,
  };
  appendObjectRow_(histSheet, historyRecord, ['wa_number']);

  return {
    ok: true,
    registration_id: registrationId,
    history_id: historyId,
    event_id: eventId,
    event_title: eventSchema.title,
    wa_number: waNumber,
    display_name: displayName,
    zoom_url: zoomUrl,
    join_type: joinType,
    join_count: joinCount,
    joined_at: now,
    answers: cleanAnswers,
  };
}

/* ==========================================================================
 * ADMIN HANDLERS
 * ========================================================================== */

function handleVerifyAdmin_(accessCode) {
  var code = String(accessCode || '').trim();
  if (!code) {
    throw new Error('Kode masuk admin wajib diisi.');
  }
  var settings = getSettingsMap_();
  var expected = String(settings.admin_access_code || '').trim();
  if (!expected) {
    throw new Error('Kode masuk admin belum diatur.');
  }
  if (code !== expected) {
    throw new Error('Kode masuk admin tidak cocok.');
  }
  return {
    ok: true,
    verified: true,
    organization_name: settings.organization_name || 'Sekretariat Nasional',
    app_title: settings.app_title || 'RuangZoom',
  };
}

function handleAdminBootstrap_() {
  var events = buildFullEventsList_(false);
  var participants = handleGetParticipants_().participants;
  var registrations = handleGetRegistrations_('').registrations;
  var history = handleGetHistory_('').history;
  var settings = getSettingsMap_();

  return {
    ok: true,
    events: events,
    participants: participants,
    registrations: registrations,
    history: history,
    settings: {
      app_title: settings.app_title || 'RuangZoom',
      organization_name: settings.organization_name || 'Sekretariat Nasional',
      timezone: settings.timezone || 'Asia/Makassar',
    },
  };
}

function handleToggleEventStatus_(eventId, isActive) {
  if (!eventId) throw new Error('Agenda belum dipilih.');
  var eventsSheet = getSheetOrThrow_(SHEET_NAMES.EVENTS);
  var rows = getSheetObjectsWithRowIndex_(eventsSheet);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].data.event_id) === String(eventId)) {
      var nextVal = isActive === false || String(isActive).toUpperCase() === 'FALSE' ? 'FALSE' : 'TRUE';
      updateObjectRow_(
        eventsSheet,
        rows[i].rowIndex,
        {
          is_active: nextVal,
          updated_at: getNowIso_(),
        },
        []
      );
      return { ok: true, event_id: eventId, is_active: nextVal === 'TRUE' };
    }
  }
  throw new Error('Agenda rapat tidak ditemukan.');
}

function handleSaveEvent_(payload) {
  var ev = payload.event || {};
  var fields = Array.isArray(payload.fields) ? payload.fields : [];
  var depOptions = payload.dependent_options && typeof payload.dependent_options === 'object'
    ? payload.dependent_options
    : {};

  var title = String(ev.title || '').trim();
  var zoomBaseUrl = String(ev.zoom_base_url || '').trim();
  var renameTemplate = String(ev.rename_template || '').trim();

  if (!title) throw new Error('Judul agenda wajib diisi.');
  if (!zoomBaseUrl) throw new Error('Tautan Zoom wajib diisi.');
  if (!renameTemplate) throw new Error('Format nama Zoom wajib diisi.');
  if (fields.length === 0) throw new Error('Minimal harus ada 1 pertanyaan.');

  var now = getNowIso_();
  var eventId = String(ev.event_id || '').trim();
  if (!eventId) {
    eventId = 'EVT-' + Utilities.formatDate(new Date(), 'Asia/Makassar', 'yyyyMMdd') + '-0001';
  } else {
    eventId = eventId.replace(/[^A-Za-z0-9_-]/g, '').toUpperCase();
    if (!eventId) throw new Error('Kode agenda hanya boleh huruf, angka, garis bawah, atau tanda hubung.');
  }

  var eventsSheet = getSheetOrThrow_(SHEET_NAMES.EVENTS);
  var existingEvents = getSheetObjectsWithRowIndex_(eventsSheet);
  var match = null;
  for (var i = 0; i < existingEvents.length; i++) {
    if (String(existingEvents[i].data.event_id) === eventId) {
      match = existingEvents[i];
      break;
    }
  }

  var eventRecord = {
    event_id: eventId,
    title: title,
    description: String(ev.description || '').trim(),
    schedule_text: String(ev.schedule_text || '').trim(),
    zoom_base_url: zoomBaseUrl,
    zoom_pwd: String(ev.zoom_pwd || '').trim(),
    rename_template: renameTemplate,
    is_active: ev.is_active === false || String(ev.is_active).toUpperCase() === 'FALSE' ? 'FALSE' : 'TRUE',
    created_at: match ? String(match.data.created_at || now) : now,
    updated_at: now,
  };

  if (match) {
    updateObjectRow_(eventsSheet, match.rowIndex, eventRecord, []);
  } else {
    appendObjectRow_(eventsSheet, eventRecord, []);
  }

  var fieldsSheet = getSheetOrThrow_(SHEET_NAMES.FORM_FIELDS);
  ensureHeadersExist_(fieldsSheet, SHEET_SCHEMAS.FORM_FIELDS);
  deleteRowsWhere_(fieldsSheet, 'event_id', eventId);

  var allowedTypes = ['text', 'number', 'radio', 'select', 'autosearch'];
  var fieldRowsToInsert = [];
  fields.forEach(function (fld, idx) {
    var key = String(fld.field_key || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_');
    if (!key) {
      throw new Error('Kode singkat pada pertanyaan ke-' + (idx + 1) + ' belum diisi.');
    }
    var fieldType = String(fld.field_type || 'text').trim();
    if (allowedTypes.indexOf(fieldType) === -1) {
      fieldType = 'text';
    }
    var opts = Array.isArray(fld.options)
      ? fld.options.map(function (o) { return String(o).trim(); }).filter(Boolean)
      : [];

    fieldRowsToInsert.push({
      field_id: String(fld.field_id || generateId_('FLD')),
      event_id: eventId,
      field_key: key,
      label: String(fld.label || key).trim(),
      field_type: fieldType,
      required: fld.required === false || String(fld.required).toUpperCase() === 'FALSE' ? 'FALSE' : 'TRUE',
      sort_order: idx + 1,
      placeholder: String(fld.placeholder || '').trim(),
      options_json: JSON.stringify(opts),
      parent_field_key: String(fld.parent_field_key || '').trim(),
      auto_uppercase: fld.auto_uppercase === true || String(fld.auto_uppercase).toUpperCase() === 'TRUE' ? 'TRUE' : 'FALSE',
    });
  });
  if (fieldRowsToInsert.length > 0) {
    appendBatchObjectRows_(fieldsSheet, fieldRowsToInsert, []);
  }

  var depSheet = getSheetOrThrow_(SHEET_NAMES.DEPENDENT_OPTIONS);
  deleteRowsWhere_(depSheet, 'event_id', eventId);

  var depRowsToInsert = [];
  Object.keys(depOptions).forEach(function (fieldKey) {
    var byParent = depOptions[fieldKey] || {};
    Object.keys(byParent).forEach(function (parentVal) {
      var list = Array.isArray(byParent[parentVal]) ? byParent[parentVal] : [];
      var seen = {};
      list.forEach(function (optVal, idx) {
        var cleanOpt = String(optVal || '').trim();
        if (!cleanOpt || seen[cleanOpt]) return;
        seen[cleanOpt] = true;
        depRowsToInsert.push({
          option_id: generateId_('OPT'),
          event_id: eventId,
          field_key: fieldKey,
          parent_value: String(parentVal).trim(),
          option_value: cleanOpt,
          sort_order: idx + 1,
        });
      });
    });
  });

  if (depRowsToInsert.length > 0) {
    appendBatchObjectRows_(depSheet, depRowsToInsert, []);
  }

  return {
    ok: true,
    event: handleGetEventSchema_(eventId).event,
  };
}

function handleDeleteEvent_(eventId) {
  if (!eventId) throw new Error('Agenda belum dipilih.');
  deleteRowsWhere_(getSheetOrThrow_(SHEET_NAMES.EVENTS), 'event_id', eventId);
  deleteRowsWhere_(getSheetOrThrow_(SHEET_NAMES.FORM_FIELDS), 'event_id', eventId);
  deleteRowsWhere_(getSheetOrThrow_(SHEET_NAMES.DEPENDENT_OPTIONS), 'event_id', eventId);
  return { ok: true, deleted_event_id: eventId };
}

function handleGetParticipants_() {
  var sheet = getSheetOrThrow_(SHEET_NAMES.PARTICIPANTS);
  var rows = getSheetObjects_(sheet).map(function (r) {
    return {
      wa_number: cleanStoredWa_(r.wa_number),
      full_name: String(r.full_name || ''),
      default_unit: String(r.default_unit || ''),
      default_region: String(r.default_region || ''),
      default_role: String(r.default_role || ''),
      extra_fields: safeJsonParse_(r.extra_fields_json, {}),
      notes: String(r.notes || ''),
      created_at: String(r.created_at || ''),
      updated_at: String(r.updated_at || ''),
    };
  });
  rows.sort(function (a, b) {
    return String(b.updated_at || '').localeCompare(String(a.updated_at || ''));
  });
  return { ok: true, participants: rows };
}

function handleSaveParticipant_(p) {
  var waNumber = validateWhatsAppStrict_(p.wa_number || '');
  var fullName = String(p.full_name || '').trim();
  if (!fullName) {
    throw new Error('Nama lengkap peserta wajib diisi.');
  }

  var now = getNowIso_();
  var sheet = getSheetOrThrow_(SHEET_NAMES.PARTICIPANTS);
  var existing = getSheetObjectsWithRowIndex_(sheet);
  var match = null;
  for (var i = 0; i < existing.length; i++) {
    if (cleanStoredWa_(existing[i].data.wa_number) === waNumber) {
      match = existing[i];
      break;
    }
  }

  var prevExtra = match ? safeJsonParse_(match.data.extra_fields_json, {}) : {};
  var incomingExtra = p.extra_fields && typeof p.extra_fields === 'object' ? p.extra_fields : {};
  var mergedExtra = {};
  Object.keys(prevExtra).forEach(function (k) { mergedExtra[k] = prevExtra[k]; });
  Object.keys(incomingExtra).forEach(function (k) {
    if (incomingExtra[k] !== undefined && incomingExtra[k] !== null && String(incomingExtra[k]).trim() !== '') {
      mergedExtra[k] = String(incomingExtra[k]).trim();
    }
  });

  var record = {
    wa_number: waNumber,
    full_name: fullName,
    default_unit: String(p.default_unit || '').trim(),
    default_region: String(p.default_region || '').trim(),
    default_role: String(p.default_role || '').trim(),
    extra_fields_json: JSON.stringify(mergedExtra),
    notes: String(p.notes || '').trim(),
    created_at: match ? String(match.data.created_at || now) : now,
    updated_at: now,
  };

  if (match) {
    updateObjectRow_(sheet, match.rowIndex, record, ['wa_number']);
  } else {
    appendObjectRow_(sheet, record, ['wa_number']);
  }

  return {
    ok: true,
    participant: {
      wa_number: waNumber,
      full_name: record.full_name,
      default_unit: record.default_unit,
      default_region: record.default_region,
      default_role: record.default_role,
      extra_fields: mergedExtra,
      notes: record.notes,
      created_at: record.created_at,
      updated_at: record.updated_at,
    },
  };
}

/**
 * Import massal daftar peserta dalam satu kali proses cepat.
 */
function handleBulkSaveParticipants_(items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Tidak ada baris data peserta yang dapat diimpor.');
  }

  var now = getNowIso_();
  var sheet = getSheetOrThrow_(SHEET_NAMES.PARTICIPANTS);
  var existingRows = getSheetObjectsWithRowIndex_(sheet);
  var existingByWa = {};
  existingRows.forEach(function (r) {
    var wa = cleanStoredWa_(r.data.wa_number);
    if (wa) existingByWa[wa] = r;
  });

  var toInsert = [];
  var insertedCount = 0;
  var updatedCount = 0;
  var skippedCount = 0;

  items.forEach(function (p) {
    try {
      var waNumber = validateWhatsAppStrict_(p.wa_number || '');
      var fullName = String(p.full_name || '').trim();
      if (!fullName) {
        skippedCount += 1;
        return;
      }

      var match = existingByWa[waNumber];
      var prevExtra = match ? safeJsonParse_(match.data.extra_fields_json, {}) : {};
      var incomingExtra = p.extra_fields && typeof p.extra_fields === 'object' ? p.extra_fields : {};
      var mergedExtra = {};
      Object.keys(prevExtra).forEach(function (k) { mergedExtra[k] = prevExtra[k]; });
      Object.keys(incomingExtra).forEach(function (k) {
        if (incomingExtra[k] !== undefined && incomingExtra[k] !== null && String(incomingExtra[k]).trim() !== '') {
          mergedExtra[k] = String(incomingExtra[k]).trim();
        }
      });

      var record = {
        wa_number: waNumber,
        full_name: fullName,
        default_unit: String(p.default_unit || (match ? match.data.default_unit : '') || '').trim(),
        default_region: String(p.default_region || (match ? match.data.default_region : '') || '').trim(),
        default_role: String(p.default_role || (match ? match.data.default_role : '') || '').trim(),
        extra_fields_json: JSON.stringify(mergedExtra),
        notes: String(p.notes || (match ? match.data.notes : '') || '').trim(),
        created_at: match ? String(match.data.created_at || now) : now,
        updated_at: now,
      };

      if (match) {
        updateObjectRow_(sheet, match.rowIndex, record, ['wa_number']);
        updatedCount += 1;
      } else {
        toInsert.push(record);
        existingByWa[waNumber] = { rowIndex: -1, data: record };
        insertedCount += 1;
      }
    } catch (e) {
      skippedCount += 1;
    }
  });

  if (toInsert.length > 0) {
    appendBatchObjectRows_(sheet, toInsert, ['wa_number']);
  }

  return {
    ok: true,
    inserted: insertedCount,
    updated: updatedCount,
    skipped: skippedCount,
  };
}

function handleDeleteParticipant_(rawWaNumber) {
  var waNumber = validateWhatsAppStrict_(rawWaNumber);
  var sheet = getSheetOrThrow_(SHEET_NAMES.PARTICIPANTS);
  var rows = getSheetObjectsWithRowIndex_(sheet);
  for (var i = rows.length - 1; i >= 0; i--) {
    if (cleanStoredWa_(rows[i].data.wa_number) === waNumber) {
      sheet.deleteRow(rows[i].rowIndex);
    }
  }
  return { ok: true, deleted_wa_number: waNumber };
}

function handleGetRegistrations_(eventId) {
  var sheet = getSheetOrThrow_(SHEET_NAMES.REGISTRATIONS);
  var rows = getSheetObjects_(sheet)
    .filter(function (r) {
      return !eventId || String(r.event_id) === String(eventId);
    })
    .map(function (r) {
      return {
        registration_id: String(r.registration_id || ''),
        event_id: String(r.event_id || ''),
        wa_number: cleanStoredWa_(r.wa_number),
        display_name: String(r.display_name || ''),
        answers: safeJsonParse_(r.answers_json, {}),
        zoom_url: String(r.zoom_url || ''),
        join_count: Number(r.join_count || 1),
        first_join_at: String(r.first_join_at || ''),
        last_join_at: String(r.last_join_at || ''),
        last_join_type: String(r.last_join_type || 'JOIN_FIRST'),
      };
    });

  rows.sort(function (a, b) {
    return String(b.last_join_at || '').localeCompare(String(a.last_join_at || ''));
  });
  return { ok: true, registrations: rows };
}

function handleGetHistory_(eventId) {
  var sheet = getSheetOrThrow_(SHEET_NAMES.JOIN_HISTORY);
  var rows = getSheetObjects_(sheet)
    .filter(function (r) {
      return !eventId || String(r.event_id) === String(eventId);
    })
    .map(function (r) {
      return {
        history_id: String(r.history_id || ''),
        event_id: String(r.event_id || ''),
        wa_number: cleanStoredWa_(r.wa_number),
        join_type: String(r.join_type || 'JOIN_FIRST'),
        display_name: String(r.display_name || ''),
        answers: safeJsonParse_(r.answers_json, {}),
        zoom_url: String(r.zoom_url || ''),
        joined_at: String(r.joined_at || ''),
      };
    });

  rows.sort(function (a, b) {
    return String(b.joined_at || '').localeCompare(String(a.joined_at || ''));
  });
  return { ok: true, history: rows };
}

function handleUpdateSettings_(newSettings) {
  var sheet = getSheetOrThrow_(SHEET_NAMES.SETTINGS);
  var rows = getSheetObjectsWithRowIndex_(sheet);
  var now = getNowIso_();

  var allowedKeys = ['admin_access_code', 'app_title', 'organization_name', 'timezone'];
  allowedKeys.forEach(function (key) {
    if (newSettings[key] === undefined || newSettings[key] === null) return;
    var val = String(newSettings[key]).trim();
    if (!val) return;
    if (key === 'admin_access_code' && val.length < 1) {
      throw new Error('Kode masuk admin tidak boleh kosong.');
    }

    var match = null;
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i].data.setting_key) === key) {
        match = rows[i];
        break;
      }
    }

    if (match) {
      updateObjectRow_(
        sheet,
        match.rowIndex,
        {
          setting_key: key,
          setting_value: val,
          description: match.data.description || '',
          updated_at: now,
        },
        ['setting_value']
      );
    } else {
      appendObjectRow_(
        sheet,
        {
          setting_key: key,
          setting_value: val,
          description: '',
          updated_at: now,
        },
        ['setting_value']
      );
    }
  });

  var updatedMap = getSettingsMap_();
  return {
    ok: true,
    updated_at: now,
    settings: {
      app_title: updatedMap.app_title || 'RuangZoom',
      organization_name: updatedMap.organization_name || 'Sekretariat Nasional',
      timezone: updatedMap.timezone || 'Asia/Makassar',
    },
  };
}

/* ==========================================================================
 * HELPER: ALIAS, AUTO-RENAME & LINK ZOOM TELKOMSEL
 * ========================================================================== */

function parseOptionAlias_(rawEntry) {
  var text = String(rawEntry || '').trim();
  var braceMatch = text.match(/^\{(.+?)\}\s*\{(.+?)\}$/);
  if (braceMatch) {
    return { label: braceMatch[1].trim(), zoomValue: braceMatch[2].trim() };
  }
  var pipeIdx = text.indexOf('|');
  if (pipeIdx !== -1) {
    var left = text.slice(0, pipeIdx).trim();
    var right = text.slice(pipeIdx + 1).trim();
    if (left && right) {
      return { label: left, zoomValue: right };
    }
  }
  return { label: text, zoomValue: text };
}

function findParsedOptionMatch_(rawList, candidate) {
  var target = String(candidate || '').trim().toLowerCase();
  for (var i = 0; i < rawList.length; i++) {
    var parsed = parseOptionAlias_(rawList[i]);
    if (
      parsed.label.toLowerCase() === target ||
      parsed.zoomValue.toLowerCase() === target ||
      String(rawList[i]).trim().toLowerCase() === target
    ) {
      return parsed;
    }
  }
  return null;
}

function buildFullEventsList_(onlyActive) {
  var eventsRaw = getSheetObjects_(getSheetOrThrow_(SHEET_NAMES.EVENTS));
  var fieldsRaw = getSheetObjects_(getSheetOrThrow_(SHEET_NAMES.FORM_FIELDS));
  var depRaw = getSheetObjects_(getSheetOrThrow_(SHEET_NAMES.DEPENDENT_OPTIONS));

  var fieldsByEvent = {};
  fieldsRaw.forEach(function (f) {
    var evId = String(f.event_id || '');
    if (!fieldsByEvent[evId]) fieldsByEvent[evId] = [];
    fieldsByEvent[evId].push({
      field_id: String(f.field_id || ''),
      event_id: evId,
      field_key: String(f.field_key || ''),
      label: String(f.label || ''),
      field_type: String(f.field_type || 'text'),
      required: String(f.required).toUpperCase() !== 'FALSE',
      sort_order: Number(f.sort_order || 0),
      placeholder: String(f.placeholder || ''),
      options: safeJsonParse_(f.options_json, []),
      parent_field_key: String(f.parent_field_key || ''),
      auto_uppercase: String(f.auto_uppercase || '').toUpperCase() === 'TRUE',
    });
  });

  Object.keys(fieldsByEvent).forEach(function (evId) {
    fieldsByEvent[evId].sort(function (a, b) {
      return a.sort_order - b.sort_order;
    });
  });

  var depByEvent = {};
  depRaw
    .slice()
    .sort(function (a, b) {
      return Number(a.sort_order || 0) - Number(b.sort_order || 0);
    })
    .forEach(function (d) {
      var evId = String(d.event_id || '');
      var fKey = String(d.field_key || '');
      var pVal = String(d.parent_value || '');
      var oVal = String(d.option_value || '');
      if (!evId || !fKey || !pVal || !oVal) return;
      if (!depByEvent[evId]) depByEvent[evId] = {};
      if (!depByEvent[evId][fKey]) depByEvent[evId][fKey] = {};
      if (!depByEvent[evId][fKey][pVal]) depByEvent[evId][fKey][pVal] = [];
      depByEvent[evId][fKey][pVal].push(oVal);
    });

  return eventsRaw
    .map(function (ev) {
      var evId = String(ev.event_id || '');
      var isActive = String(ev.is_active).toUpperCase() !== 'FALSE';
      return {
        event_id: evId,
        title: String(ev.title || ''),
        description: String(ev.description || ''),
        schedule_text: String(ev.schedule_text || ''),
        zoom_base_url: String(ev.zoom_base_url || ''),
        zoom_pwd: String(ev.zoom_pwd || ''),
        rename_template: String(ev.rename_template || '{{nama}}'),
        is_active: isActive,
        created_at: String(ev.created_at || ''),
        updated_at: String(ev.updated_at || ''),
        fields: fieldsByEvent[evId] || [],
        dependent_options: depByEvent[evId] || {},
      };
    })
    .filter(function (ev) {
      return onlyActive ? ev.is_active : true;
    });
}

function getDependentOptionsForParent_(dependentOptions, fieldKey, parentValue) {
  var cleanParent = String(parentValue || '').trim().toLowerCase();
  if (!cleanParent || !dependentOptions) return [];
  var depMap = dependentOptions[fieldKey] || {};
  var keys = Object.keys(depMap);
  for (var i = 0; i < keys.length; i++) {
    if (String(keys[i] || '').trim().toLowerCase() === cleanParent) {
      return (depMap[keys[i]] || [])
        .map(function (item) {
          return String(item || '').trim();
        })
        .filter(Boolean);
    }
  }
  return [];
}

function isFieldActiveForAnswers_(field, allFields, dependentOptions, answers, visited) {
  if (!field.parent_field_key) return true;
  if (visited[field.field_key]) return false;
  visited[field.field_key] = true;

  var parentField = null;
  for (var i = 0; i < allFields.length; i++) {
    if (allFields[i].field_key === field.parent_field_key) {
      parentField = allFields[i];
      break;
    }
  }
  if (!parentField) return true;

  if (!isFieldActiveForAnswers_(parentField, allFields, dependentOptions, answers, visited)) {
    return false;
  }

  var parentVal = String(answers[parentField.field_key] || '').trim();
  if (!parentVal) return false;

  var available = getDependentOptionsForParent_(dependentOptions, field.field_key, parentVal);
  return available.length > 0;
}

function buildDisplayName_(template, answers, waNumber) {
  var tpl = String(template || '{{nama}}');
  var result = tpl.replace(/\{\{?\s*([a-zA-Z0-9_]+)\s*\}?\}/g, function (_, key) {
    if (key === 'wa_number') return waNumber;
    return answers[key] ? String(answers[key]).trim() : '';
  });

  for (var i = 0; i < 3; i++) {
    result = result
      .replace(/\(\s*[-–—|\/,·:]+\s*/g, '(')
      .replace(/\s*[-–—|\/,·:]+\s*\)/g, ')')
      .replace(/\[\s*[-–—|\/,·:]+\s*/g, '[')
      .replace(/\s*[-–—|\/,·:]+\s*\]/g, ']')
      .replace(/\(\s*\)/g, '')
      .replace(/\[\s*\]/g, '');
  }

  result = result.replace(/\s*([-–—|\/,·])\s*(?:[-–—|\/,·]\s*)+/g, function (cluster) {
    if (cluster.indexOf('|') !== -1) return ' | ';
    if (cluster.indexOf('/') !== -1) return ' / ';
    return ' - ';
  });

  result = result
    .replace(/^\s*[-–—|\/,·:_]+\s*/g, '')
    .replace(/\s*[-–—|\/,·:_]+\s*$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return result || answers.nama || waNumber;
}

function buildZoomTelkomselUrl_(baseUrl, pwd, displayName) {
  var raw = String(baseUrl || '').trim().split('#')[0];
  var qIdx = raw.indexOf('?');
  var pathPart = qIdx === -1 ? raw : raw.slice(0, qIdx);
  var existingQuery = qIdx === -1 ? '' : raw.slice(qIdx + 1);

  var params = {};
  if (existingQuery) {
    existingQuery.split('&').forEach(function (pair) {
      if (!pair) return;
      var eqIdx = pair.indexOf('=');
      if (eqIdx === -1) {
        params[decodeURIComponent(pair)] = '';
      } else {
        var k = decodeURIComponent(pair.slice(0, eqIdx));
        var v = decodeURIComponent(pair.slice(eqIdx + 1).replace(/\+/g, ' '));
        params[k] = v;
      }
    });
  }

  if (pwd && String(pwd).trim() !== '') {
    params.pwd = String(pwd).trim();
  }
  params.uname = String(displayName || '').trim();

  var orderedKeys = [];
  if (params.pwd !== undefined) orderedKeys.push('pwd');
  if (params.uname !== undefined) orderedKeys.push('uname');
  Object.keys(params).forEach(function (k) {
    if (orderedKeys.indexOf(k) === -1) orderedKeys.push(k);
  });

  var queryString = orderedKeys
    .map(function (k) {
      var encodedVal = encodeURIComponent(params[k]).replace(/%20/g, '+');
      return encodeURIComponent(k) + '=' + encodedVal;
    })
    .join('&');

  return pathPart + (queryString ? '?' + queryString : '') + '#success';
}

function validateWhatsAppStrict_(raw) {
  if (raw === undefined || raw === null) {
    throw new Error('Nomor WhatsApp wajib diisi.');
  }
  var str = String(raw);
  if (/[^0-9]/.test(str)) {
    throw new Error(
      'Nomor WhatsApp hanya boleh berisi angka 628... tanpa spasi, tanda +, atau simbol.'
    );
  }
  if (!/^628\d{7,13}$/.test(str)) {
    throw new Error(
      'Nomor WhatsApp wajib diawali 628 dengan panjang 10 sampai 16 angka (contoh: 6281234567890).'
    );
  }
  return str;
}

function cleanStoredWa_(val) {
  if (val === undefined || val === null) return '';
  return String(val).replace(/^'+/, '').replace(/\D/g, '');
}

function sanitizeForSheet_(value, forcePlainText) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'number' && !forcePlainText) return value;
  var str = String(value);
  if (forcePlainText) {
    return str.replace(/^'+/, '');
  }
  if (/^[=+\-@\t\r]/.test(str)) {
    return "'" + str;
  }
  return str;
}

function assertAdminCode_(code) {
  var settings = getSettingsMap_();
  var expected = String(settings.admin_access_code || '').trim();
  if (!expected || String(code || '').trim() !== expected) {
    throw new Error('Kode masuk admin tidak cocok atau sesi telah berakhir.');
  }
}

function getSpreadsheet_() {
  if (SPREADSHEET_ID && String(SPREADSHEET_ID).trim() !== '') {
    return SpreadsheetApp.openById(String(SPREADSHEET_ID).trim());
  }
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw new Error('Lembar data belum terhubung.');
  }
  return ss;
}

function getSheetOrThrow_(name) {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    throw new Error('Tab "' + name + '" belum dibuat. Jalankan setupDatabase() terlebih dahulu.');
  }
  return sheet;
}

function getHeaderMap_(sheet) {
  var lastCol = sheet.getLastColumn();
  if (lastCol === 0) return {};
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var map = {};
  headers.forEach(function (h, idx) {
    var key = String(h || '').trim();
    if (key) map[key] = idx;
  });
  return map;
}

function ensureHeadersExist_(sheet, requiredHeaders) {
  var headerMap = getHeaderMap_(sheet);
  var lastCol = sheet.getLastColumn();
  requiredHeaders.forEach(function (h) {
    if (!headerMap.hasOwnProperty(h)) {
      lastCol += 1;
      sheet.getRange(1, lastCol).setValue(h);
      styleHeaderRow_(sheet, lastCol);
    }
  });
}

function styleHeaderRow_(sheet, colCount) {
  var headerRange = sheet.getRange(1, 1, 1, colCount);
  headerRange
    .setFontWeight('bold')
    .setBackground('#0F172A')
    .setFontColor('#FFFFFF')
    .setVerticalAlignment('middle');
  sheet.setFrozenRows(1);
}

function getSheetObjects_(sheet) {
  return getSheetObjectsWithRowIndex_(sheet).map(function (item) {
    return item.data;
  });
}

function getSheetObjectsWithRowIndex_(sheet) {
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow <= 1 || lastCol === 0) return [];

  var values = sheet.getRange(1, 1, lastRow, lastCol).getDisplayValues();
  var headers = values[0].map(function (h) {
    return String(h || '').trim();
  });

  var results = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var isEmpty = row.every(function (cell) {
      return String(cell || '').trim() === '';
    });
    if (isEmpty) continue;

    var obj = {};
    for (var c = 0; c < headers.length; c++) {
      if (headers[c]) {
        obj[headers[c]] = row[c];
      }
    }
    results.push({ rowIndex: r + 1, data: obj });
  }
  return results;
}

function appendObjectRow_(sheet, obj, plainTextHeaders) {
  var headerMap = getHeaderMap_(sheet);
  var headers = Object.keys(headerMap);
  var colCount = sheet.getLastColumn();
  var rowValues = new Array(colCount).fill('');

  headers.forEach(function (h) {
    var idx = headerMap[h];
    var isPlain = plainTextHeaders.indexOf(h) !== -1;
    if (obj.hasOwnProperty(h)) {
      rowValues[idx] = sanitizeForSheet_(obj[h], isPlain);
    }
  });

  var targetRow = sheet.getLastRow() + 1;
  plainTextHeaders.forEach(function (h) {
    if (headerMap.hasOwnProperty(h)) {
      sheet.getRange(targetRow, headerMap[h] + 1).setNumberFormat('@');
    }
  });
  sheet.getRange(targetRow, 1, 1, colCount).setValues([rowValues]);
}

function appendBatchObjectRows_(sheet, objArray, plainTextHeaders) {
  if (!objArray || objArray.length === 0) return;
  var headerMap = getHeaderMap_(sheet);
  var headers = Object.keys(headerMap);
  var colCount = sheet.getLastColumn();

  var matrix = objArray.map(function (obj) {
    var rowValues = new Array(colCount).fill('');
    headers.forEach(function (h) {
      var idx = headerMap[h];
      var isPlain = plainTextHeaders.indexOf(h) !== -1;
      if (obj.hasOwnProperty(h)) {
        rowValues[idx] = sanitizeForSheet_(obj[h], isPlain);
      }
    });
    return rowValues;
  });

  var startRow = sheet.getLastRow() + 1;
  plainTextHeaders.forEach(function (h) {
    if (headerMap.hasOwnProperty(h)) {
      sheet.getRange(startRow, headerMap[h] + 1, matrix.length, 1).setNumberFormat('@');
    }
  });
  sheet.getRange(startRow, 1, matrix.length, colCount).setValues(matrix);
}

function updateObjectRow_(sheet, rowIndex, obj, plainTextHeaders) {
  var headerMap = getHeaderMap_(sheet);
  var colCount = sheet.getLastColumn();
  var currentValues = sheet.getRange(rowIndex, 1, 1, colCount).getValues()[0];

  Object.keys(headerMap).forEach(function (h) {
    if (obj.hasOwnProperty(h)) {
      var idx = headerMap[h];
      var isPlain = plainTextHeaders.indexOf(h) !== -1;
      if (isPlain) {
        sheet.getRange(rowIndex, idx + 1).setNumberFormat('@');
      }
      currentValues[idx] = sanitizeForSheet_(obj[h], isPlain);
    }
  });

  sheet.getRange(rowIndex, 1, 1, colCount).setValues([currentValues]);
}

function deleteRowsWhere_(sheet, headerName, matchValue) {
  var rows = getSheetObjectsWithRowIndex_(sheet);
  for (var i = rows.length - 1; i >= 0; i--) {
    if (String(rows[i].data[headerName] || '') === String(matchValue)) {
      sheet.deleteRow(rows[i].rowIndex);
    }
  }
}

function getSettingsMap_() {
  var sheet = getSheetOrThrow_(SHEET_NAMES.SETTINGS);
  var rows = getSheetObjects_(sheet);
  var map = {};
  rows.forEach(function (r) {
    if (r.setting_key) {
      map[String(r.setting_key).trim()] = String(r.setting_value || '').replace(/^'+/, '').trim();
    }
  });
  return map;
}

function safeJsonParse_(str, fallback) {
  try {
    if (!str || String(str).trim() === '') return fallback;
    return JSON.parse(String(str));
  } catch (e) {
    return fallback;
  }
}

function getNowIso_() {
  return Utilities.formatDate(new Date(), 'Asia/Makassar', "yyyy-MM-dd'T'HH:mm:ssXXX");
}

function generateId_(prefix) {
  return prefix + '-' + new Date().getTime() + '-' + Math.floor(100 + Math.random() * 900);
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}
