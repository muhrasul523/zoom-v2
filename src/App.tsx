import React from 'react';
import { ArrowLeft, LogOut, Moon, ShieldCheck, Sun } from 'lucide-react';
import type {
  AppPublicSettings,
  JoinHistoryRecord,
  ParticipantRecord,
  RegistrationRecord,
  ZoomEventSchema,
} from './types/zoom';
import {
  clearAdminSession,
  getSavedAdminSession,
  saveAdminSession,
  zoomApi,
} from './services/zoomApi';
import { PublicRegistrationView } from './components/PublicRegistrationView';
import { AdminAccessModal } from './components/AdminAccessModal';
import { AdminDashboard } from './components/admin/AdminDashboard';

type ThemeMode = 'light' | 'dark';

function getInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem('ruangzoom_theme');
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

function getEventIdFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    return (params.get('event') || '').trim();
  } catch {
    return '';
  }
}

export default function App() {
  const [theme, setTheme] = React.useState<ThemeMode>(getInitialTheme);
  const [publicSettings, setPublicSettings] = React.useState<AppPublicSettings>({
    app_title: 'RuangZoom',
    organization_name: 'Sekretariat Nasional',
  });

  const [events, setEvents] = React.useState<ZoomEventSchema[]>([]);
  const [publicWarning, setPublicWarning] = React.useState<string | null>(null);
  const [loadingEvents, setLoadingEvents] = React.useState(true);
  const [selectedEventId, setSelectedEventId] = React.useState<string>(getEventIdFromUrl);

  const [adminEvents, setAdminEvents] = React.useState<ZoomEventSchema[]>([]);
  const [adminParticipants, setAdminParticipants] = React.useState<ParticipantRecord[]>([]);
  const [adminRegistrations, setAdminRegistrations] = React.useState<RegistrationRecord[]>([]);
  const [adminHistory, setAdminHistory] = React.useState<JoinHistoryRecord[]>([]);

  const [adminCode, setAdminCode] = React.useState<string | null>(() => {
    const saved = getSavedAdminSession();
    return saved ? saved.adminCode : null;
  });
  const [viewMode, setViewMode] = React.useState<'public' | 'admin'>('public');
  const [adminModalOpen, setAdminModalOpen] = React.useState(false);

  // Sync dark class on <html>
  React.useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('ruangzoom_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const loadPublicData = React.useCallback(async () => {
    setLoadingEvents(true);
    try {
      const requested = getEventIdFromUrl();
      const boot = await zoomApi.getPublicBootstrap(requested);
      setPublicSettings({
        app_title: boot.app_title || 'RuangZoom',
        organization_name: boot.organization_name || 'Sekretariat Nasional',
      });
      setEvents(boot.events || []);
      setPublicWarning(boot.warning || null);
      setSelectedEventId((prev) => {
        if (prev && boot.events.some((e) => e.event_id === prev)) {
          return prev;
        }
        return boot.selected_event_id || boot.events[0]?.event_id || '';
      });
    } catch {
      // keep existing state cleanly
    } finally {
      setLoadingEvents(false);
    }
  }, []);

  const loadAdminBootstrap = React.useCallback(async (code: string) => {
    try {
      const boot = await zoomApi.getAdminBootstrap(code);
      setAdminEvents(boot.events || []);
      setAdminParticipants(boot.participants || []);
      setAdminRegistrations(boot.registrations || []);
      setAdminHistory(boot.history || []);
      if (boot.settings) {
        setPublicSettings(boot.settings);
      }
    } catch {
      clearAdminSession();
      setAdminCode(null);
      setViewMode('public');
    }
  }, []);

  React.useEffect(() => {
    void loadPublicData();
  }, [loadPublicData]);

  React.useEffect(() => {
    if (adminCode && viewMode === 'admin') {
      void loadAdminBootstrap(adminCode);
    }
  }, [adminCode, viewMode, loadAdminBootstrap]);

  const handleSelectEvent = (eventId: string) => {
    setSelectedEventId(eventId);
    try {
      const url = new URL(window.location.href);
      if (eventId) {
        url.searchParams.set('event', eventId);
      } else {
        url.searchParams.delete('event');
      }
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore history errors
    }
  };

  // Hidden Admin Access: click application logo
  const handleLogoClick = () => {
    if (adminCode) {
      setViewMode((prev) => (prev === 'admin' ? 'public' : 'admin'));
    } else {
      setAdminModalOpen(true);
    }
  };

  const handleAdminAuthenticated = (verifiedCode: string) => {
    saveAdminSession(verifiedCode);
    setAdminCode(verifiedCode);
    setAdminModalOpen(false);
    setViewMode('admin');
    void loadAdminBootstrap(verifiedCode);
  };

  const handleLogoutAdmin = () => {
    clearAdminSession();
    setAdminCode(null);
    setViewMode('public');
  };

  const handleRefreshAll = async () => {
    await loadPublicData();
    if (adminCode) {
      await loadAdminBootstrap(adminCode);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Bar */}
      <header className="glass-header sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          {/* Brand Logo (Hidden Admin Trigger on Click) */}
          <button
            type="button"
            onClick={handleLogoClick}
            title={publicSettings.app_title || 'RuangZoom'}
            aria-label={`${publicSettings.app_title || 'RuangZoom'} — Klik untuk akses admin`}
            className="inline-flex items-center gap-2.5 text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 rounded-xl py-1 pr-2 whitespace-nowrap shrink-0"
          >
            <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-sky-600 to-slate-900 dark:from-sky-500 dark:to-slate-800 flex items-center justify-center shadow-xs shrink-0 transition-transform duration-150 group-hover:scale-[1.03]">
              <svg viewBox="0 0 32 32" className="w-5 h-5" fill="none" aria-hidden="true">
                <rect x="4" y="9" width="14" height="14" rx="3" fill="#FFFFFF" />
                <path
                  d="M20 13.2L26.5 9.5C27.2 9.1 28 9.6 28 10.4V21.6C28 22.4 27.2 22.9 26.5 22.5L20 18.8V13.2Z"
                  fill="#38BDF8"
                />
              </svg>
            </span>
            <span className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap">
              {publicSettings.app_title || 'RuangZoom'}
            </span>
          </button>

          {/* Right Controls */}
          <div className="flex items-center gap-2 shrink-0">
            {adminCode && viewMode === 'public' && (
              <button
                type="button"
                onClick={() => setViewMode('admin')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900/80 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                <span>Panel Admin</span>
              </button>
            )}

            {adminCode && viewMode === 'admin' && (
              <>
                <button
                  type="button"
                  onClick={() => setViewMode('public')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900/80 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                  <span>Form Publik</span>
                </button>
                <button
                  type="button"
                  onClick={handleLogoutAdmin}
                  aria-label="Keluar dari Panel Admin"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Keluar</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              aria-label={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
              className="w-10 h-10 inline-flex items-center justify-center rounded-xl border border-slate-200/90 dark:border-slate-700/80 bg-white/75 dark:bg-slate-900/75 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors shrink-0"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {viewMode === 'admin' && adminCode ? (
          <AdminDashboard
            adminCode={adminCode}
            events={adminEvents}
            participants={adminParticipants}
            registrations={adminRegistrations}
            history={adminHistory}
            publicSettings={publicSettings}
            onRefreshAll={handleRefreshAll}
            onSettingsUpdated={(updated, nextCode) => {
              setPublicSettings(updated);
              if (nextCode) setAdminCode(nextCode);
            }}
            onConnectionChanged={handleRefreshAll}
          />
        ) : (
          <PublicRegistrationView
            events={events}
            loadingEvents={loadingEvents}
            selectedEventId={selectedEventId}
            onSelectEvent={handleSelectEvent}
            orgName={publicSettings.organization_name}
            warningMessage={publicWarning}
          />
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="py-6 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
        <p>
          {publicSettings.app_title || 'RuangZoom'}
          {publicSettings.organization_name ? ` · ${publicSettings.organization_name}` : ''}
        </p>
      </footer>

      {/* Hidden Admin Access Modal */}
      <AdminAccessModal
        open={adminModalOpen}
        onClose={() => setAdminModalOpen(false)}
        onAuthenticated={handleAdminAuthenticated}
      />
    </div>
  );
}
