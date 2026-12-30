import React from 'react';
import {
  ArrowLeft,
  ClipboardList,
  Layers,
  LogOut,
  Menu,
  Settings,
  Users,
  X,
} from 'lucide-react';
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
  onSwitchToPublic: () => void;
  onLogoutAdmin: () => void;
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
  onSwitchToPublic,
  onLogoutAdmin,
}) => {
  const [activeTab, setActiveTab] = React.useState<AdminTab>('builder');
  const [mobileSidebarOpen, setMobileSidebarOpen] = React.useState(false);
  const [pendingImportTarget, setPendingImportTarget] = React.useState<{
    eventId: string;
    nonce: number;
  } | null>(null);
  const [pendingRecapTarget, setPendingRecapTarget] = React.useState<{
    eventId: string;
    nonce: number;
  } | null>(null);

  const handleOpenImportForEvent = (eventId: string) => {
    setPendingImportTarget({ eventId, nonce: Date.now() });
    setActiveTab('participants');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenRecapForEvent = (eventId: string) => {
    setPendingRecapTarget({ eventId, nonce: Date.now() });
    setActiveTab('recap');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const menuItems: Array<{
    id: AdminTab;
    label: string;
    subtitle: string;
    icon: React.ReactNode;
    count?: number;
  }> = [
    {
      id: 'builder',
      label: 'Agenda & Formulir',
      subtitle: 'Atur jadwal & pertanyaan',
      icon: <Layers className="w-4 h-4 shrink-0" />,
      count: events.length,
    },
    {
      id: 'participants',
      label: 'Daftar Peserta',
      subtitle: 'Kelola & impor Excel',
      icon: <Users className="w-4 h-4 shrink-0" />,
      count: participants.length,
    },
    {
      id: 'recap',
      label: 'Rekap & Riwayat',
      subtitle: 'Kehadiran & unduh Excel',
      icon: <ClipboardList className="w-4 h-4 shrink-0" />,
      count: registrations.length,
    },
    {
      id: 'settings',
      label: 'Pengaturan',
      subtitle: 'Identitas & kode masuk',
      icon: <Settings className="w-4 h-4 shrink-0" />,
    },
  ];

  const activeMenu = menuItems.find((m) => m.id === activeTab) || menuItems[0];

  const renderSidebarContent = (isMobile = false) => (
    <div className="flex flex-col h-full justify-between gap-6">
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2 px-2">
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-slate-50">Ruang Pengelola</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
              {publicSettings.organization_name || 'Pengelola Zoom'}
            </p>
          </div>
          {isMobile && (
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(false)}
              aria-label="Tutup menu"
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <nav aria-label="Menu Pengelola" className="space-y-1.5">
          {menuItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  if (isMobile) setMobileSidebarOpen(false);
                }}
                className={`btn-liquid w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 text-left ${
                  active
                    ? 'btn-liquid-primary'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100/90 dark:hover:bg-slate-800/80'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  {item.icon}
                  <span className="text-xs font-semibold truncate">{item.label}</span>
                </span>
                {typeof item.count === 'number' && (
                  <span
                    className={`text-[11px] font-mono-tabular font-semibold shrink-0 ${
                      active ? 'text-sky-100' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800 space-y-1.5">
        <button
          type="button"
          onClick={() => {
            if (isMobile) setMobileSidebarOpen(false);
            onSwitchToPublic();
          }}
          className="btn-liquid w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100/90 dark:hover:bg-slate-800/80"
        >
          <ArrowLeft className="w-4 h-4 shrink-0 text-slate-500 dark:text-slate-400" />
          <span>Halaman Peserta</span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (isMobile) setMobileSidebarOpen(false);
            onLogoutAdmin();
          }}
          className="btn-liquid w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Keluar Admin</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="w-full px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
      {/* Bilah Menu Mobile untuk Sidebar */}
      <div className="lg:hidden mb-4 flex items-center justify-between gap-3 glass-surface rounded-2xl px-4 py-3">
        <div className="min-w-0">
          <p className="text-sm font-bold text-slate-900 dark:text-slate-50 truncate">
            {activeMenu.label}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
            {activeMenu.subtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setMobileSidebarOpen(true)}
          className="btn-liquid btn-liquid-subtle inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
        >
          <Menu className="w-4 h-4 shrink-0" />
          <span>Menu</span>
        </button>
      </div>

      {/* Laci Sidebar Mobile */}
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex bg-slate-950/50 backdrop-blur-xs"
          onClick={() => setMobileSidebarOpen(false)}
        >
          <aside
            className="w-72 max-w-[85vw] h-full bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border-r border-slate-200 dark:border-slate-800 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Tata Letak Full-Width: Sidebar Kiri + Konten Utama Penuh */}
      <div className="flex flex-col lg:flex-row items-start gap-6 w-full">
        {/* Sidebar Desktop */}
        <aside className="hidden lg:block w-64 shrink-0 sticky top-22 glass-surface rounded-2xl p-4 min-h-[calc(100vh-7rem)]">
          {renderSidebarContent(false)}
        </aside>

        {/* Area Konten Utama Full Width */}
        <section className="flex-1 min-w-0 w-full glass-surface rounded-2xl p-5 sm:p-7">
          {activeTab === 'builder' && (
            <FormBuilderTab
              adminCode={adminCode}
              events={events}
              registrations={registrations}
              onRefreshAll={onRefreshAll}
              onOpenImportForEvent={handleOpenImportForEvent}
              onOpenRecapForEvent={handleOpenRecapForEvent}
            />
          )}
          {activeTab === 'participants' && (
            <ParticipantsTab
              adminCode={adminCode}
              events={events}
              initialParticipants={participants}
              onChanged={onRefreshAll}
              importTarget={pendingImportTarget}
            />
          )}
          {activeTab === 'recap' && (
            <RecapHistoryTab
              adminCode={adminCode}
              events={events}
              initialRegistrations={registrations}
              initialHistory={history}
              focusTarget={pendingRecapTarget}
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
    </div>
  );
};
