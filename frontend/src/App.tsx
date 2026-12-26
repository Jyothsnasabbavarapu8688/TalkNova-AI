import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Mic,
  Compass,
  BarChart3,
  History,
  TrendingUp,
  Settings,
  Menu,
  X,
  AudioWaveform,
  Plus,
} from 'lucide-react';
import { DashboardView } from './components/DashboardView';
import { EvaluationView } from './components/EvaluationView';
import { ToastStack, type ToastItem } from './components/ui/Toast';
const PracticeView = lazy(() => import('./components/PracticeView').then((m) => ({ default: m.PracticeView })));
const ResultsView = lazy(() => import('./components/ResultsView').then((m) => ({ default: m.ResultsView })));
const AnalyticsView = lazy(() => import('./components/AnalyticsView').then((m) => ({ default: m.AnalyticsView })));
const HistoryView = lazy(() => import('./components/HistoryView').then((m) => ({ default: m.HistoryView })));
const LearningView = lazy(() => import('./components/LearningView').then((m) => ({ default: m.LearningView })));
const SettingsView = lazy(() => import('./components/SettingsView').then((m) => ({ default: m.SettingsView })));
import { api } from './lib/api';
import type {
  AppRoute,
  EvaluationRecord,
  PracticeContext,
  PracticeMode,
  UserPreferences,
} from './types/api';

const PAGE_META: Record<AppRoute, { title: string; subtitle: string }> = {
  dashboard: { title: 'Dashboard', subtitle: 'Overview of your speech performance & practice momentum' },
  evaluate: { title: 'Speech Evaluation', subtitle: 'Record live audio or upload files for full speech analysis' },
  practice: { title: 'Practice Modes', subtitle: 'Interview, Presentation, and Daily Speaking exercises' },
  analytics: { title: 'Analytics', subtitle: 'Measured trends, weakness breakdown, and practice activity' },
  history: { title: 'Evaluation History', subtitle: 'Search, filter, compare, replay, and export evaluations' },
  learning: { title: 'Learning Progress', subtitle: 'Recurring weaknesses, drills, and personalized goals' },
  settings: { title: 'Settings', subtitle: 'Preferences, audio retention, and engine diagnostics' },
  results: { title: 'Evaluation Scorecard', subtitle: 'Measured speech metrics, acoustics, and coaching insights' },
};

const NAV_ITEMS: Array<{ id: AppRoute; label: string; icon: typeof LayoutDashboard; group: 'main' | 'insights' | 'system' }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'main' },
  { id: 'evaluate', label: 'Speech Evaluation', icon: Mic, group: 'main' },
  { id: 'practice', label: 'Practice Modes', icon: Compass, group: 'main' },
  { id: 'analytics', label: 'Analytics', icon: BarChart3, group: 'insights' },
  { id: 'history', label: 'Evaluation History', icon: History, group: 'insights' },
  { id: 'learning', label: 'Learning Progress', icon: TrendingUp, group: 'insights' },
  { id: 'settings', label: 'Settings', icon: Settings, group: 'system' },
];

export default function App() {
  const [route, setRoute] = useState<AppRoute>('dashboard');
  const [previousRoute, setPreviousRoute] = useState<AppRoute>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [activeResult, setActiveResult] = useState<EvaluationRecord | null>(null);
  const [practiceContext, setPracticeContext] = useState<PracticeContext | null>(null);
  const [practiceTab, setPracticeTab] = useState<'interview' | 'presentation' | 'daily'>('interview');

  const [prefs, setPrefs] = useState<UserPreferences | null>(null);
  const [apiStatus, setApiStatus] = useState<'checking' | 'online' | 'offline'>('checking');
  const [geminiReady, setGeminiReady] = useState<boolean>(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback((type: 'success' | 'error' | 'info', message: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [h, s] = await Promise.all([api.health(), api.getSettings()]);
        if (alive) {
          setApiStatus(h.status === 'online' ? 'online' : 'offline');
          setGeminiReady(h.gemini_configured);
          setPrefs(s.preferences);
        }
      } catch {
        if (alive) setApiStatus('offline');
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const navigate = (next: AppRoute) => {
    if (next !== 'results') setPreviousRoute(route === 'results' ? previousRoute : route);
    setRoute(next);
    setSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openReport = (record: EvaluationRecord) => {
    setPreviousRoute(route === 'results' ? previousRoute : route);
    setActiveResult(record);
    setRoute('results');
    setSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const startMode = (mode: PracticeMode) => {
    if (mode === 'free_speech') {
      setPracticeContext(null);
      navigate('evaluate');
      return;
    }
    setPracticeTab(mode);
    navigate('practice');
  };

  const startPracticeSession = (ctx: PracticeContext) => {
    setPracticeContext(ctx);
    navigate('evaluate');
  };

  const handleEvaluationComplete = (record: EvaluationRecord) => {
    setActiveResult(record);
    setPracticeContext(null);
    setPreviousRoute('evaluate');
    setRoute('results');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const meta = PAGE_META[route];

  return (
    <div className="app-shell">
      <div className={`sidebar-scrim ${sidebarOpen ? 'open' : ''}`} onClick={() => setSidebarOpen(false)} />

      {/* Sidebar Navigation */}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-brand" onClick={() => navigate('dashboard')}>
          <div className="brand-mark">
            <AudioWaveform size={17} />
          </div>
          <div className="brand-name">
            Talk<span>Nova</span> AI
          </div>
        </div>

        <nav className="sidebar-nav" aria-label="Primary navigation">
          <div className="nav-section-label">Workspace</div>
          {NAV_ITEMS.filter((i) => i.group === 'main').map((item) => {
            const Icon = item.icon;
            const active = route === item.id || (route === 'results' && item.id === 'evaluate');
            return (
              <button
                key={item.id}
                className={`nav-item ${active ? 'active' : ''}`}
                onClick={() => {
                  if (item.id === 'evaluate') setPracticeContext(null);
                  navigate(item.id);
                }}
              >
                <Icon size={17} />
                <span>{item.label}</span>
              </button>
            );
          })}

          <div className="nav-section-label">Intelligence</div>
          {NAV_ITEMS.filter((i) => i.group === 'insights').map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                className={`nav-item ${route === item.id ? 'active' : ''}`}
                onClick={() => navigate(item.id)}
              >
                <Icon size={17} />
                <span>{item.label}</span>
              </button>
            );
          })}

          <div className="nav-section-label">System</div>
          {NAV_ITEMS.filter((i) => i.group === 'system').map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                className={`nav-item ${route === item.id ? 'active' : ''}`}
                onClick={() => navigate(item.id)}
              >
                <Icon size={17} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
            <span>API Status</span>
            <span className={`badge ${apiStatus === 'online' ? 'badge-teal' : apiStatus === 'offline' ? 'badge-rose' : 'badge-neutral'}`}>
              {apiStatus === 'online' ? 'Online' : apiStatus === 'offline' ? 'Offline' : '...'}
            </span>
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
            Coach:{' '}
            {apiStatus === 'checking'
              ? '...'
              : apiStatus === 'offline'
              ? 'Unavailable'
              : geminiReady
              ? 'Gemini AI'
              : 'Local Rules Fallback'}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="btn btn-secondary btn-sm mobile-menu-btn"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="Toggle navigation menu"
            >
              {sidebarOpen ? <X size={16} /> : <Menu size={16} />}
            </button>
            <div style={{ minWidth: 0 }}>
              <div className="topbar-title">{meta.title}</div>
              <div className="topbar-subtitle">{meta.subtitle}</div>
            </div>
          </div>

          <div className="topbar-right">
            <button
              className="btn btn-primary btn-sm"
              onClick={() => {
                setPracticeContext(null);
                navigate('evaluate');
              }}
            >
              <Plus size={14} /> New Evaluation
            </button>
          </div>
        </header>

        <main className="page-content">
          <Suspense
            fallback={
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="skeleton" style={{ height: 110 }} />
                <div className="skeleton" style={{ height: 240 }} />
              </div>
            }
          >
            {route === 'dashboard' && (
              <DashboardView
                onNavigate={navigate}
                onStartMode={startMode}
                onOpenReport={openReport}
              />
            )}

            {route === 'evaluate' && (
              <EvaluationView
                context={practiceContext}
                defaultLanguage={prefs?.defaultLanguage || 'auto'}
                defaultRetainAudio={prefs?.retainAudio ?? true}
                onClearContext={() => setPracticeContext(null)}
                onComplete={handleEvaluationComplete}
                onNotify={notify}
              />
            )}

            {route === 'practice' && (
              <PracticeView
                initialTab={practiceTab}
                defaultDailyDuration={prefs?.defaultDailyDurationSeconds || 60}
                onStartPractice={startPracticeSession}
              />
            )}

            {route === 'analytics' && (
              <AnalyticsView
                onStartEvaluation={() => navigate('evaluate')}
                onOpenReport={openReport}
              />
            )}

            {route === 'history' && (
              <HistoryView
                onOpenReport={openReport}
                onStartEvaluation={() => navigate('evaluate')}
                onNotify={notify}
              />
            )}

            {route === 'learning' && (
              <LearningView
                onStartMode={startMode}
                onNotify={notify}
              />
            )}

            {route === 'settings' && (
              <SettingsView
                onSaved={(nextPrefs) => setPrefs(nextPrefs)}
                onNotify={notify}
              />
            )}

            {route === 'results' && (
              <ResultsView
                record={activeResult}
                onNewEvaluation={() => {
                  setPracticeContext(null);
                  navigate('evaluate');
                }}
                onBack={() => navigate(previousRoute)}
              />
            )}
          </Suspense>
        </main>
      </div>

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
