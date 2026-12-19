import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BookOpenText, House, LayoutPanelTop, Settings2 } from 'lucide-react';
import type { BootstrapData, RuntimeInfo, SectionId, SettingsTab } from '../shared/types';
import { formatCountdown } from '../shared/schedule';
import { APP_NAME } from '../shared/constants';
import { BrandGlyph } from './components/BrandGlyph';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ToastProvider } from './components/Toast';
import { useNow } from './lib/utils';
import { HomePage } from './pages/HomePage';
import { LibraryPage } from './pages/LibraryPage';
import { WidgetPage } from './pages/WidgetPage';
import { SettingsPage } from './pages/SettingsPage';
import logoUrl from './assets/logo.jpg';
import './styles/fonts.css';
import './styles/base.css';
import './styles/cards.css';
import './styles/main.css';

const NAV_ITEMS: { id: SectionId; label: string; icon: typeof House }[] = [
  { id: 'home', label: 'الرئيسية', icon: House },
  { id: 'library', label: 'الأذكار', icon: BookOpenText },
  { id: 'widget', label: 'الويدجت', icon: LayoutPanelTop },
  { id: 'settings', label: 'الإعدادات', icon: Settings2 },
];

function SidebarStatus({ runtime, section }: { runtime: RuntimeInfo; section: SectionId }) {
  const state = window.__mudhakkerBootState;
  const now = useNow(1000);
  const n = state?.settings.notifications;
  let label = 'الإشعارات نشطة';
  let tone: 'active' | 'paused' | 'quiet' | 'off' = 'active';
  if (!n || !n.enabled) {
    label = 'الإشعارات متوقفة';
    tone = 'off';
  } else if (n.mode === 'paused') {
    label = 'إيقاف مؤقت';
    tone = 'paused';
  } else if (runtime.inQuietHours) {
    label = 'ساعات الهدوء';
    tone = 'quiet';
  } else if (n.mode === 'quiet') {
    label = 'الوضع الهادئ';
    tone = 'quiet';
  }
  let sub = 'لا إشعار قادم';
  if (runtime.nextAt) {
    sub = `الإشعار القادم بعد ${formatCountdown(runtime.nextAt - now)}`;
  }
  return (
    <div className={`sidebar-status tone-${tone}`} aria-live="off">
      <div className="sidebar-status-top">
        <span className="status-dot" />
        <span className="sidebar-status-label">{label}</span>
      </div>
      <div className="sidebar-status-sub" dir="auto">
        {sub}
      </div>
    </div>
  );
}

function App() {
  const [boot, setBoot] = useState<BootstrapData | null>(null);
  const [section, setSection] = useState<SectionId>('home');
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general');
  const [libraryAddToken, setLibraryAddToken] = useState(0);
  const [pendingNav, setPendingNav] = useState<SectionId | null>(null);
  const [dirty, setDirty] = useState<Record<SectionId, boolean>>({
    home: false,
    library: false,
    widget: false,
    settings: false,
  });
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const sectionRef = useRef(section);
  sectionRef.current = section;
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const api = window.mudhakker;
    let mounted = true;
    void api.getBootstrap().then((data) => {
      if (!mounted) return;
      window.__mudhakkerBootState = data.state;
      setBoot(data);
      const initialSection = data.state.settings.general.restoreSession ? data.state.settings.ui.lastSection : 'home';
      setSection(initialSection);
      setSettingsTab(data.state.settings.ui.lastSettingsTab);
    });
    const offState = api.onState((next) => {
      window.__mudhakkerBootState = next;
      setBoot((prev) => (prev ? { ...prev, state: next } : prev));
    });
    const offRuntime = api.onRuntime((runtime) => {
      setBoot((prev) => (prev ? { ...prev, runtime } : prev));
    });
    const offNav = api.onNavigate((target) => {
      requestNavigation(target);
    });
    return () => {
      mounted = false;
      offState();
      offRuntime();
      offNav();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const persistSection = useCallback((target: SectionId) => {
    void window.mudhakker.updateSettings({ ui: { lastSection: target } }).catch(() => undefined);
  }, []);

  const go = useCallback(
    (target: SectionId) => {
      setSection(target);
      setPendingNav(null);
      setDirty((prev) => (prev[target] ? { ...prev, [target]: false } : prev));
      scrollRef.current?.scrollTo({ top: 0 });
      persistSection(target);
    },
    [persistSection],
  );

  const requestNavigation = useCallback(
    (target: SectionId) => {
      if (target === sectionRef.current) return;
      if (dirtyRef.current[sectionRef.current]) {
        setPendingNav(target);
        return;
      }
      go(target);
    },
    [go],
  );

  const setSectionDirty = useCallback((target: SectionId, value: boolean) => {
    setDirty((prev) => {
      if (prev[target] === value) return prev;
      const next = { ...prev, [target]: value };
      dirtyRef.current = next;
      return next;
    });
  }, []);

  const changeSettingsTab = useCallback((tab: SettingsTab) => {
    setSettingsTab(tab);
    void window.mudhakker.updateSettings({ ui: { lastSettingsTab: tab } }).catch(() => undefined);
  }, []);

  const openAddDhikr = useCallback(() => {
    setLibraryAddToken((token) => token + 1);
    requestNavigation('library');
  }, [requestNavigation]);

  const page = useMemo(() => {
    if (!boot) return null;
    switch (section) {
      case 'library':
        return <LibraryPage state={boot.state} addToken={libraryAddToken} />;
      case 'widget':
        return <WidgetPage state={boot.state} onDirtyChange={(v) => setSectionDirty('widget', v)} />;
      case 'settings':
        return (
          <SettingsPage
            state={boot.state}
            runtime={boot.runtime}
            displays={boot.displays}
            meta={boot.meta}
            tab={settingsTab}
            onTabChange={changeSettingsTab}
            onDirtyChange={(v) => setSectionDirty('settings', v)}
            onOpenWidget={() => requestNavigation('widget')}
          />
        );
      case 'home':
      default:
        return (
          <HomePage
            state={boot.state}
            runtime={boot.runtime}
            onNavigate={requestNavigation}
            onAddDhikr={openAddDhikr}
            onOpenSettingsTab={(tab) => {
              changeSettingsTab(tab);
              requestNavigation('settings');
            }}
          />
        );
    }
  }, [boot, section, settingsTab, libraryAddToken, changeSettingsTab, openAddDhikr, requestNavigation, setSectionDirty]);

  if (!boot) {
    return (
      <div className="app-loading">
        <img src={logoUrl} alt="" className="app-loading-logo" />
        <span>مُذَكِّر</span>
      </div>
    );
  }

  return (
    <div className="app-frame">
      <div className="titlebar-drag" aria-hidden="true">
        <span className="titlebar-brand">
          <BrandGlyph size={14} />
          {APP_NAME}
        </span>
      </div>
      <div className="app-shell">
        <aside className="sidebar">
          <div className="sidebar-brand">
            <img src={logoUrl} alt="شعار مُذَكِّر" className="sidebar-logo" draggable={false} />
            <div className="sidebar-brand-text">
              <div className="sidebar-name">{APP_NAME}</div>
              <div className="sidebar-tagline">تذكير هادئ بذكر الله</div>
            </div>
          </div>

          <nav className="sidebar-nav" aria-label="التنقل الرئيسي">
            <div className="sidebar-nav-label">القائمة</div>
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`nav-item${active ? ' is-active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => requestNavigation(item.id)}
                >
                  <Icon size={19} strokeWidth={1.8} />
                  <span>{item.label}</span>
                  {item.id === 'widget' && boot.state.settings.widget.enabled && (
                    <span className="nav-indicator" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="sidebar-spacer" />

          <SidebarStatus runtime={boot.runtime} section={section} />
          <div className="sidebar-version">الإصدار {boot.meta.version} • يعمل دون اتصال</div>
        </aside>

        <main className="main-area">
          <div className="page-scroll" ref={scrollRef}>
            <div className="page-container" key={section}>
              {page}
            </div>
          </div>
        </main>
      </div>

      {pendingNav && (
        <ConfirmDialog
          title="تغييرات غير محفوظة"
          message="لديك تغييرات في المظهر لم تُحفظ بعد. إذا غادرت هذه الصفحة الآن، ستُفقد هذه التغييرات."
          confirmLabel="مغادرة بدون حفظ"
          cancelLabel="البقاء في الصفحة"
          tone="danger"
          icon="warning"
          onCancel={() => setPendingNav(null)}
          onConfirm={() => {
            const target = pendingNav;
            setPendingNav(null);
            if (target) go(target);
          }}
        />
      )}
    </div>
  );
}

declare global {
  interface Window {
    __mudhakkerBootState?: import('../shared/types').AppState;
  }
}

createRoot(document.getElementById('root') as HTMLElement).render(
  <ToastProvider>
    <App />
  </ToastProvider>,
);
