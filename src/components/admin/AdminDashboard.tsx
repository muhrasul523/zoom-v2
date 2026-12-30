import React from 'react';
import { ClipboardList, Layers, Settings, Users } from 'lucide-react';
import type {
  AppPublicSettings,
  JoinHistoryRecord,
  ParticipantRecord,
  RegistrationRecord,
  ZoomEventSchema,
} from '../../types/zoom';
import { FormBuilderTab } from './FormBuilderTab';
import { ParticipantsTab } from './ParticipantsTab';
import { RecapHistoryTab } from './RecapHistoryTab';
import { SettingsTab } from './SettingsTab';

interface AdminDashboardProps {
  adminCode: string;
  events: ZoomEventSchema[];
  participants: ParticipantRecord[];
  registrations: RegistrationRecord[];
  history: JoinHistoryRecord[];
  publicSettings: AppPublicSettings;
  onRefreshAll: () => Promise<void>;
  onSettingsUpdated: (settings: AppPublicSettings, nextAdminCode?: string) => void;
  onConnectionChanged: () => Promise<void>;
}

type AdminTab = 'builder' | 'participants' | 'recap' | 'settings';

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  adminCode,
  events,
  participants,
  registrations,
  history,
  publicSettings,
  onRefreshAll,
  onSettingsUpdated,
  onConnectionChanged,
}) => {
  const [activeTab, setActiveTab] = React.useState<AdminTab>('builder');

  const tabs: Array<{ id: AdminTab; label: string; icon: React.ReactNode }> = [
    { id: 'builder', label: 'Form Builder', icon: <Layers className="w-4 h-4 shrink-0" /> },
    { id: 'participants', label: 'Kelola Peserta', icon: <Users className="w-4 h-4 shrink-0" /> },
    { id: 'recap', label: 'Rekap & History', icon: <ClipboardList className="w-4 h-4 shrink-0" /> },
    { id: 'settings', label: 'Pengaturan', icon: <Settings className="w-4 h-4 shrink-0" /> },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-0.5">
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-50">
            Panel Manajemen Zoom
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Kelola agenda dinamis, daftar master peserta, rekap pendaftar, dan integrasi Google Sheets.
          </p>
        </div>

        <nav
          aria-label="Menu Admin"
          className="flex items-center gap-1 p-1 rounded-xl bg-white/70 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 overflow-x-auto"
        >
          {tabs.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <section className="glass-surface rounded-2xl p-5 sm:p-7">
        {activeTab === 'builder' && (
          <FormBuilderTab
            adminCode={adminCode}
            events={events}
            registrations={registrations}
            onRefreshAll={onRefreshAll}
          />
        )}
        {activeTab === 'participants' && (
          <ParticipantsTab
            adminCode={adminCode}
            initialParticipants={participants}
            onChanged={onRefreshAll}
          />
        )}
        {activeTab === 'recap' && (
          <RecapHistoryTab
            adminCode={adminCode}
            events={events}
            initialRegistrations={registrations}
            initialHistory={history}
          />
        )}
        {activeTab === 'settings' && (
          <SettingsTab
            adminCode={adminCode}
            publicSettings={publicSettings}
            onSettingsUpdated={onSettingsUpdated}
            onConnectionChanged={onConnectionChanged}
          />
        )}
      </section>
    </div>
  );
};
