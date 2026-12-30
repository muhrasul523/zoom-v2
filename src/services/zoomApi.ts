import type {
  AdminBootstrapResult,
  AppPublicSettings,
  BulkImportParticipantsResult,
  JoinHistoryRecord,
  LookupParticipantResult,
  ParticipantRecord,
  PublicBootstrapResult,
  RegistrationRecord,
  SubmitRegistrationResult,
  ZoomEventSchema,
} from '../types/zoom';
import { localSandbox } from './localSandbox';

const GAS_URL_STORAGE_KEY = 'ruangzoom_gas_url';
const ADMIN_SESSION_KEY = 'ruangzoom_admin_session';
const PUBLIC_CACHE_KEY = 'ruangzoom_cache_public_v2';
const ADMIN_CACHE_KEY = 'ruangzoom_cache_admin_v2';

// Penyimpanan sementara pencarian WA di memori agar perpindahan ke Langkah 2 langsung terbuka tanpa tunggu
const lookupPromiseCache = new Map<string, Promise<LookupParticipantResult>>();
const lookupValueCache = new Map<string, LookupParticipantResult>();

export interface AdminSession {
  adminCode: string;
  loggedInAt: string;
}

export function getGasWebAppUrl(): string {
  try {
    const override = localStorage.getItem(GAS_URL_STORAGE_KEY);
    if (override && override.trim()) return override.trim();
  } catch {
    // abaikan jika penyimpanan peramban dibatasi
  }
  const envUrl = import.meta.env.VITE_GAS_WEB_APP_URL || import.meta.env.VITE_GAS_WEBAPP_URL;
  return typeof envUrl === 'string' ? envUrl.trim() : '';
}

export function setGasWebAppUrl(url: string): void {
  const clean = url.trim();
  if (!clean) {
    localStorage.removeItem(GAS_URL_STORAGE_KEY);
  } else {
    localStorage.setItem(GAS_URL_STORAGE_KEY, clean);
  }
  clearRuntimeCaches();
}

export function clearRuntimeCaches(): void {
  lookupPromiseCache.clear();
  lookupValueCache.clear();
  try {
    localStorage.removeItem(PUBLIC_CACHE_KEY);
    localStorage.removeItem(ADMIN_CACHE_KEY);
  } catch {
    // abaikan
  }
}

export function isLiveBackendConfigured(): boolean {
  const url = getGasWebAppUrl();
  return /^https?:\/\/.+/i.test(url);
}

export function getSavedAdminSession(): AdminSession | null {
  try {
    const raw = localStorage.getItem(ADMIN_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AdminSession;
    return parsed && parsed.adminCode ? parsed : null;
  } catch {
    return null;
  }
}

export function saveAdminSession(adminCode: string): void {
  const session: AdminSession = {
    adminCode,
    loggedInAt: new Date().toISOString(),
  };
  localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(session));
}

export function clearAdminSession(): void {
  localStorage.removeItem(ADMIN_SESSION_KEY);
}

export function getCachedPublicBootstrap(): PublicBootstrapResult | null {
  try {
    if (!isLiveBackendConfigured()) {
      return localSandbox.getPublicBootstrap('');
    }
    const raw = localStorage.getItem(PUBLIC_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PublicBootstrapResult;
    return parsed && Array.isArray(parsed.events) ? parsed : null;
  } catch {
    return null;
  }
}

export function setCachedPublicBootstrap(data: PublicBootstrapResult): void {
  try {
    localStorage.setItem(PUBLIC_CACHE_KEY, JSON.stringify(data));
  } catch {
    // abaikan
  }
}

export function getCachedAdminBootstrap(): AdminBootstrapResult | null {
  try {
    if (!isLiveBackendConfigured()) {
      return localSandbox.getAdminBootstrap();
    }
    const raw = localStorage.getItem(ADMIN_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AdminBootstrapResult;
    return parsed && Array.isArray(parsed.events) ? parsed : null;
  } catch {
    return null;
  }
}

export function setCachedAdminBootstrap(data: AdminBootstrapResult): void {
  try {
    localStorage.setItem(ADMIN_CACHE_KEY, JSON.stringify(data));
  } catch {
    // abaikan
  }
}

interface FlatApiBase {
  ok: boolean;
  error?: string | null;
}

async function gasGet<T extends FlatApiBase>(params: Record<string, string>): Promise<T> {
  const baseUrl = getGasWebAppUrl();
  const url = new URL(baseUrl);
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      url.searchParams.set(k, v);
    }
  });

  let res: Response;
  try {
    res = await fetch(url.toString(), {
      method: 'GET',
      redirect: 'follow',
    });
  } catch {
    throw new Error('Belum dapat terhubung. Pastikan internet Anda aktif lalu coba lagi.');
  }

  if (!res.ok) {
    throw new Error('Koneksi sedang sibuk. Silakan coba beberapa saat lagi.');
  }

  const data = (await res.json()) as T;
  if (!data.ok) {
    throw new Error(data.error || 'Data belum dapat diambil saat ini. Silakan coba lagi.');
  }
  return data;
}

/**
 * Mengirim data dengan text/plain agar lancar di peramban tanpa hambatan izin.
 */
async function gasPost<T extends FlatApiBase>(payload: Record<string, unknown>): Promise<T> {
  const baseUrl = getGasWebAppUrl();
  let res: Response;
  try {
    res = await fetch(baseUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error('Belum dapat mengirim data. Pastikan internet Anda aktif lalu coba lagi.');
  }

  if (!res.ok) {
    throw new Error('Koneksi sedang sibuk. Silakan coba beberapa saat lagi.');
  }

  const data = (await res.json()) as T;
  if (!data.ok) {
    throw new Error(data.error || 'Permintaan belum dapat diproses saat ini. Silakan coba lagi.');
  }
  return data;
}

function makeLookupCacheKey(waNumber: string, eventId: string): string {
  return `${eventId}::${waNumber}`;
}

export const zoomApi = {
  async testConnection(
    targetUrl: string
  ): Promise<{ ok: boolean; service?: string; app_title?: string; organization_name?: string }> {
    let url: URL;
    try {
      url = new URL(targetUrl.trim());
    } catch {
      throw new Error('Format tautan belum tepat. Pastikan diawali https://');
    }
    url.searchParams.set('action', 'ping');

    let res: Response;
    try {
      res = await fetch(url.toString(), { method: 'GET', redirect: 'follow' });
    } catch {
      throw new Error('Tautan belum dapat dihubungi. Periksa kembali tautan dan internet Anda.');
    }
    if (!res.ok) {
      throw new Error('Tautan belum merespons dengan benar. Pastikan alamat tautan sudah tepat.');
    }
    const data = (await res.json()) as {
      ok: boolean;
      service?: string;
      app_title?: string;
      organization_name?: string;
      error?: string;
    };
    if (!data.ok) {
      throw new Error(data.error || 'Tautan belum aktif. Periksa kembali pengaturannya.');
    }
    return data;
  },

  async getPublicBootstrap(requestedEventId = ''): Promise<PublicBootstrapResult> {
    if (!isLiveBackendConfigured()) {
      return localSandbox.getPublicBootstrap(requestedEventId);
    }
    const res = await gasGet<PublicBootstrapResult>({
      action: 'getPublicBootstrap',
      event_id: requestedEventId,
    });
    setCachedPublicBootstrap(res);
    return res;
  },

  getInstantLookupResult(waNumber: string, eventId: string): LookupParticipantResult | null {
    return lookupValueCache.get(makeLookupCacheKey(waNumber, eventId)) || null;
  },

  prefetchLookupParticipant(waNumber: string, eventId: string): void {
    const key = makeLookupCacheKey(waNumber, eventId);
    if (lookupValueCache.has(key) || lookupPromiseCache.has(key)) return;

    const promise = this.lookupParticipant(waNumber, eventId)
      .then((res) => {
        lookupValueCache.set(key, res);
        return res;
      })
      .catch((err) => {
        lookupPromiseCache.delete(key);
        throw err;
      });

    lookupPromiseCache.set(key, promise);
  },

  async lookupParticipant(
    waNumber: string,
    eventId: string
  ): Promise<LookupParticipantResult> {
    const key = makeLookupCacheKey(waNumber, eventId);
    const cachedVal = lookupValueCache.get(key);
    if (cachedVal) return cachedVal;

    const inFlight = lookupPromiseCache.get(key);
    if (inFlight) return inFlight;

    const promise = (async () => {
      const result = !isLiveBackendConfigured()
        ? localSandbox.lookupParticipant(waNumber, eventId)
        : await gasGet<LookupParticipantResult>({
            action: 'lookupParticipant',
            wa_number: waNumber,
            event_id: eventId,
          });
      lookupValueCache.set(key, result);
      return result;
    })();

    lookupPromiseCache.set(key, promise);
    try {
      return await promise;
    } finally {
      lookupPromiseCache.delete(key);
    }
  },

  invalidateLookupForWa(waNumber: string): void {
    for (const key of Array.from(lookupValueCache.keys())) {
      if (key.endsWith(`::${waNumber}`)) {
        lookupValueCache.delete(key);
      }
    }
    for (const key of Array.from(lookupPromiseCache.keys())) {
      if (key.endsWith(`::${waNumber}`)) {
        lookupPromiseCache.delete(key);
      }
    }
  },

  async submitRegistration(payload: {
    event_id: string;
    wa_number: string;
    answers: Record<string, string>;
  }): Promise<SubmitRegistrationResult> {
    this.invalidateLookupForWa(payload.wa_number);
    if (!isLiveBackendConfigured()) {
      return localSandbox.submitRegistration(payload);
    }
    return gasPost<SubmitRegistrationResult>({
      action: 'submitRegistration',
      ...payload,
    });
  },

  async verifyAdmin(
    accessCode: string
  ): Promise<{ ok: boolean; verified: boolean; organization_name?: string }> {
    if (!isLiveBackendConfigured()) {
      return localSandbox.verifyAdmin(accessCode);
    }
    return gasPost<{ ok: boolean; verified: boolean; organization_name?: string }>({
      action: 'verifyAdmin',
      access_code: accessCode,
    });
  },

  async getAdminBootstrap(adminCode: string): Promise<AdminBootstrapResult> {
    if (!isLiveBackendConfigured()) {
      localSandbox.verifyAdmin(adminCode);
      return localSandbox.getAdminBootstrap();
    }
    const res = await gasGet<AdminBootstrapResult>({
      action: 'adminBootstrap',
      admin_code: adminCode,
    });
    setCachedAdminBootstrap(res);
    return res;
  },

  async saveEvent(adminCode: string, event: ZoomEventSchema): Promise<ZoomEventSchema> {
    if (!isLiveBackendConfigured()) {
      localSandbox.verifyAdmin(adminCode);
      return localSandbox.saveEvent(event);
    }
    const res = await gasPost<{ ok: boolean; event: ZoomEventSchema }>({
      action: 'saveEvent',
      admin_code: adminCode,
      event: {
        event_id: event.event_id,
        title: event.title,
        description: event.description,
        schedule_text: event.schedule_text,
        zoom_base_url: event.zoom_base_url,
        zoom_pwd: event.zoom_pwd,
        rename_template: event.rename_template,
        is_active: event.is_active,
      },
      fields: event.fields,
      dependent_options: event.dependent_options,
    });
    return res.event;
  },

  async toggleEventStatus(adminCode: string, eventId: string, isActive: boolean): Promise<void> {
    if (!isLiveBackendConfigured()) {
      localSandbox.verifyAdmin(adminCode);
      localSandbox.toggleEventStatus(eventId, isActive);
      return;
    }
    await gasPost<{ ok: boolean }>({
      action: 'toggleEventStatus',
      admin_code: adminCode,
      event_id: eventId,
      is_active: isActive,
    });
  },

  async deleteEvent(adminCode: string, eventId: string): Promise<void> {
    if (!isLiveBackendConfigured()) {
      localSandbox.verifyAdmin(adminCode);
      localSandbox.deleteEvent(eventId);
      return;
    }
    await gasPost<{ ok: boolean }>({
      action: 'deleteEvent',
      admin_code: adminCode,
      event_id: eventId,
    });
  },

  async getParticipants(adminCode: string): Promise<ParticipantRecord[]> {
    if (!isLiveBackendConfigured()) {
      localSandbox.verifyAdmin(adminCode);
      return localSandbox.getParticipants();
    }
    const res = await gasGet<{ ok: boolean; participants: ParticipantRecord[] }>({
      action: 'participants',
      admin_code: adminCode,
    });
    return res.participants || [];
  },

  async saveParticipant(
    adminCode: string,
    participant: Omit<ParticipantRecord, 'created_at' | 'updated_at'>
  ): Promise<ParticipantRecord> {
    this.invalidateLookupForWa(participant.wa_number);
    if (!isLiveBackendConfigured()) {
      localSandbox.verifyAdmin(adminCode);
      return localSandbox.saveParticipant(participant);
    }
    const res = await gasPost<{ ok: boolean; participant: ParticipantRecord }>({
      action: 'saveParticipant',
      admin_code: adminCode,
      participant,
    });
    return res.participant;
  },

  async bulkSaveParticipants(
    adminCode: string,
    participants: Array<Omit<ParticipantRecord, 'created_at' | 'updated_at'>>
  ): Promise<BulkImportParticipantsResult> {
    lookupValueCache.clear();
    lookupPromiseCache.clear();
    if (!isLiveBackendConfigured()) {
      localSandbox.verifyAdmin(adminCode);
      return localSandbox.bulkSaveParticipants(participants);
    }
    return gasPost<BulkImportParticipantsResult>({
      action: 'bulkSaveParticipants',
      admin_code: adminCode,
      participants,
    });
  },

  async deleteParticipant(adminCode: string, waNumber: string): Promise<void> {
    this.invalidateLookupForWa(waNumber);
    if (!isLiveBackendConfigured()) {
      localSandbox.verifyAdmin(adminCode);
      localSandbox.deleteParticipant(waNumber);
      return;
    }
    await gasPost<{ ok: boolean }>({
      action: 'deleteParticipant',
      admin_code: adminCode,
      wa_number: waNumber,
    });
  },

  async getRegistrations(adminCode: string, eventId = ''): Promise<RegistrationRecord[]> {
    if (!isLiveBackendConfigured()) {
      localSandbox.verifyAdmin(adminCode);
      return localSandbox.getRegistrations(eventId);
    }
    const res = await gasGet<{ ok: boolean; registrations: RegistrationRecord[] }>({
      action: 'registrations',
      admin_code: adminCode,
      event_id: eventId,
    });
    return res.registrations || [];
  },

  async getHistory(adminCode: string, eventId = ''): Promise<JoinHistoryRecord[]> {
    if (!isLiveBackendConfigured()) {
      localSandbox.verifyAdmin(adminCode);
      return localSandbox.getHistory(eventId);
    }
    const res = await gasGet<{ ok: boolean; history: JoinHistoryRecord[] }>({
      action: 'history',
      admin_code: adminCode,
      event_id: eventId,
    });
    return res.history || [];
  },

  async updateSettings(
    adminCode: string,
    settings: { app_title?: string; organization_name?: string; admin_access_code?: string }
  ): Promise<AppPublicSettings> {
    if (!isLiveBackendConfigured()) {
      localSandbox.verifyAdmin(adminCode);
      return localSandbox.updateSettings(settings);
    }
    const res = await gasPost<{ ok: boolean; settings?: AppPublicSettings }>({
      action: 'updateSettings',
      admin_code: adminCode,
      settings,
    });
    return (
      res.settings || {
        app_title: settings.app_title || 'RuangZoom',
        organization_name: settings.organization_name || 'Sekretariat Nasional',
      }
    );
  },
};
