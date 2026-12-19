import { useMemo } from 'react';
import {
  BellRing,
  BellOff,
  BookOpenText,
  Clock3,
  Eye,
  EyeOff,
  Layers,
  Pause,
  Play,
  Plus,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Star,
} from 'lucide-react';
import { CATEGORIES, WIDGET_TYPE_LABELS } from '../../shared/categories';
import {
  formatArabicDuration,
  formatCountdown,
  getEffectiveDurationMs,
  getEffectiveIntervalMinutes,
  getEligiblePool,
  getEnabledWidgetItems,
  isCategoryEligibleAt,
  isInQuietHours,
} from '../../shared/schedule';
import type { AppState, RuntimeInfo, SectionId, SettingsTab } from '../../shared/types';
import { useToast } from '../components/Toast';
import { widgetTypeIcon } from '../components/WidgetCard';
import { truncate, useNow } from '../lib/utils';
import logoUrl from '../assets/logo.jpg';

interface HomePageProps {
  state: AppState;
  runtime: RuntimeInfo;
  onNavigate: (section: SectionId) => void;
  onAddDhikr: () => void;
  onOpenSettingsTab: (tab: SettingsTab) => void;
}

const RING_RADIUS = 35;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function HomePage({ state, runtime, onNavigate, onAddDhikr, onOpenSettingsTab }: HomePageProps) {
  const now = useNow(1000);
  const { toast } = useToast();
  const { notifications: n, widget: w } = state.settings;
  const nowDate = new Date(now);

  const eligiblePool = useMemo(() => getEligiblePool(state.dhikr, n, nowDate), [state.dhikr, n, now]);
  const eligibleCount = eligiblePool.length;

  const paused = n.mode === 'paused';
  const inQuiet = n.enabled && !paused && isInQuietHours(nowDate, n.quietHours);
  const active = n.enabled && !paused;

  let statusLabel = 'الإشعارات نشطة';
  let statusDetail = 'تذكيرات دورية هادئة دون أن تقطع تركيزك.';
  let statusTone: 'active' | 'quiet' | 'paused' | 'off' = 'active';
  if (!n.enabled) {
    statusLabel = 'الإشعارات متوقفة';
    statusDetail = 'فعّل الإشعارات لتعود التذكيرات في موعدها.';
    statusTone = 'off';
  } else if (paused) {
    statusLabel = 'إيقاف مؤقت';
    statusDetail = 'لن يظهر أي إشعار حتى تضغط استئناف.';
    statusTone = 'paused';
  } else if (inQuiet) {
    statusLabel = 'ساعات الهدوء نشطة';
    statusDetail = `سيعود الإشعار بعد انتهاء ساعات الهدوء (${n.quietHours.end}).`;
    statusTone = 'quiet';
  } else if (n.mode === 'quiet') {
    statusLabel = 'الوضع الهادئ';
    statusDetail = 'فاصل مضاعف ومدة عرض أقصر.';
    statusTone = 'quiet';
  }

  const remainingMs = runtime.nextAt ? Math.max(0, runtime.nextAt - now) : 0;
  const countdown = runtime.nextAt ? formatCountdown(remainingMs) : '--:--';
  const ringFraction = runtime.nextAt && runtime.cycleMs > 0 && active ? Math.min(1, Math.max(0, remainingMs / runtime.cycleMs)) : 0;
  const dashOffset = RING_CIRCUMFERENCE * (1 - ringFraction);

  const intervalLabel = formatArabicDuration(getEffectiveIntervalMinutes(state.settings) * 60);
  const durationLabel = formatArabicDuration(Math.round(getEffectiveDurationMs(state.settings) / 1000));
  const selectionLabel = n.selectionMode === 'random' ? 'اختيار عشوائي' : 'اختيار متسلسل';

  const selectedCategories = CATEGORIES.filter((c) => n.categories.includes(c.id) && c.policy !== 'never');
  const outsideWindows = selectedCategories.filter(
    (c) => c.policy === 'window' && !isCategoryEligibleAt(c.id, n, nowDate),
  );

  const enabledWidgetItems = getEnabledWidgetItems(state.widgetItems);
  const widgetAnchor = w.pinnedId ?? w.currentId;
  const currentWidgetItem = enabledWidgetItems.find((i) => i.id === widgetAnchor) ?? enabledWidgetItems[0] ?? null;

  const handleToggleWidget = async () => {
    try {
      await window.mudhakker.updateSettings({ widget: { enabled: !w.enabled } });
      toast(w.enabled ? 'تم إخفاء الويدجت.' : 'تم إظهار الويدجت على سطح المكتب.', 'success');
    } catch {
      toast('تعذّر تغيير حالة الويدجت.', 'error');
    }
  };

  const handleNotificationAction = async () => {
    try {
      if (!n.enabled) {
        await window.mudhakker.updateSettings({ notifications: { enabled: true } });
        toast('تم تفعيل الإشعارات.', 'success');
      } else if (paused) {
        await window.mudhakker.updateSettings({ notifications: { mode: n.lastActiveMode } });
        toast('تم استئناف الإشعارات.', 'success');
      } else {
        const lastActiveMode = n.mode === 'quiet' ? 'quiet' : 'normal';
        await window.mudhakker.updateSettings({ notifications: { mode: 'paused', lastActiveMode } });
        toast('تم إيقاف الإشعارات مؤقتًا.', 'info');
      }
    } catch {
      toast('تعذّر تنفيذ الإجراء. حاول مرة أخرى.', 'error');
    }
  };

  const handleTestNotification = async () => {
    try {
      await window.mudhakker.testNotification();
      toast('سيظهر الإشعار التجريبي على سطح المكتب الآن.', 'info');
    } catch {
      toast('تعذّر عرض الإشعار التجريبي.', 'error');
    }
  };

  return (
    <div className="home-page">
      <header className="page-header">
        <div>
          <h1 className="page-title">الرئيسية</h1>
          <p className="page-subtitle">نظرة سريعة على تذكيراتك وويدجت سطح المكتب.</p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-outline" onClick={handleTestNotification}>
            <BellRing size={16} />
            تجربة الإشعار
          </button>
          <button type="button" className="btn btn-primary" onClick={onAddDhikr}>
            <Plus size={17} />
            إضافة ذكر
          </button>
        </div>
      </header>

      <section className="hero-card" aria-label="عن التطبيق">
        <div className="hero-decor" aria-hidden="true" />
        <div className="hero-main">
          <div className="hero-emblem">
            <img src={logoUrl} alt="" draggable={false} />
          </div>
          <div className="hero-copy">
            <div className="hero-eyebrow">رفيقك على سطح المكتب</div>
            <h2 className="hero-title">مُذَكِّر</h2>
            <p className="hero-desc">
              تذكير هادئ بذكر الله أثناء عملك ودراستك؛ يبقى قريبًا منك، ولا يقطع تركيزك.
            </p>
          </div>
        </div>
        <div className={`hero-status tone-${statusTone}`}>
          <div className="hero-status-head">
            <span className="status-dot" />
            <span>{statusLabel}</span>
          </div>
          <p>{statusDetail}</p>
        </div>
      </section>

      <div className="home-grid">
        <section className="card card-pad home-card" aria-label="حالة الإشعارات">
          <div className="home-card-head">
            <div className="home-card-title">
              <span className="icon-tile">
                <BellRing size={18} />
              </span>
              <div>
                <h3>الإشعارات</h3>
                <p>تذكيرات دورية على سطح المكتب</p>
              </div>
            </div>
            <span className={`chip ${active ? (inQuiet || n.mode === 'quiet' ? 'chip-warning' : 'chip-success') : 'chip-muted'}`}>
              <span className="status-dot" />
              {!n.enabled ? 'متوقفة' : paused ? 'متوقفة مؤقتًا' : inQuiet ? 'ساعات الهدوء' : n.mode === 'quiet' ? 'وضع هادئ' : 'نشطة'}
            </span>
          </div>

          <div className="home-notif-body">
            <div className="home-notif-info">
              <div className="next-label">{active ? 'الإشعار القادم خلال' : 'الإشعار القادم'}</div>
              <div className="next-value" dir="ltr">
                {active && runtime.nextAt ? countdown : '--:--'}
              </div>
              <div className="next-meta">
                {!n.enabled
                  ? 'الإشعارات معطّلة حاليًا.'
                  : paused
                    ? 'التذكيرات متوقفة مؤقتًا حتى تضغط استئناف.'
                    : `${selectionLabel} • كل ${intervalLabel} • مدة العرض ${durationLabel}`}
              </div>
              {active && eligibleCount === 0 && (
                <div className="inline-warning">
                  <Clock3 size={13} />
                  لا يوجد محتوى مؤهل في الوقت الحالي؛ راجع الفئات أو نطاق الصباح والمساء.
                </div>
              )}
            </div>

            <div className={`next-ring${active ? '' : ' is-idle'}`} aria-hidden="true">
              <svg width="82" height="82" viewBox="0 0 82 82">
                <circle cx="41" cy="41" r={RING_RADIUS} className="ring-track" />
                <circle
                  cx="41"
                  cy="41"
                  r={RING_RADIUS}
                  className="ring-progress"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={dashOffset}
                />
              </svg>
              <span className="next-ring-icon">
                {!n.enabled ? <BellOff size={22} /> : paused ? <Pause size={22} /> : <BellRing size={22} />}
              </span>
            </div>
          </div>

          <div className="home-card-actions">
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleNotificationAction}>
              {!n.enabled ? <BellRing size={15} /> : paused ? <Play size={15} /> : <Pause size={15} />}
              {!n.enabled ? 'تفعيل الإشعارات' : paused ? 'استئناف' : 'إيقاف مؤقت'}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpenSettingsTab('notifications')}>
              <Settings2 size={15} />
              إعدادات الإشعارات
            </button>
          </div>
        </section>

        <section className="card card-pad home-card" aria-label="الويدجت الشخصية">
          <div className="home-card-head">
            <div className="home-card-title">
              <span className="icon-tile">
                <Sparkles size={18} />
              </span>
              <div>
                <h3>الويدجت الشخصية</h3>
                <p>بطاقة أنيقة على سطح المكتب</p>
              </div>
            </div>
            <span className={`chip ${w.enabled ? 'chip-success' : 'chip-muted'}`}>
              <span className="status-dot" />
              {w.enabled ? 'ظاهرة' : 'مخفية'}
            </span>
          </div>

          <div className={`home-widget-quote${w.enabled ? '' : ' is-hidden'}`}>
            {currentWidgetItem ? (
              <>
                <div className="home-widget-meta">
                  <span className="quote-type">
                    {widgetTypeIcon(currentWidgetItem.type, 12)}
                    {WIDGET_TYPE_LABELS[currentWidgetItem.type]}
                  </span>
                  {w.pinnedId && (
                    <span className="quote-pinned">
                      <Star size={11} />
                      مثبّت
                    </span>
                  )}
                </div>
                <p className="quote-text">{truncate(currentWidgetItem.text, 150)}</p>
                {currentWidgetItem.source && <p className="quote-source">{truncate(currentWidgetItem.source, 80)}</p>}
              </>
            ) : (
              <div className="home-widget-empty">لا يوجد محتوى مفعّل للويدجت بعد.</div>
            )}
          </div>

          <div className="home-card-actions">
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleToggleWidget}>
              {w.enabled ? <EyeOff size={15} /> : <Eye size={15} />}
              {w.enabled ? 'إخفاء الويدجت' : 'إظهار الويدجت'}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('widget')}>
              <Layers size={15} />
              إدارة المحتوى
            </button>
          </div>
        </section>
      </div>

      <section className="card collection-card" aria-label="المجموعة النشطة">
        <div className="collection-head">
          <div className="home-card-title">
            <span className="icon-tile">
              <BookOpenText size={18} />
            </span>
            <div>
              <h3>المجموعة النشطة</h3>
              <p>
                {selectedCategories.length > 0
                  ? `${selectedCategories.length} فئات مختارة • ${eligibleCount} ذكرًا مؤهلًا الآن`
                  : 'لم تحدد أي فئة للإشعارات'}
                {n.favoritesOnly ? ' • المفضلة فقط' : ''}
              </p>
            </div>
          </div>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => onOpenSettingsTab('notifications')}>
            <SlidersHorizontal size={14} />
            تعديل الفئات
          </button>
        </div>

        {selectedCategories.length > 0 ? (
          <div className="collection-chips">
            {selectedCategories.map((cat) => {
              const inWindow = cat.policy !== 'window' || isCategoryEligibleAt(cat.id, n, nowDate);
              return (
                <span
                  key={cat.id}
                  className={`collection-chip${inWindow ? '' : ' is-outside'}`}
                  title={cat.description}
                >
                  {cat.policy === 'window' && <Clock3 size={12} />}
                  {cat.label}
                </span>
              );
            })}
          </div>
        ) : (
          <div className="notice notice-warning">
            <Clock3 size={14} />
            <span>فعّل فئة واحدة على الأقل من إعدادات الإشعارات لتبدأ التذكيرات.</span>
          </div>
        )}

        {outsideWindows.length > 0 && (
          <div className="collection-note">
            <Clock3 size={13} />
            <span>
              {outsideWindows
                .map(
                  (c) =>
                    `${c.label} تظهر ضمن نطاقها الزمني (${n.timeWindows[c.windowKey as 'morning' | 'evening'].start}–${n.timeWindows[c.windowKey as 'morning' | 'evening'].end})`,
                )
                .join('، ')}
              .
            </span>
          </div>
        )}
        {n.favoritesOnly && eligibleCount === 0 && (
          <div className="collection-note is-warning">
            <Star size={13} />
            <span>وضع «المفضلة فقط» مفعّل، ولا توجد أذكار مفضلة مؤهلة حاليًا. أضف أذكارًا إلى المفضلة أو أوقف هذا الخيار.</span>
          </div>
        )}
      </section>
    </div>
  );
}
