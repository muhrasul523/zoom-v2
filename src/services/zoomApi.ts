import type {
  AdminBootstrapResult,
  AppPublicSettings,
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

export interface AdminSession {
  adminCode: string;
  loggedInAt: string;
}

export function getGasWebAppUrl(): string {
  try {
    const override = localStorage.getItem(GAS_URL_STORAGE_KEY);
    if (override && override.trim()) return override.trim();
  } catch {
    // ignore storage errors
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

  const res = await fetch(url.toString(), {
    method: 'GET',
    redirect: 'follow',
  });

  if (!res.ok) {
    throw new Error(`Gagal menghubungi server Apps Script (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as T;
  if (!data.ok) {
    throw new Error(data.error || 'Terjadi kesalahan saat memuat data dari Google Sheets.');
  }
  return data;
}

/**
 * Menggunakan Content-Type: text/plain;charset=utf-8 agar Google Apps Script Web App
 * tidak terblokir CORS preflight OPTIONS.
 */
async function gasPost<T extends FlatApiBase>(payload: Record<string, unknown>): Promise<T> {
  const baseUrl = getGasWebAppUrl();
  const res = await fetch(baseUrl, {
    method: 'POST',
    redirect: 'follow',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    throw new Error(`Gagal mengirim data ke Apps Script (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as T;
  if (!data.ok) {
    throw new Error(data.error || 'Operasi ke Google Sheets gagal diproses.');
  }
  return data;
}

export const zoomApi = {
  async testConnection(
    targetUrl: string
  ): Promise<{ ok: boolean; service?: string; app_title?: string; organization_name?: string }> {
    const url = new URL(targetUrl.trim());
    url.searchParams.set('action', 'ping');
    const res = await fetch(url.toString(), { method: 'GET', redirect: 'follow' });
    if (!res.ok) {
      throw new Error(`Respon server tidak valid (HTTP ${res.status}).`);
    }
    const data = (await res.json()) as {
      ok: boolean;
      service?: string;
      app_title?: string;
      organization_name?: string;
      error?: string;
    };
    if (!data.ok) {
      throw new Error(data.error || 'Gagal terhubung ke Google Apps Script.');
    }
    return data;
  },

  async getPublicBootstrap(requestedEventId = ''): Promise<PublicBootstrapResult> {
    if (!isLiveBackendConfigured()) {
      return localSandbox.getPublicBootstrap(requestedEventId);
    }
    return gasGet<PublicBootstrapResult>({
      action: 'getPublicBootstrap',
      event_id: requestedEventId,
    });
  },

  async lookupParticipant(
    waNumber: string,
    eventId: string
  ): Promise<LookupParticipantResult> {
    if (!isLiveBackendConfigured()) {
      return localSandbox.lookupParticipant(waNumber, eventId);
    }
    return gasGet<LookupParticipantResult>({
      action: 'lookupParticipant',
      wa_number: waNumber,
      event_id: eventId,
    });
  },

  async submitRegistration(payload: {
    event_id: string;
    wa_number: string;
    answers: Record<string, string>;
  }): Promise<SubmitRegistrationResult> {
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
    return gasGet<AdminBootstrapResult>({
      action: 'adminBootstrap',
      admin_code: adminCode,
    });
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

  async deleteParticipant(adminCode: string, waNumber: string): Promise<void> {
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
