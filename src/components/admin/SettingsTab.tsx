import React from 'react';
import { CheckCircle2, Link2, Save, Shield } from 'lucide-react';
import type { AppPublicSettings } from '../../types/zoom';
import {
  getGasWebAppUrl,
  isLiveBackendConfigured,
  saveAdminSession,
  setGasWebAppUrl,
  zoomApi,
} from '../../services/zoomApi';
import { DotsWaveLoader, SignalSyncLoader } from '../ui/LoadingEffects';

interface SettingsTabProps {
  adminCode: string;
  publicSettings: AppPublicSettings;
  onSettingsUpdated: (settings: AppPublicSettings, nextAdminCode?: string) => void;
  onConnectionChanged: () => Promise<void>;
}

export const SettingsTab: React.FC<SettingsTabProps> = ({
  adminCode,
  publicSettings,
  onSettingsUpdated,
  onConnectionChanged,
}) => {
  const [gasUrl, setGasUrl] = React.useState(getGasWebAppUrl());
  const [testing, setTesting] = React.useState(false);
  const [connFeedback, setConnFeedback] = React.useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [appTitle, setAppTitle] = React.useState(publicSettings.app_title);
  const [organizationName, setOrganizationName] = React.useState(
    publicSettings.organization_name
  );
  const [newAdminCode, setNewAdminCode] = React.useState('');
  const [savingSettings, setSavingSettings] = React.useState(false);
  const [settingsFeedback, setSettingsFeedback] = React.useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  React.useEffect(() => {
    setAppTitle(publicSettings.app_title);
    setOrganizationName(publicSettings.organization_name);
  }, [publicSettings]);

  const handleTestAndSaveUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setConnFeedback(null);
    const trimmed = gasUrl.trim();

    if (!trimmed) {
      setGasWebAppUrl('');
      await onConnectionChanged();
      setConnFeedback({
        type: 'success',
        text: 'Tautan dikosongkan. Data sementara disimpan di perangkat ini saja.',
      });
      return;
    }

    setTesting(true);
    try {
      const ping = await zoomApi.testConnection(trimmed);
      setGasWebAppUrl(trimmed);
      await onConnectionChanged();
      setConnFeedback({
        type: 'success',
        text: `Berhasil terhubung (${ping.app_title || 'RuangZoom'}).`,
      });
    } catch (err) {
      setConnFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Belum dapat terhubung ke tautan tersebut.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsFeedback(null);
    try {
      const updated = await zoomApi.updateSettings(adminCode, {
        app_title: appTitle,
        organization_name: organizationName,
        admin_access_code: newAdminCode.trim() || undefined,
      });

      if (newAdminCode.trim()) {
        saveAdminSession(newAdminCode.trim());
        onSettingsUpdated(updated, newAdminCode.trim());
        setNewAdminCode('');
      } else {
        onSettingsUpdated(updated);
      }

      setSettingsFeedback({
        type: 'success',
        text: 'Pengaturan berhasil disimpan.',
      });
    } catch (err) {
      setSettingsFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Belum dapat menyimpan pengaturan.',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="space-y-8 max-w-3xl">
      {/* Bagian 1: Identitas Halaman & Kode Masuk */}
      <form onSubmit={handleSaveGeneral} className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 inline-flex items-center gap-2">
            <Shield className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
            <span>Identitas Halaman &amp; Kode Masuk Admin</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Atur nama portal, nama panitia atau lembaga, dan kode masuk pengelola.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Nama Portal
            </label>
            <input
              type="text"
              required
              value={appTitle}
              onChange={(e) => setAppTitle(e.target.value)}
              className="glass-input w-full h-10 px-3.5 rounded-xl text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Nama Panitia / Lembaga
            </label>
            <input
              type="text"
              value={organizationName}
              onChange={(e) => setOrganizationName(e.target.value)}
              className="glass-input w-full h-10 px-3.5 rounded-xl text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Ubah Kode Masuk Admin (kosongkan jika tidak ingin mengganti)
            </label>
            <input
              type="password"
              value={newAdminCode}
              onChange={(e) => setNewAdminCode(e.target.value)}
              placeholder="Minimal 4 huruf atau angka..."
              className="glass-input w-full h-10 px-3.5 rounded-xl text-sm font-mono-tabular text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        {settingsFeedback && (
          <div
            className={`p-3 rounded-xl text-xs font-medium border ${
              settingsFeedback.type === 'error'
                ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300'
                : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {settingsFeedback.text}
          </div>
        )}

        <div>
          <button
            type="submit"
            disabled={savingSettings}
            className="btn-liquid btn-liquid-dark inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold disabled:opacity-60 whitespace-nowrap"
          >
            {savingSettings ? <DotsWaveLoader /> : <Save className="w-3.5 h-3.5 shrink-0" />}
            <span>{savingSettings ? 'Menyimpan' : 'Simpan Pengaturan'}</span>
          </button>
        </div>
      </form>

      {/* Bagian 2: Tautan Penghubung Penyimpanan Daring */}
      <form
        onSubmit={handleTestAndSaveUrl}
        className="pt-6 border-t border-slate-200 dark:border-slate-800 space-y-4"
      >
        <div className="space-y-1">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 inline-flex items-center gap-2">
            <Link2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
            <span>Tautan Penyimpanan Data Daring</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Tempel tautan penyimpanan daring yang sudah disiapkan agar seluruh agenda, daftar peserta, dan rekap kehadiran tersimpan bersama secara online.
          </p>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <label
              htmlFor="gas-url-input"
              className="font-semibold text-slate-700 dark:text-slate-200"
            >
              Alamat Tautan Penyimpanan
            </label>
            <span className="text-slate-500 dark:text-slate-400">
              {isLiveBackendConfigured() ? 'Terhubung Daring' : 'Penyimpanan Perangkat Ini'}
            </span>
          </div>
          <input
            id="gas-url-input"
            type="url"
            value={gasUrl}
            onChange={(e) => setGasUrl(e.target.value)}
            placeholder="https://..."
            className="glass-input w-full h-10 px-3.5 rounded-xl text-xs font-mono-tabular text-slate-900 dark:text-slate-100"
          />
        </div>

        {connFeedback && (
          <div
            className={`p-3 rounded-xl text-xs font-medium border flex items-center gap-2 ${
              connFeedback.type === 'error'
                ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300'
                : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {connFeedback.type === 'success' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
            <span>{connFeedback.text}</span>
          </div>
        )}

        <div className="flex items-center gap-2.5">
          <button
            type="submit"
            disabled={testing}
            className="btn-liquid btn-liquid-primary inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold disabled:opacity-65 whitespace-nowrap"
          >
            {testing ? <SignalSyncLoader /> : null}
            <span>{testing ? 'Menghubungkan' : 'Uji & Simpan Tautan'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
