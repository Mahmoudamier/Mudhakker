import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BellOff,
  BellRing,
  Check,
  CircleAlert,
  Clock3,
  DatabaseBackup,
  Download,
  Eye,
  Flower2,
  FolderOpen,
  Heart,
  History,
  Info,
  Keyboard,
  Landmark,
  Layers,
  ListOrdered,
  Minimize2,
  Monitor,
  Moon,
  MousePointer2,
  Palette,
  Pause,
  PenLine,
  Play,
  Plus,
  Power,
  RotateCcw,
  Save,
  Settings2,
  ShieldCheck,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Star,
  Sunrise,
  Sunset,
  Timer,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import type { DeepPartial } from '../../shared/api';
import { CATEGORIES, NOTIFIABLE_CATEGORY_IDS } from '../../shared/categories';
import {
  ANIMATION_OPTIONS,
  FONT_FAMILIES,
  INTERVAL_PRESETS,
  NOTIFICATION_PRESETS,
  NOTIFICATION_RANGES,
  POSITION_OPTIONS,
  getNotificationPreset,
} from '../../shared/presets';
import {
  formatArabicDuration,
  formatCountdown,
  getEffectiveDurationMs,
  getEffectiveIntervalMinutes,
  isInQuietHours,
  timeToMinutes,
} from '../../shared/schedule';
import type {
  AppSettings,
  AppState,
  CategoryId,
  DisplayInfo,
  ExportKind,
  FontWeight,
  MetaInfo,
  NotificationAppearance,
  NotificationMode,
  PositionId,
  RuntimeInfo,
  SelectionMode,
  SettingsTab,
} from '../../shared/types';
import { ColorField } from '../components/ColorField';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FitPreview } from '../components/FitPreview';
import { NotificationCard } from '../components/NotificationCard';
import { RangeField } from '../components/RangeField';
import { Switch } from '../components/Switch';
import { ToggleRow } from '../components/ToggleRow';
import { useToast } from '../components/Toast';
import { cx, formatDateTime, getErrorMessage, sameAppearance, truncate, useNow } from '../lib/utils';

interface SettingsPageProps {
  state: AppState;
  runtime: RuntimeInfo;
  displays: DisplayInfo[];
  meta: MetaInfo;
  tab: SettingsTab;
  onTabChange: (tab: SettingsTab) => void;
  onDirtyChange: (dirty: boolean) => void;
  onOpenWidget: () => void;
}

const TABS: { id: SettingsTab; label: string; icon: typeof Settings2 }[] = [
  { id: 'general', label: 'عام', icon: Settings2 },
  { id: 'notifications', label: 'الإشعارات', icon: BellRing },
  { id: 'appearance', label: 'المظهر', icon: Palette },
  { id: 'data', label: 'البيانات', icon: DatabaseBackup },
];

const WEIGHT_OPTIONS: { value: FontWeight; label: string }[] = [
  { value: 400, label: 'عادي' },
  { value: 500, label: 'متوسط' },
  { value: 700, label: 'عريض' },
];

const CATEGORY_ICONS: Record<CategoryId, typeof Sparkles> = {
  general: Sparkles,
  morning: Sunrise,
  evening: Sunset,
  'after-prayer': Landmark,
  istighfar: Heart,
  salawat: Flower2,
  tasbih: Sparkles,
  personal: PenLine,
};

const PREVIEW_NOTIFICATION = {
  text: 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ، سُبْحَانَ اللَّهِ الْعَظِيمِ',
  categoryLabel: 'أذكار مطلقة',
  kindLabel: 'ذكر نبوي',
  isPersonal: false,
  source: 'صحيح البخاري 6406، صحيح مسلم 2694',
};

const MODE_OPTIONS: { value: NotificationMode; label: string; desc: string; icon: typeof BellRing }[] = [
  { value: 'normal', label: 'عادي', desc: 'الفاصل الزمني المحدد ومدة العرض الكاملة.', icon: BellRing },
  { value: 'quiet', label: 'هادئ', desc: 'الفاصل مضاعف ومدة العرض أقصر؛ تذكير أخفّ وأبعد.', icon: Moon },
  { value: 'paused', label: 'إيقاف مؤقت', desc: 'لا تظهر أي إشعارات حتى تضغط استئناف.', icon: Pause },
];

function parseTimeSafe(value: string): number | null {
  return timeToMinutes(value);
}

export function SettingsPage({
  state,
  runtime,
  displays,
  meta,
  tab,
  onTabChange,
  onDirtyChange,
  onOpenWidget,
}: SettingsPageProps) {
  const { toast } = useToast();
  const { settings } = state;
  const { notifications: n } = settings;
  const now = useNow(1000);

  const run = useCallback(
    async (action: () => Promise<unknown>, successMessage?: string) => {
      try {
        await action();
        if (successMessage) toast(successMessage, 'success');
        return true;
      } catch (error) {
        toast(getErrorMessage(error), 'error');
        return false;
      }
    },
    [toast],
  );

  const update = useCallback(
    async (patch: DeepPartial<AppSettings>, message?: string) => {
      await run(() => window.mudhakker.updateSettings(patch), message);
    },
    [run],
  );

  /* ───────────── Notification appearance draft ───────────── */

  const savedNotif = settings.notificationAppearance;
  const savedNotifSig = useMemo(() => JSON.stringify(savedNotif), [savedNotif]);
  const [notifDraft, setNotifDraft] = useState<NotificationAppearance>(savedNotif);
  const [savingAppearance, setSavingAppearance] = useState(false);
  const lastNotifSig = useRef(savedNotifSig);

  useEffect(() => {
    if (lastNotifSig.current === savedNotifSig) return;
    lastNotifSig.current = savedNotifSig;
    setNotifDraft(savedNotif);
  }, [savedNotifSig, savedNotif]);

  const appearanceDirty = useMemo(() => !sameAppearance(notifDraft, savedNotif), [notifDraft, savedNotif]);

  useEffect(() => {
    onDirtyChange(appearanceDirty);
  }, [appearanceDirty, onDirtyChange]);

  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  const patchNotifDraft = (patch: Partial<NotificationAppearance>, markCustom = true) => {
    setNotifDraft((prev) => ({ ...prev, ...patch, ...(markCustom ? { presetId: 'custom' as const } : {}) }));
  };

  const applyNotifPreset = (presetId: (typeof NOTIFICATION_PRESETS)[number]['id']) => {
    setNotifDraft(getNotificationPreset(presetId));
  };

  const discardAppearance = () => {
    setNotifDraft(savedNotif);
    toast('تم التراجع عن التغييرات غير المحفوظة.', 'info');
  };

  const saveAppearance = async () => {
    if (savingAppearance || !appearanceDirty) return;
    setSavingAppearance(true);
    try {
      await window.mudhakker.saveNotificationAppearance(notifDraft);
      toast('تم حفظ مظهر الإشعارات وتطبيقه فورًا.', 'success');
    } catch (error) {
      toast(getErrorMessage(error), 'error');
    } finally {
      setSavingAppearance(false);
    }
  };

  const previewOnDesktop = async () => {
    try {
      await window.mudhakker.previewNotification(notifDraft);
      toast('تظهر المعاينة الآن على سطح المكتب وفق التصميم الحالي.', 'info');
    } catch (error) {
      toast(getErrorMessage(error), 'error');
    }
  };

  /* ───────────── Tab switching with unsaved guard ───────────── */

  const [pendingTab, setPendingTab] = useState<SettingsTab | null>(null);

  const requestTab = (next: SettingsTab) => {
    if (next === tab) return;
    if (appearanceDirty) {
      setPendingTab(next);
      return;
    }
    onTabChange(next);
  };

  /* ───────────── Displays (refreshed when opening notifications tab) ───────────── */

  const [liveDisplays, setLiveDisplays] = useState<DisplayInfo[]>(displays);
  useEffect(() => {
    setLiveDisplays(displays);
  }, [displays]);
  useEffect(() => {
    if (tab !== 'notifications') return;
    let active = true;
    void window.mudhakker
      .listDisplays()
      .then((list) => {
        if (active) setLiveDisplays(list);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [tab]);

  /* ───────────── Notifications handlers ───────────── */

  const [intervalText, setIntervalText] = useState(String(n.intervalMinutes));
  const isPresetInterval = (INTERVAL_PRESETS as readonly number[]).includes(n.intervalMinutes);
  const [customIntervalOpen, setCustomIntervalOpen] = useState(!isPresetInterval);

  useEffect(() => {
    setIntervalText(String(n.intervalMinutes));
    if (!(INTERVAL_PRESETS as readonly number[]).includes(n.intervalMinutes)) setCustomIntervalOpen(true);
  }, [n.intervalMinutes]);

  const commitInterval = () => {
    const parsed = Math.round(Number(intervalText));
    if (!Number.isFinite(parsed) || intervalText.trim() === '') {
      setIntervalText(String(n.intervalMinutes));
      return;
    }
    const clamped = Math.min(720, Math.max(1, parsed));
    setIntervalText(String(clamped));
    if (clamped !== n.intervalMinutes) void update({ notifications: { intervalMinutes: clamped } });
  };

  const chooseIntervalPreset = (minutes: number) => {
    setCustomIntervalOpen(false);
    setIntervalText(String(minutes));
    void update({ notifications: { intervalMinutes: minutes } });
  };

  const chooseCustomInterval = () => {
    setCustomIntervalOpen(true);
    if (isPresetInterval) {
      setIntervalText('20');
      void update({ notifications: { intervalMinutes: 20 } });
    }
  };

  const setMode = (target: NotificationMode) => {
    if (target === n.mode) return;
    const patch: DeepPartial<AppSettings> = {
      notifications: {
        mode: target,
        lastActiveMode: target === 'paused' ? n.lastActiveMode : target,
      },
    };
    const message =
      target === 'paused'
        ? 'تم إيقاف الإشعارات مؤقتًا.'
        : target === 'quiet'
          ? 'تم التبديل إلى الوضع الهادئ.'
          : 'تم التبديل إلى الوضع العادي.';
    void update(patch, message);
  };

  const toggleCategory = (id: CategoryId) => {
    const selected = n.categories.includes(id);
    const next = selected ? n.categories.filter((c) => c !== id) : [...n.categories, id];
    void update({ notifications: { categories: next } });
  };

  const setWindowTime = (key: 'morning' | 'evening', field: 'start' | 'end', value: string) => {
    if (!value) return;
    const current = n.timeWindows[key];
    void update({ notifications: { timeWindows: { [key]: { ...current, [field]: value } } } });
  };

  const setQuiet = (patch: Partial<AppSettings['notifications']['quietHours']>) => {
    void update({ notifications: { quietHours: { ...n.quietHours, ...patch } } });
  };

  const setPosition = (position: PositionId) => {
    void update({ notifications: { position } });
  };

  const setCustomPercent = (field: 'xPercent' | 'yPercent', value: number) => {
    void update({ notifications: { customPosition: { ...n.customPosition, [field]: value } } });
  };

  const inQuietNow = n.enabled && n.mode !== 'paused' && isInQuietHours(new Date(now), n.quietHours);
  const paused = n.mode === 'paused';
  const active = n.enabled && !paused;
  const effectiveInterval = getEffectiveIntervalMinutes(settings);
  const effectiveDuration = Math.round(getEffectiveDurationMs(settings) / 1000);
  const intervalPresetValues: readonly number[] = INTERVAL_PRESETS;
  const quietWindowInvalid = n.quietHours.enabled && n.quietHours.start === n.quietHours.end;
  const morningWindowInvalid = n.timeWindows.morning.start === n.timeWindows.morning.end;
  const eveningWindowInvalid = n.timeWindows.evening.start === n.timeWindows.evening.end;
  const customPositionNote =
    n.position === 'custom'
      ? `يتموضع الإشعار حول النقطة (${n.customPosition.xPercent}% أفقياً، ${n.customPosition.yPercent}% رأسياً) داخل مساحة العمل.`
      : null;

  let nextSummary = 'الإشعارات متوقفة حاليًا.';
  if (n.enabled && paused) nextSummary = 'الإشعارات متوقفة مؤقتًا حتى تضغط استئناف.';
  else if (n.enabled && inQuietNow) nextSummary = `ساعات الهدوء نشطة حتى ${n.quietHours.end}.`;
  else if (n.enabled && runtime.nextAt) nextSummary = `الإشعار القادم بعد ${formatCountdown(runtime.nextAt - now)}`;
  else if (n.enabled) nextSummary = 'لا يوجد إشعار قادم في الوقت الحالي.';

  /* ───────────── Data handlers ───────────── */

  const [busy, setBusy] = useState<string | null>(null);
  const [confirmImport, setConfirmImport] = useState(false);
  const [confirmResetSettings, setConfirmResetSettings] = useState(false);
  const [confirmResetAll, setConfirmResetAll] = useState(false);

  const customDhikrCount = state.dhikr.filter((i) => i.origin === 'custom').length;

  const handleExport = async (kind: ExportKind) => {
    if (busy) return;
    setBusy(kind);
    try {
      const result = await window.mudhakker.exportData(kind);
      if (result.status === 'exported') {
        const label =
          kind === 'backup' ? 'تم حفظ النسخة الاحتياطية' : kind === 'dhikr' ? 'تم تصدير الأذكار المخصصة' : 'تم تصدير محتوى الويدجت';
        toast(`${label}: ${truncate(result.filePath, 70)}`, 'success');
      } else if (result.status === 'error') {
        toast(result.message, 'error');
      }
    } catch (error) {
      toast(getErrorMessage(error), 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleImport = async () => {
    if (busy) return;
    setBusy('import');
    try {
      const result = await window.mudhakker.importBackup();
      if (result.status === 'imported') {
        toast(result.message, 'success');
      } else if (result.status === 'error') {
        toast(result.message, 'error');
      }
    } catch (error) {
      toast(getErrorMessage(error), 'error');
    } finally {
      setBusy(null);
      setConfirmImport(false);
    }
  };

  const handleResetSettings = async () => {
    if (busy) return;
    setBusy('reset-settings');
    const ok = await run(() => window.mudhakker.resetSettings(), 'تمت استعادة الإعدادات الافتراضية.');
    setBusy(null);
    if (ok) setConfirmResetSettings(false);
  };

  const handleResetAll = async () => {
    if (busy) return;
    setBusy('reset-all');
    const ok = await run(() => window.mudhakker.resetAll(), 'تمت إعادة تعيين التطبيق بالكامل.');
    setBusy(null);
    if (ok) setConfirmResetAll(false);
  };

  const handleOpenFolder = async () => {
    try {
      await window.mudhakker.openDataFolder();
    } catch (error) {
      toast(getErrorMessage(error), 'error');
    }
  };

  const range = NOTIFICATION_RANGES;

  return (
    <div className="settings-page">
      <header className="page-header">
        <div>
          <h1 className="page-title">الإعدادات</h1>
          <p className="page-subtitle">خصّص سلوك مُذَكِّر ومظهره، وتحكم في بياناتك المحفوظة على جهازك.</p>
        </div>
      </header>

      <div className="tabs" role="tablist" aria-label="أقسام الإعدادات">
        {TABS.map((item) => {
          const Icon = item.icon;
          const isActive = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              id={`settings-tab-${item.id}`}
              aria-selected={isActive}
              aria-controls={`settings-panel-${item.id}`}
              className={cx('tab', isActive && 'is-active')}
              onClick={() => requestTab(item.id)}
            >
              <Icon size={16} />
              {item.label}
              {item.id === 'appearance' && appearanceDirty && (
                <span
                  aria-label="تغييرات غير محفوظة"
                  title="تغييرات غير محفوظة"
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    background: 'var(--warning)',
                    display: 'inline-block',
                    marginInlineStart: 2,
                  }}
                />
              )}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={`settings-panel-${tab}`} aria-labelledby={`settings-tab-${tab}`}>
        {/* ═══════════════════════ General ═══════════════════════ */}
        {tab === 'general' && (
          <div className="stack">
            <section className="card panel" aria-label="بدء التشغيل والجلسة">
              <div className="panel-head">
                <div className="panel-head-main">
                  <h2 className="panel-title">
                    <Power size={17} />
                    بدء التشغيل والجلسة
                  </h2>
                  <p className="panel-desc">تحكم في كيفية تشغيل مُذَكِّر وعودته إلى حالتك السابقة.</p>
                </div>
              </div>

              <div className="toggle-list">
                <ToggleRow
                  leading={<Power size={16} />}
                  title="تشغيل مُذَكِّر عند بدء تشغيل Windows"
                  description="يبدأ التطبيق تلقائيًا عند تسجيل الدخول، ويبقى في شريط النظام لتذكيرك دون أن يقطع عملك."
                  checked={settings.general.launchAtStartup}
                  onChange={(next) =>
                    void update(
                      { general: { launchAtStartup: next } },
                      next ? 'سيبدأ مُذَكِّر مع تشغيل Windows.' : 'تم إيقاف التشغيل التلقائي مع Windows.',
                    )
                  }
                />
                <ToggleRow
                  leading={<Minimize2 size={16} />}
                  title="بدء التشغيل مصغّرًا في شريط النظام"
                  description={
                    settings.general.launchAtStartup
                      ? 'عند التشغيل التلقائي يبدأ التطبيق في الخلفية دون فتح النافذة الرئيسية.'
                      : 'يُطبَّق عند تفعيل التشغيل التلقائي مع Windows.'
                  }
                  checked={settings.general.startMinimized}
                  disabled={!settings.general.launchAtStartup}
                  onChange={(next) => void update({ general: { startMinimized: next } })}
                />
                <ToggleRow
                  leading={<History size={16} />}
                  title="استعادة الجلسة السابقة"
                  description="يعيد فتح آخر قسم وموضع النافذة وحجمها عند التشغيل التالي."
                  checked={settings.general.restoreSession}
                  onChange={(next) => void update({ general: { restoreSession: next } })}
                />
              </div>

              {!meta.isPackaged && (
                <div className="notice notice-warning">
                  <CircleAlert size={14} />
                  <span>
                    أنت تشغّل نسخة التطوير؛ خيار بدء التشغيل مع Windows يُطبَّق فعليًا في النسخة المثبّتة أو المحمولة.
                  </span>
                </div>
              )}
            </section>

            <section className="card panel" aria-label="عن التطبيق">
              <div className="panel-head">
                <div className="panel-head-main">
                  <h2 className="panel-title">
                    <Info size={17} />
                    عن مُذَكِّر
                  </h2>
                  <p className="panel-desc">معلومات النسخة وموقع بياناتك المحلية.</p>
                </div>
              </div>

              <div className="info-list">
                <div className="info-row">
                  <span className="info-label">
                    <ShieldCheck size={15} />
                    الإصدار
                  </span>
                  <span className="info-value ltr">{meta.version}</span>
                </div>
                <div className="info-row">
                  <span className="info-label">
                    <Monitor size={15} />
                    نظام التشغيل
                  </span>
                  <span className="info-value">{meta.platform === 'win32' ? 'Windows' : meta.platform}</span>
                </div>
                <div className="info-row">
                  <span className="info-label">
                    <FolderOpen size={15} />
                    مجلد البيانات
                  </span>
                  <span className="info-value ltr">{meta.dataPath}</span>
                </div>
                <div className="info-row">
                  <span className="info-label">
                    <Sparkles size={15} />
                    الخصوصية
                  </span>
                  <span className="info-value">بياناتك محلية بالكامل ولا تُرسل إلى أي خدمة خارجية.</span>
                </div>
              </div>

              <div className="row">
                <button type="button" className="btn btn-outline btn-sm" onClick={() => void handleOpenFolder()}>
                  <FolderOpen size={14} />
                  فتح مجلد البيانات
                </button>
              </div>

              <div className="notice notice-accent">
                <Info size={14} />
                <span>
                  التطبيق يعمل دون اتصال بالإنترنت. إغلاق النافذة الرئيسية يُخفيه في شريط النظام، وتستمر الإشعارات
                  والويدجت في العمل. للخروج نهائيًا استخدم «خروج» من قائمة شريط النظام.
                </span>
              </div>
            </section>
          </div>
        )}

        {/* ═══════════════════════ Notifications ═══════════════════════ */}
        {tab === 'notifications' && (
          <div className="stack">
            {/* Status & mode */}
            <section className="card panel" aria-label="حالة الإشعارات">
              <div className="panel-head">
                <div className="panel-head-main">
                  <h2 className="panel-title">
                    <BellRing size={17} />
                    حالة الإشعارات
                  </h2>
                  <p className="panel-desc">
                    تشغيل الإشعارات أو إيقافها مؤقتًا، واختيار نمط التذكير الذي يناسب يومك.
                  </p>
                </div>
                <div className="panel-actions">
                  <span className={cx('chip', active ? (inQuietNow || n.mode === 'quiet' ? 'chip-warning' : 'chip-success') : 'chip-muted')}>
                    <span className="status-dot" />
                    {!n.enabled ? 'متوقفة' : paused ? 'متوقفة مؤقتًا' : inQuietNow ? 'ساعات الهدوء' : n.mode === 'quiet' ? 'وضع هادئ' : 'نشطة'}
                  </span>
                </div>
              </div>

              <div className="toggle-list">
                <ToggleRow
                  leading={n.enabled ? <BellRing size={16} /> : <BellOff size={16} />}
                  title="تفعيل الإشعارات"
                  description="عند الإيقاف لن تظهر أي إشعارات على سطح المكتب، وتبقى إعداداتك محفوظة كما هي."
                  checked={n.enabled}
                  onChange={(next) =>
                    void update(
                      { notifications: { enabled: next } },
                      next ? 'تم تفعيل الإشعارات.' : 'تم إيقاف الإشعارات.',
                    )
                  }
                />
              </div>

              <div>
                <span className="control-label">نمط التشغيل</span>
                <div className="mode-cards" role="group" aria-label="نمط تشغيل الإشعارات">
                  {MODE_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const isActive = n.mode === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        className={cx('mode-card', isActive && 'is-active', opt.value === 'paused' && 'is-paused')}
                        aria-pressed={isActive}
                        disabled={!n.enabled}
                        onClick={() => setMode(opt.value)}
                      >
                        <span className="mode-card-head">
                          <Icon size={15} />
                          {opt.label}
                          {isActive && <Check size={14} style={{ marginInlineStart: 'auto' }} />}
                        </span>
                        <span className="mode-card-desc">{opt.desc}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="notice">
                <Clock3 size={14} />
                <span>
                  {nextSummary}
                  {n.enabled && (
                    <>
                      {' '}
                      • الفاصل الفعلي: <strong style={{ color: 'var(--text-soft)' }}>{formatArabicDuration(effectiveInterval * 60)}</strong> • مدة
                      العرض: <strong style={{ color: 'var(--text-soft)' }}>{formatArabicDuration(effectiveDuration)}</strong> • المؤهل الآن:{' '}
                      <strong style={{ color: 'var(--text-soft)' }}>{runtime.eligibleCount}</strong>
                    </>
                  )}
                </span>
              </div>

              {n.enabled && n.mode === 'quiet' && (
                <div className="notice notice-accent">
                  <Moon size={14} />
                  <span>الوضع الهادئ مفعّل: الفاصل الزمني مضاعف ({formatArabicDuration(effectiveInterval * 60)}) ومدة العرض أقصر.</span>
                </div>
              )}
            </section>

            {/* Rhythm */}
            <section className="card panel" aria-label="إيقاع التذكير">
              <div className="panel-head">
                <div className="panel-head-main">
                  <h2 className="panel-title">
                    <Timer size={17} />
                    إيقاع التذكير
                  </h2>
                  <p className="panel-desc">كم مرة يظهر الإشعار، وكم يبقى على الشاشة، وكيف يُختار الذكر التالي.</p>
                </div>
              </div>

              <div>
                <span className="control-label">الفاصل الزمني بين الإشعارات</span>
                <div className="interval-row" role="group" aria-label="الفاصل الزمني">
                  {INTERVAL_PRESETS.map((minutes) => (
                    <button
                      key={minutes}
                      type="button"
                      className={cx('interval-chip', !customIntervalOpen && n.intervalMinutes === minutes && 'is-active')}
                      aria-pressed={!customIntervalOpen && n.intervalMinutes === minutes}
                      disabled={!n.enabled}
                      onClick={() => chooseIntervalPreset(minutes)}
                    >
                      {minutes === 60 ? 'ساعة' : formatArabicDuration(minutes * 60)}
                    </button>
                  ))}
                  <button
                    type="button"
                    className={cx('interval-chip is-custom', customIntervalOpen && 'is-active')}
                    aria-pressed={customIntervalOpen}
                    disabled={!n.enabled}
                    onClick={chooseCustomInterval}
                  >
                    مخصص
                  </button>
                </div>
                {customIntervalOpen && (
                  <div className="custom-interval">
                    <input
                      type="number"
                      className="input"
                      min={1}
                      max={720}
                      step={1}
                      value={intervalText}
                      disabled={!n.enabled}
                      aria-label="الفاصل الزمني بالدقائق"
                      onChange={(event) => setIntervalText(event.target.value)}
                      onBlur={commitInterval}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          commitInterval();
                        }
                      }}
                    />
                    <span className="custom-interval-label">دقيقة (من دقيقة واحدة إلى 720 دقيقة)</span>
                  </div>
                )}
                {n.mode === 'quiet' && n.enabled && (
                  <p className="control-hint">
                    في الوضع الهادئ يصبح الفاصل الفعلي {formatArabicDuration(effectiveInterval * 60)} (ضعف القيمة المحددة).
                  </p>
                )}
              </div>

              <hr className="divider" />

              <div className="control-grid">
                <RangeField
                  label="مدة بقاء الإشعار على الشاشة"
                  value={n.durationSeconds}
                  min={3}
                  max={60}
                  step={1}
                  formatValue={(v) => formatArabicDuration(v)}
                  onChange={(v) => void update({ notifications: { durationSeconds: v } })}
                />
                <div className="field">
                  <span className="field-label">طريقة اختيار الذكر التالي</span>
                  <div className="segmented" role="group" aria-label="طريقة الاختيار">
                    {(
                      [
                        { value: 'random', label: 'عشوائي', icon: Shuffle },
                        { value: 'sequential', label: 'متسلسل', icon: ListOrdered },
                      ] as { value: SelectionMode; label: string; icon: typeof Shuffle }[]
                    ).map((opt) => {
                      const Icon = opt.icon;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          className={cx(n.selectionMode === opt.value && 'is-active')}
                          aria-pressed={n.selectionMode === opt.value}
                          disabled={!n.enabled}
                          onClick={() => void update({ notifications: { selectionMode: opt.value } })}
                        >
                          <Icon size={14} />
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  <span className="field-hint">
                    {n.selectionMode === 'random'
                      ? 'يُختار ذكر عشوائي من العناصر المؤهلة في كل مرة.'
                      : 'تظهر الأذكار بالترتيب: الفئة ثم ترتيب الذكر داخلها.'}
                  </span>
                </div>
              </div>

              {n.mode === 'quiet' && n.enabled && (
                <p className="control-hint" style={{ marginTop: -6 }}>
                  مدة العرض الفعلية في الوضع الهادئ: {formatArabicDuration(effectiveDuration)}.
                </p>
              )}

              <div className="toggle-list">
                <ToggleRow
                  title="تجنّب تكرار نفس الذكر مرتين متتاليتين"
                  description={
                    n.selectionMode === 'sequential'
                      ? 'يُطبَّق في الاختيار العشوائي؛ الاختيار المتسلسل يتجنّب التكرار بطبيعته.'
                      : 'عند توفّر أكثر من ذكر مؤهل، لن يظهر نفس الذكر في إشعارين متتاليين.'
                  }
                  checked={n.avoidRepeat}
                  disabled={!n.enabled || n.selectionMode === 'sequential'}
                  onChange={(next) => void update({ notifications: { avoidRepeat: next } })}
                />
                <ToggleRow
                  title="الإشعارات من المفضلة فقط"
                  description="قصر الإشعارات على الأذكار المعلّمة بنجمة. يمكنك تمييز الأذكار من صفحة الأذكار."
                  checked={n.favoritesOnly}
                  disabled={!n.enabled}
                  onChange={(next) =>
                    void update(
                      { notifications: { favoritesOnly: next } },
                      next ? 'ستقتصر الإشعارات على الأذكار المفضلة.' : 'عادت جميع الأذكار المؤهلة إلى دورة الإشعارات.',
                    )
                  }
                />
              </div>
            </section>

            {/* Categories & windows */}
            <section className="card panel" aria-label="الفئات المشمولة">
              <div className="panel-head">
                <div className="panel-head-main">
                  <h2 className="panel-title">
                    <SlidersHorizontal size={17} />
                    الفئات المشمولة والنطاقات الزمنية
                  </h2>
                  <p className="panel-desc">
                    اختر الفئات التي تظهر في الإشعارات. أذكار الصباح والمساء لا تظهر إلا ضمن نطاقها الزمني، ولا تُدرج
                    أذكار بعد الصلاة في الإشعارات الدورية.
                  </p>
                </div>
                <div className="panel-actions">
                  <span className="chip chip-muted">
                    {n.categories.filter((c) => (NOTIFIABLE_CATEGORY_IDS as CategoryId[]).includes(c)).length} من {NOTIFIABLE_CATEGORY_IDS.length} فئات
                  </span>
                </div>
              </div>

              <div>
                {CATEGORIES.filter((cat) => cat.policy !== 'never').map((cat) => {
                  const Icon = CATEGORY_ICONS[cat.id];
                  const checked = n.categories.includes(cat.id);
                  const policy = cat.policy;
                  const count = state.dhikr.filter(
                    (i) =>
                      i.category === cat.id &&
                      i.enabled &&
                      i.allowNotification &&
                      (!n.favoritesOnly || i.favorite),
                  ).length;
                  const windowKey = cat.windowKey;
                  const windowInvalid =
                    windowKey === 'morning' ? morningWindowInvalid : windowKey === 'evening' ? eveningWindowInvalid : false;
                  return (
                    <div key={cat.id} className={cx('category-row', !checked && 'is-off')}>
                      <span className="toggle-row-leading">
                        <Icon size={16} />
                      </span>
                      <div className="category-row-text">
                        <div className="category-row-title">
                          {cat.label}
                          <span className="chip chip-muted">{count} ذكر</span>
                          {policy === 'window' && (
                            <span className="chip chip-muted">
                              <Clock3 size={11} />
                              نطاق زمني
                            </span>
                          )}
                        </div>
                        <div className="category-row-desc">{cat.description}</div>

                        {policy === 'window' && windowKey && (
                          <div className="category-window">
                            <span className="category-window-label">
                              <Clock3 size={12} />
                              يظهر من
                            </span>
                            <input
                              type="time"
                              className="input"
                              value={n.timeWindows[windowKey].start}
                              disabled={!checked}
                              aria-label={`بداية نطاق ${cat.label}`}
                              onChange={(event) => setWindowTime(windowKey, 'start', event.target.value)}
                            />
                            <span className="category-window-label">إلى</span>
                            <input
                              type="time"
                              className="input"
                              value={n.timeWindows[windowKey].end}
                              disabled={!checked}
                              aria-label={`نهاية نطاق ${cat.label}`}
                              onChange={(event) => setWindowTime(windowKey, 'end', event.target.value)}
                            />
                            {windowInvalid && checked && (
                              <span className="field-error">وقت البداية والنهاية متساويان؛ لن تظهر هذه الفئة.</span>
                            )}
                          </div>
                        )}
                      </div>
                      <Switch checked={checked} onChange={() => toggleCategory(cat.id)} label={`تضمين ${cat.label} في الإشعارات`} />
                    </div>
                  );
                })}
              </div>

              <div className="notice">
                <Info size={14} />
                <span>
                  «أذكار بعد الصلاة» مرتبطة بأداء الصلاة، لذلك لا تُدرج في الإشعارات الدورية حفاظًا على سياقها. يمكنك
                  قراءتها من صفحة الأذكار في أي وقت.
                </span>
              </div>

              {n.categories.filter((c) => (NOTIFIABLE_CATEGORY_IDS as CategoryId[]).includes(c)).length === 0 && (
                <div className="notice notice-warning">
                  <CircleAlert size={14} />
                  <span>لم تختر أي فئة؛ لن يظهر أي إشعار حتى تفعّل فئة واحدة على الأقل.</span>
                </div>
              )}
              {n.favoritesOnly && runtime.eligibleCount === 0 && (
                <div className="notice notice-warning">
                  <Star size={14} />
                  <span>
                    «المفضلة فقط» مفعّل ولا توجد أذكار مفضلة مؤهلة الآن. أضف أذكارًا إلى المفضلة من صفحة الأذكار أو
                    أوقف هذا الخيار.
                  </span>
                </div>
              )}
              {active && !inQuietNow && runtime.eligibleCount === 0 && (
                <div className="notice notice-warning">
                  <Clock3 size={14} />
                  <span>
                    لا يوجد محتوى مؤهل في الوقت الحالي (قد تكون الفئات المختارة خارج نطاقها الزمني أو معطّلة). سيتخطى
                    مُذَكِّر هذه الدورة تلقائيًا حتى يتوفر محتوى مؤهل.
                  </span>
                </div>
              )}
            </section>

            {/* Quiet hours */}
            <section className="card panel" aria-label="ساعات الهدوء">
              <div className="panel-head">
                <div className="panel-head-main">
                  <h2 className="panel-title">
                    <Moon size={17} />
                    ساعات الهدوء
                  </h2>
                  <p className="panel-desc">فترة لا تظهر فيها أي إشعارات — مثالية لساعات النوم أو العمل العميق.</p>
                </div>
              </div>

              <div className="toggle-list">
                <ToggleRow
                  title="تفعيل ساعات الهدوء"
                  description="خلال هذه الفترة تُؤجَّل الإشعارات بالكامل، ويعود أول إشعار بعد انتهائها بفاصل زمني كامل."
                  checked={n.quietHours.enabled}
                  onChange={(next) => setQuiet({ enabled: next })}
                />
              </div>

              <div className="time-range">
                <label className="time-field">
                  <span>تبدأ من</span>
                  <input
                    type="time"
                    className="input"
                    value={n.quietHours.start}
                    disabled={!n.quietHours.enabled}
                    onChange={(event) => {
                      if (event.target.value) setQuiet({ start: event.target.value });
                    }}
                  />
                </label>
                <span className="time-sep">حتى</span>
                <label className="time-field">
                  <span>تنتهي عند</span>
                  <input
                    type="time"
                    className="input"
                    value={n.quietHours.end}
                    disabled={!n.quietHours.enabled}
                    onChange={(event) => {
                      if (event.target.value) setQuiet({ end: event.target.value });
                    }}
                  />
                </label>
              </div>

              {quietWindowInvalid && n.quietHours.enabled && (
                <div className="notice notice-warning">
                  <CircleAlert size={14} />
                  <span>وقت البداية والنهاية متساويان؛ حدّد وقتين مختلفين لتفعيل ساعات الهدوء.</span>
                </div>
              )}
              {n.quietHours.enabled && !quietWindowInvalid && (
                <div className="notice">
                  <Moon size={14} />
                  <span>
                    {n.quietHours.start > n.quietHours.end
                      ? `تمتد ساعات الهدوء من ${n.quietHours.start} مساءً وحتى ${n.quietHours.end} في اليوم التالي.`
                      : `تمتد ساعات الهدوء من ${n.quietHours.start} وحتى ${n.quietHours.end}.`}{' '}
                    {inQuietNow ? 'وهي نشطة الآن.' : 'وستُطبَّق تلقائيًا في موعدها.'}
                  </span>
                </div>
              )}
            </section>

            {/* Position & monitor */}
            <section className="card panel" aria-label="موضع الإشعار والشاشة">
              <div className="panel-head">
                <div className="panel-head-main">
                  <h2 className="panel-title">
                    <Monitor size={17} />
                    الموضع والشاشة
                  </h2>
                  <p className="panel-desc">
                    أين يظهر الإشعار على سطح المكتب، وعلى أي شاشة عند استخدام أكثر من شاشة. الإشعار لا يسرق التركيز ولا
                    يظهر في شريط المهام.
                  </p>
                </div>
              </div>

              <div>
                <span className="control-label">موضع الإشعار</span>
                <div className="position-grid" role="group" aria-label="موضع الإشعار">
                  {POSITION_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      data-pos={opt.value}
                      className={cx('position-btn', n.position === opt.value && 'is-active')}
                      aria-pressed={n.position === opt.value}
                      onClick={() => setPosition(opt.value)}
                    >
                      <span className="position-screen" aria-hidden="true">
                        <i />
                      </span>
                      {opt.label}
                    </button>
                  ))}
                </div>

                {n.position === 'custom' && (
                  <div className="position-custom">
                    <RangeField
                      label="الموضع الأفقي"
                      value={n.customPosition.xPercent}
                      min={0}
                      max={100}
                      step={1}
                      formatValue={(v) => `${v}%`}
                      onChange={(v) => setCustomPercent('xPercent', v)}
                    />
                    <RangeField
                      label="الموضع الرأسي"
                      value={n.customPosition.yPercent}
                      min={0}
                      max={100}
                      step={1}
                      formatValue={(v) => `${v}%`}
                      onChange={(v) => setCustomPercent('yPercent', v)}
                    />
                  </div>
                )}
                {customPositionNote && <p className="control-hint">{customPositionNote}</p>}
              </div>

              <div className="control-grid">
                <div className="field">
                  <label className="field-label" htmlFor="notif-monitor">
                    شاشة العرض
                  </label>
                  <select
                    id="notif-monitor"
                    className="select"
                    value={n.monitorId}
                    onChange={(event) => void update({ notifications: { monitorId: event.target.value } })}
                  >
                    <option value="primary">الشاشة الرئيسية</option>
                    <option value="cursor">الشاشة التي عليها مؤشر الفأرة</option>
                    {liveDisplays
                      .filter((d) => !d.isPrimary)
                      .map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.label}
                        </option>
                      ))}
                  </select>
                  <span className="field-hint">
                    {liveDisplays.length <= 1
                      ? 'توجد شاشة واحدة متصلة حاليًا. إذا فصلت شاشة إضافية لاحقًا سيعود الإشعار تلقائيًا إلى الشاشة الرئيسية.'
                      : `${liveDisplays.length} شاشات متصلة. إذا فُصلت الشاشة المختارة سيعود الإشعار تلقائيًا إلى الشاشة الرئيسية.`}
                  </span>
                </div>
                <div className="field">
                  <span className="field-label">اختصار الإيقاف المؤقت العام</span>
                  <div className="toggle-row" style={{ border: 'none', padding: 0 }}>
                    <div className="toggle-row-text">
                      <div className="toggle-row-title">
                        <Keyboard size={14} />
                        <span dir="ltr">{runtime.shortcutAccelerator}</span>
                      </div>
                      <div className="toggle-row-desc">يبدّل بين الإيقاف المؤقت والاستئناف من أي تطبيق.</div>
                    </div>
                    <Switch
                      checked={n.shortcutEnabled}
                      onChange={(next) =>
                        void update(
                          { notifications: { shortcutEnabled: next } },
                          next ? 'تم تفعيل اختصار الإيقاف المؤقت.' : 'تم إيقاف اختصار الإيقاف المؤقت.',
                        )
                      }
                      label="تفعيل اختصار الإيقاف المؤقت العام"
                    />
                  </div>
                  {n.shortcutEnabled && !runtime.shortcutRegistered && (
                    <span className="field-error">
                      تعذّر تسجيل الاختصار؛ قد يكون مستخدمًا من تطبيق آخر. جرّب إعادة تشغيل مُذَكِّر أو إيقاف الاختصار.
                    </span>
                  )}
                  {n.shortcutEnabled && runtime.shortcutRegistered && (
                    <span className="field-hint">الاختصار مُسجَّل ويعمل الآن في الخلفية.</span>
                  )}
                </div>
              </div>

              <div className="row">
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => {
                    void window.mudhakker
                      .testNotification()
                      .then(() => toast('سيظهر إشعار تجريبي على سطح المكتب الآن.', 'info'))
                      .catch((error) => toast(getErrorMessage(error), 'error'));
                  }}
                >
                  <BellRing size={14} />
                  تجربة الإشعار بالإعدادات الحالية
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => onTabChange('appearance')}>
                  <Palette size={14} />
                  تخصيص مظهر الإشعار
                </button>
              </div>
            </section>
          </div>
        )}

        {/* ═══════════════════════ Appearance ═══════════════════════ */}
        {tab === 'appearance' && (
          <div className="editor-layout">
            <div className="stack">
              <section className="card panel" aria-label="تصميم الإشعار">
                <div className="panel-head">
                  <div className="panel-head-main">
                    <h2 className="panel-title">
                      <Palette size={17} />
                      مظهر الإشعارات
                    </h2>
                    <p className="panel-desc">
                      اختر قالبًا جاهزًا أو صمّم إشعارك بالكامل: الألوان، الشفافية، الخط، الحجم، الحركة، والعناصر
                      الظاهرة. لا تُطبَّق التغييرات على الإشعارات الفعلية إلا بعد الضغط على «حفظ المظهر».
                    </p>
                  </div>
                </div>

                <div>
                  <span className="control-label">القوالب الجاهزة</span>
                  <div className="preset-grid" role="group" aria-label="قوالب مظهر الإشعارات">
                    {NOTIFICATION_PRESETS.map((preset) => {
                      const active = notifDraft.presetId === preset.id;
                      const p = preset.appearance;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          className={cx('preset-card', active && 'is-active')}
                          aria-pressed={active}
                          title={preset.description}
                          onClick={() => applyNotifPreset(preset.id)}
                        >
                          <span
                            className="preset-swatch"
                            style={{ background: p.backgroundColor, borderColor: p.borderColor }}
                            aria-hidden="true"
                          >
                            <i style={{ background: p.accentColor }} />
                            <b style={{ background: p.accentColor }} />
                            <i style={{ background: p.accentColor }} />
                            <em style={{ background: p.textColor }} />
                          </span>
                          <span className="preset-name">
                            {preset.label}
                            {active && (
                              <span className="preset-check">
                                <Check size={13} />
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {notifDraft.presetId === 'custom' && (
                    <p className="control-hint">
                      <Info size={12} style={{ verticalAlign: '-2px', marginInlineEnd: 4 }} />
                      تصميم مخصص — اختر أحد القوالب للعودة إلى إعداداته الأساسية.
                    </p>
                  )}
                </div>

                <hr className="divider" />

                <div>
                  <span className="control-label">الألوان والشفافية</span>
                  <div className="control-grid">
                    <ColorField
                      label="لون الخلفية"
                      value={notifDraft.backgroundColor}
                      onChange={(v) => patchNotifDraft({ backgroundColor: v })}
                    />
                    <ColorField
                      label="لون النص"
                      value={notifDraft.textColor}
                      onChange={(v) => patchNotifDraft({ textColor: v })}
                    />
                    <ColorField
                      label="اللون المميز"
                      value={notifDraft.accentColor}
                      onChange={(v) => patchNotifDraft({ accentColor: v })}
                    />
                    <ColorField
                      label="لون الإطار"
                      value={notifDraft.borderColor}
                      onChange={(v) => patchNotifDraft({ borderColor: v })}
                    />
                    <RangeField
                      label="عتامة الخلفية"
                      value={notifDraft.backgroundOpacity}
                      min={range.backgroundOpacity.min}
                      max={range.backgroundOpacity.max}
                      step={range.backgroundOpacity.step}
                      formatValue={(v) => `${v}%`}
                      onChange={(v) => patchNotifDraft({ backgroundOpacity: v })}
                    />
                    <RangeField
                      label="قوة الظل"
                      value={notifDraft.shadowIntensity}
                      min={range.shadowIntensity.min}
                      max={range.shadowIntensity.max}
                      step={range.shadowIntensity.step}
                      formatValue={(v) => `${v}%`}
                      onChange={(v) => patchNotifDraft({ shadowIntensity: v })}
                    />
                  </div>
                </div>

                <hr className="divider" />

                <div>
                  <span className="control-label">الخط والنص</span>
                  <div className="control-grid">
                    <div className="field">
                      <label className="field-label" htmlFor="notif-font">
                        الخط
                      </label>
                      <select
                        id="notif-font"
                        className="select"
                        value={notifDraft.fontFamily}
                        onChange={(event) =>
                          patchNotifDraft({ fontFamily: event.target.value as NotificationAppearance['fontFamily'] })
                        }
                      >
                        {FONT_FAMILIES.map((font) => (
                          <option key={font} value={font}>
                            {font}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <span className="field-label">وزن الخط</span>
                      <div className="segmented" role="group" aria-label="وزن الخط">
                        {WEIGHT_OPTIONS.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            className={cx(notifDraft.fontWeight === opt.value && 'is-active')}
                            aria-pressed={notifDraft.fontWeight === opt.value}
                            onClick={() => patchNotifDraft({ fontWeight: opt.value })}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <RangeField
                      label="حجم الخط"
                      value={notifDraft.fontSize}
                      min={range.fontSize.min}
                      max={range.fontSize.max}
                      step={range.fontSize.step}
                      formatValue={(v) => `${v}px`}
                      onChange={(v) => patchNotifDraft({ fontSize: v })}
                    />
                    <RangeField
                      label="عرض البطاقة"
                      value={notifDraft.width}
                      min={range.width.min}
                      max={range.width.max}
                      step={range.width.step}
                      formatValue={(v) => `${v}px`}
                      onChange={(v) => patchNotifDraft({ width: v })}
                    />
                    <RangeField
                      label="الحشوة الداخلية"
                      value={notifDraft.padding}
                      min={range.padding.min}
                      max={range.padding.max}
                      step={range.padding.step}
                      formatValue={(v) => `${v}px`}
                      onChange={(v) => patchNotifDraft({ padding: v })}
                    />
                    <RangeField
                      label="استدارة الزوايا"
                      value={notifDraft.cornerRadius}
                      min={range.cornerRadius.min}
                      max={range.cornerRadius.max}
                      step={range.cornerRadius.step}
                      formatValue={(v) => `${v}px`}
                      onChange={(v) => patchNotifDraft({ cornerRadius: v })}
                    />
                  </div>
                </div>

                <hr className="divider" />

                <div>
                  <span className="control-label">حركة الظهور</span>
                  <div className="segmented" role="group" aria-label="حركة الظهور">
                    {ANIMATION_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        className={cx(notifDraft.animation === opt.value && 'is-active')}
                        aria-pressed={notifDraft.animation === opt.value}
                        onClick={() => patchNotifDraft({ animation: opt.value })}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <p className="control-hint">تُطبَّق الحركة عند ظهور الإشعار على سطح المكتب، مع خروج هادئ عند الإغلاق.</p>
                </div>

                <hr className="divider" />

                <div>
                  <span className="control-label">العناصر الظاهرة في الإشعار</span>
                  <div className="switch-grid">
                    {(
                      [
                        { key: 'showBrand', label: 'اسم التطبيق والشعار' },
                        { key: 'showCategory', label: 'الفئة أو نوع التذكير' },
                        { key: 'showSource', label: 'المصدر أو المرجع' },
                        { key: 'showClose', label: 'زر الإغلاق' },
                      ] as { key: 'showBrand' | 'showCategory' | 'showSource' | 'showClose'; label: string }[]
                    ).map((item) => (
                      <div key={item.key} className="switch-tile">
                        <span>{item.label}</span>
                        <Switch
                          small
                          checked={notifDraft[item.key]}
                          onChange={(next) => patchNotifDraft({ [item.key]: next } as Partial<NotificationAppearance>)}
                          label={item.label}
                        />
                      </div>
                    ))}
                  </div>
                  {!notifDraft.showClose && (
                    <p className="control-hint">
                      عند إخفاء زر الإغلاق يبقى الإشعار قابلًا للإغلاق تلقائيًا بعد انتهاء مدته، وبالنقر على زر الإغلاق
                      إن أعدته.
                    </p>
                  )}
                </div>
              </section>
            </div>

            <aside className="editor-side" aria-label="المعاينة الحية لمظهر الإشعار">
              <div className="preview-panel">
                <div className="preview-panel-head">
                  <span className="preview-panel-title">
                    <Eye size={14} />
                    معاينة حية
                  </span>
                  <span className="preview-panel-note">تتحدث مع كل تعديل</span>
                </div>

                <div className="preview-stage">
                  <FitPreview>
                    <NotificationCard
                      text={PREVIEW_NOTIFICATION.text}
                      categoryLabel={PREVIEW_NOTIFICATION.categoryLabel}
                      kindLabel={PREVIEW_NOTIFICATION.kindLabel}
                      isPersonal={PREVIEW_NOTIFICATION.isPersonal}
                      source={PREVIEW_NOTIFICATION.source}
                      appearance={notifDraft}
                      mode="preview"
                      position={n.position}
                    />
                  </FitPreview>
                </div>

                <div className="preview-actions">
                  <button type="button" className="btn btn-secondary" onClick={() => void previewOnDesktop()}>
                    <Monitor size={16} />
                    معاينة على سطح المكتب
                  </button>
                </div>

                {appearanceDirty ? (
                  <div className="preview-actions">
                    <div className="draft-status is-dirty" role="status">
                      <CircleAlert size={14} />
                      <span>لديك تغييرات غير محفوظة. الإشعارات الفعلية ما زالت تستخدم المظهر المحفوظ.</span>
                    </div>
                    <button type="button" className="btn btn-primary" onClick={() => void saveAppearance()} disabled={savingAppearance}>
                      <Save size={16} />
                      {savingAppearance ? 'جارٍ الحفظ…' : 'حفظ المظهر'}
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={discardAppearance} disabled={savingAppearance}>
                      <Undo2 size={14} />
                      التراجع عن التغييرات
                    </button>
                  </div>
                ) : (
                  <div className="draft-status is-clean">
                    <Check size={14} />
                    <span>المظهر المعروض محفوظ ومطبَّق على الإشعارات.</span>
                  </div>
                )}

                <div className="notice" style={{ fontSize: 12 }}>
                  <Info size={13} />
                  <span>
                    «معاينة على سطح المكتب» تعرض الإشعار بالتصميم الحالي دون حفظه، وباستخدام موضع الإشعار ومدة عرضه
                    المحددين في الإعدادات.
                  </span>
                </div>
              </div>
            </aside>
          </div>
        )}

        {/* ═══════════════════════ Data ═══════════════════════ */}
        {tab === 'data' && (
          <div className="stack">
            <section className="card panel" aria-label="النسخ الاحتياطي والاستعادة">
              <div className="panel-head">
                <div className="panel-head-main">
                  <h2 className="panel-title">
                    <DatabaseBackup size={17} />
                    النسخ الاحتياطي والاستعادة
                  </h2>
                  <p className="panel-desc">
                    احفظ نسخة كاملة من بياناتك في ملف واحد، أو استعد نسخة سابقة. تشمل النسخة جميع الأذكار المخصصة
                    ومحتوى الويدجت والإعدادات والمظهر والمواضع.
                  </p>
                </div>
              </div>

              <div className="info-list">
                <div className="info-row">
                  <span className="info-label">
                    <History size={15} />
                    آخر نسخة احتياطية
                  </span>
                  <span className="info-value">{formatDateTime(settings.ui.lastBackupAt)}</span>
                </div>
                <div className="info-row">
                  <span className="info-label">
                    <FolderOpen size={15} />
                    مكان البيانات الحالي
                  </span>
                  <span className="info-value ltr">{meta.dataPath}</span>
                </div>
              </div>

              <div className="row">
                <button type="button" className="btn btn-primary" onClick={() => void handleExport('backup')} disabled={busy !== null}>
                  <Download size={16} />
                  {busy === 'backup' ? 'جارٍ الحفظ…' : 'إنشاء نسخة احتياطية'}
                </button>
                <button type="button" className="btn btn-outline" onClick={() => setConfirmImport(true)} disabled={busy !== null}>
                  <Upload size={16} />
                  استيراد نسخة احتياطية
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => void handleOpenFolder()}>
                  <FolderOpen size={14} />
                  فتح المجلد
                </button>
              </div>

              <div className="notice">
                <Info size={14} />
                <span>
                  استيراد نسخة احتياطية يستبدل بياناتك الحالية بالكامل. يُنصح بإنشاء نسخة احتياطية جديدة قبل الاستيراد.
                  تحديثات التطبيق لا تمسّ بياناتك المحفوظة.
                </span>
              </div>
            </section>

            <section className="card panel" aria-label="تصدير المحتوى">
              <div className="panel-head">
                <div className="panel-head-main">
                  <h2 className="panel-title">
                    <Download size={17} />
                    تصدير المحتوى
                  </h2>
                  <p className="panel-desc">
                    صدّر محتواك في ملف JSON منفصل للمراجعة أو النسخ الاحتياطي اليدوي. هذه الملفات للتصدير فقط؛
                    للاستعادة الكاملة استخدم النسخة الاحتياطية أعلاه.
                  </p>
                </div>
              </div>

              <div className="data-grid">
                <div className="data-tile">
                  <span className="data-tile-icon">
                    <PenLine size={17} />
                  </span>
                  <div className="data-tile-title">الأذكار المخصصة</div>
                  <p className="data-tile-desc">
                    {customDhikrCount === 0
                      ? 'لا يحتوي حاليًا على أذكار مخصصة. '
                      : customDhikrCount === 1
                        ? 'يحتوي حاليًا على ذكر مخصص واحد. '
                        : `يحتوي حاليًا على ${customDhikrCount} أذكار مخصصة. `}
                    يشمل النصوص والفئات والمصادر والملاحظات وخيارات كل ذكر.
                  </p>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void handleExport('dhikr')}
                    disabled={busy !== null}
                  >
                    <Download size={14} />
                    {busy === 'dhikr' ? 'جارٍ التصدير…' : 'تصدير الأذكار المخصصة'}
                  </button>
                </div>
                <div className="data-tile">
                  <span className="data-tile-icon">
                    <Layers size={17} />
                  </span>
                  <div className="data-tile-title">محتوى الويدجت</div>
                  <p className="data-tile-desc">
                    {state.widgetItems.length === 1
                      ? 'يحتوي حاليًا على عنصر واحد. '
                      : `يحتوي حاليًا على ${state.widgetItems.length} عناصر. `}
                    يشمل النصوص والأنواع والمصادر وحالة التفعيل والمفضلة والترتيب.
                  </p>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void handleExport('widget')}
                    disabled={busy !== null}
                  >
                    <Download size={14} />
                    {busy === 'widget' ? 'جارٍ التصدير…' : 'تصدير محتوى الويدجت'}
                  </button>
                </div>
              </div>
            </section>

            <section className="card panel danger-card" aria-label="إعادة التعيين">
              <div className="panel-head">
                <div className="panel-head-main">
                  <h2 className="panel-title">
                    <RotateCcw size={17} />
                    إعادة التعيين
                  </h2>
                  <p className="panel-desc">إجراءات لا يمكن التراجع عنها — راجع الخيارين بعناية قبل المتابعة.</p>
                </div>
              </div>

              <div>
                <div className="danger-row">
                  <div>
                    <div className="danger-row-title">استعادة الإعدادات الافتراضية</div>
                    <div className="danger-row-desc">
                      يعيد إعدادات الإشعارات والمظهر والمواضع وخيارات بدء التشغيل إلى القيم الافتراضية، مع الاحتفاظ
                      بأذكارك المخصصة ومحتوى الويدجت كما هي.
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => setConfirmResetSettings(true)}
                    disabled={busy !== null}
                  >
                    <RotateCcw size={14} />
                    استعادة الإعدادات
                  </button>
                </div>
                <div className="danger-row">
                  <div>
                    <div className="danger-row-title">إعادة تعيين التطبيق بالكامل</div>
                    <div className="danger-row-desc">
                      يحذف جميع الأذكار المخصصة نهائيًا، ويعيد محتوى الويدجت إلى العناصر الافتراضية، ويمسح كل الإعدادات
                      والمظهر والمواضع. ستعود المكتبة إلى أذكارها الأساسية فقط.
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => setConfirmResetAll(true)}
                    disabled={busy !== null}
                  >
                    <Trash2 size={14} />
                    إعادة تعيين الكل
                  </button>
                </div>
              </div>

              <div className="notice">
                <Info size={14} />
                <span>
                  لا يشمل ذلك حذف التطبيق نفسه أو إلغاء تثبيته. لإزالة التطبيق استخدم «التطبيقات» في Windows؛ وعندها
                  تبقى بياناتك محفوظة في مجلد البيانات إلى أن تحذفها يدويًا.
                </span>
              </div>
            </section>
          </div>
        )}
      </div>

      {/* Unsaved changes when switching tabs */}
      {pendingTab && (
        <ConfirmDialog
          title="تغييرات غير محفوظة"
          message="لديك تغييرات في مظهر الإشعارات لم تُحفظ. إذا انتقلت إلى قسم آخر الآن، ستُفقد هذه التغييرات."
          confirmLabel="مغادرة بدون حفظ"
          cancelLabel="البقاء في الصفحة"
          tone="danger"
          icon="warning"
          onCancel={() => setPendingTab(null)}
          onConfirm={() => {
            const target = pendingTab;
            setPendingTab(null);
            setNotifDraft(savedNotif);
            onTabChange(target);
          }}
        />
      )}

      {/* Import backup confirmation */}
      {confirmImport && (
        <ConfirmDialog
          title="استيراد نسخة احتياطية؟"
          message="سيتم استبدال جميع بياناتك الحالية — الأذكار المخصصة، ومحتوى الويدجت، والإعدادات، والمظهر — بمحتوى النسخة الاحتياطية التي تختارها. هل تريد المتابعة؟"
          confirmLabel={busy === 'import' ? 'جارٍ الاستيراد…' : 'استيراد واستبدال البيانات'}
          cancelLabel="إلغاء"
          tone="danger"
          icon="warning"
          busy={busy === 'import'}
          onCancel={() => {
            if (busy !== 'import') setConfirmImport(false);
          }}
          onConfirm={() => void handleImport()}
        />
      )}

      {/* Reset settings confirmation */}
      {confirmResetSettings && (
        <ConfirmDialog
          title="استعادة الإعدادات الافتراضية؟"
          message="ستعود إعدادات الإشعارات والمظهر والمواضع وخيارات بدء التشغيل إلى القيم الافتراضية. لن تُحذف أذكارك المخصصة ولا محتوى الويدجت."
          confirmLabel={busy === 'reset-settings' ? 'جارٍ الاستعادة…' : 'استعادة الإعدادات'}
          cancelLabel="إلغاء"
          tone="danger"
          icon="warning"
          busy={busy === 'reset-settings'}
          onCancel={() => {
            if (busy !== 'reset-settings') setConfirmResetSettings(false);
          }}
          onConfirm={() => void handleResetSettings()}
        />
      )}

      {/* Reset everything confirmation */}
      {confirmResetAll && (
        <ConfirmDialog
          title="إعادة تعيين التطبيق بالكامل؟"
          message={
            <>
              <strong style={{ color: 'var(--danger)' }}>تحذير: لا يمكن التراجع عن هذا الإجراء.</strong> سيؤدي إلى:
              <ul style={{ margin: '8px 0 0', paddingInlineStart: 18, display: 'flex', flexDirection: 'column', gap: 4 }}>
                <li>حذف جميع الأذكار المخصصة نهائيًا ({customDhikrCount === 0 ? 'لا يوجد حاليًا' : customDhikrCount}).</li>
                <li>استبدال محتوى الويدجت بالعناصر الافتراضية الثلاثة.</li>
                <li>مسح جميع الإعدادات والمظهر والمواضع والعودة إلى الوضع الافتراضي.</li>
              </ul>
            </>
          }
          confirmLabel={busy === 'reset-all' ? 'جارٍ إعادة التعيين…' : 'حذف كل شيء وإعادة التعيين'}
          cancelLabel="إلغاء"
          tone="danger"
          icon="warning"
          busy={busy === 'reset-all'}
          onCancel={() => {
            if (busy !== 'reset-all') setConfirmResetAll(false);
          }}
          onConfirm={() => void handleResetAll()}
        />
      )}
    </div>
  );
}
