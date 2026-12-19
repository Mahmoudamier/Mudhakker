import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleAlert,
  Eye,
  EyeOff,
  Info,
  Layers,
  Move,
  Pencil,
  Pin,
  PinOff,
  Plus,
  RotateCw,
  Save,
  SlidersHorizontal,
  Star,
  Trash2,
  Undo2,
  MonitorSmartphone,
} from 'lucide-react';
import { WIDGET_TYPE_DESCRIPTIONS, WIDGET_TYPE_LABELS } from '../../shared/categories';
import {
  FONT_FAMILIES,
  ROTATION_PRESETS,
  TEXT_ALIGN_OPTIONS,
  WIDGET_PRESETS,
  WIDGET_RANGES,
  getWidgetPreset,
} from '../../shared/presets';
import { formatArabicDuration, getEnabledWidgetItems } from '../../shared/schedule';
import type { AppState, FontWeight, SelectionMode, WidgetAppearance, WidgetItem, WidgetItemInput, WidgetItemType } from '../../shared/types';
import { ColorField } from '../components/ColorField';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FitPreview } from '../components/FitPreview';
import { Modal } from '../components/Modal';
import { RangeField } from '../components/RangeField';
import { Switch } from '../components/Switch';
import { ToggleRow } from '../components/ToggleRow';
import { useToast } from '../components/Toast';
import { WidgetCard, widgetTypeIcon } from '../components/WidgetCard';
import { cx, getErrorMessage, sameAppearance, truncate } from '../lib/utils';

interface WidgetPageProps {
  state: AppState;
  onDirtyChange: (dirty: boolean) => void;
}

const WEIGHT_OPTIONS: { value: FontWeight; label: string }[] = [
  { value: 400, label: 'عادي' },
  { value: 500, label: 'متوسط' },
  { value: 700, label: 'عريض' },
];

export function WidgetPage({ state, onDirtyChange }: WidgetPageProps) {
  const { toast } = useToast();
  const savedAppearance = state.settings.widgetAppearance;
  const savedSig = useMemo(() => JSON.stringify(savedAppearance), [savedAppearance]);
  const [draft, setDraft] = useState<WidgetAppearance>(savedAppearance);
  const [saving, setSaving] = useState(false);
  const [editor, setEditor] = useState<{ item: WidgetItem | null } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WidgetItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const lastSavedSig = useRef(savedSig);

  // Keep the draft in sync when the saved appearance changes (save, import, reset, another window).
  useEffect(() => {
    if (lastSavedSig.current === savedSig) return;
    lastSavedSig.current = savedSig;
    setDraft(savedAppearance);
  }, [savedSig, savedAppearance]);

  const dirty = useMemo(() => !sameAppearance(draft, savedAppearance), [draft, savedAppearance]);

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  const { widget: w } = state.settings;
  const enabledItems = useMemo(() => getEnabledWidgetItems(state.widgetItems), [state.widgetItems]);
  const orderedItems = useMemo(
    () => [...state.widgetItems].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)),
    [state.widgetItems],
  );
  const anchor = w.pinnedId ?? w.currentId;
  const currentItem = enabledItems.find((i) => i.id === anchor) ?? enabledItems[0] ?? null;
  const pinnedItem = w.pinnedId ? state.widgetItems.find((i) => i.id === w.pinnedId) ?? null : null;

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

  /* ───────────── Appearance draft handlers ───────────── */

  const patchDraft = (patch: Partial<WidgetAppearance>, markCustom = true) => {
    setDraft((prev) => ({ ...prev, ...patch, ...(markCustom ? { presetId: 'custom' as const } : {}) }));
  };

  const applyPreset = (presetId: (typeof WIDGET_PRESETS)[number]['id']) => {
    setDraft(getWidgetPreset(presetId));
  };

  const discardDraft = () => {
    setDraft(savedAppearance);
    toast('تم التراجع عن التغييرات غير المحفوظة.', 'info');
  };

  const saveDraft = async () => {
    if (saving || !dirty) return;
    setSaving(true);
    try {
      await window.mudhakker.saveWidgetAppearance(draft);
      toast('تم حفظ مظهر الويدجت وتطبيقه على سطح المكتب.', 'success');
    } catch (error) {
      toast(getErrorMessage(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  /* ───────────── Widget settings handlers ───────────── */

  const updateSettings = async (patch: Parameters<typeof window.mudhakker.updateSettings>[0], message?: string) => {
    await run(() => window.mudhakker.updateSettings(patch), message);
  };

  const handleToggleVisible = () => {
    void updateSettings(
      { widget: { enabled: !w.enabled } },
      w.enabled ? 'تم إخفاء الويدجت من سطح المكتب.' : 'تم إظهار الويدجت على سطح المكتب.',
    );
  };

  const handlePinToggle = () => {
    if (w.pinnedId) {
      void run(() => window.mudhakker.widgetSetPinned(null), 'تم إلغاء تثبيت العنصر؛ عاد الدوران التلقائي إن كان مفعّلًا.');
    } else if (currentItem) {
      void run(() => window.mudhakker.widgetSetPinned(currentItem.id), 'تم تثبيت العنصر الحالي على الويدجت.');
    }
  };

  const handleItemToggle = (item: WidgetItem, field: 'favorite' | 'enabled') => {
    let message: string;
    if (field === 'favorite') {
      message = item.favorite ? 'تمت الإزالة من المفضلة.' : 'تمت الإضافة إلى المفضلة.';
    } else {
      message = item.enabled ? 'تم تعطيل العنصر؛ لن يظهر في دوران الويدجت.' : 'تم تفعيل العنصر.';
    }
    void run(() => window.mudhakker.widgetToggle(item.id, field), message);
  };

  const handleMove = (item: WidgetItem, direction: -1 | 1) => {
    void run(() => window.mudhakker.widgetMove(item.id, direction));
  };

  const handleSetCurrent = (item: WidgetItem) => {
    void run(() => window.mudhakker.widgetSetCurrent(item.id));
  };

  const handlePinItem = (item: WidgetItem) => {
    if (w.pinnedId === item.id) {
      void run(() => window.mudhakker.widgetSetPinned(null), 'تم إلغاء التثبيت.');
    } else {
      void run(() => window.mudhakker.widgetSetPinned(item.id), 'تم تثبيت العنصر على الويدجت.');
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const ok = await run(() => window.mudhakker.widgetDelete(deleteTarget.id), 'تم حذف المحتوى من الويدجت.');
    setDeleting(false);
    if (ok) setDeleteTarget(null);
  };

  const handleSavedItem = (isEdit: boolean) => {
    setEditor(null);
    toast(isEdit ? 'تم حفظ تعديلات المحتوى.' : 'تمت إضافة المحتوى إلى الويدجت.', 'success');
  };

  const resetPosition = () => {
    void updateSettings({ widget: { position: null } }, 'تمت إعادة الويدجت إلى الموضع الافتراضي.');
  };

  /* ───────────── Rotation helpers ───────────── */

  const rotationPresetValues: readonly number[] = ROTATION_PRESETS;
  const isCustomRotation = !rotationPresetValues.includes(w.rotationSeconds);
  const rotationDisabled = !w.autoRotate || Boolean(w.pinnedId);

  const setRotationSeconds = (seconds: number) => {
    const clamped = Math.min(600, Math.max(5, Math.round(seconds) || 5));
    void updateSettings({ widget: { rotationSeconds: clamped } });
  };

  const range = WIDGET_RANGES;

  return (
    <div className="widget-page">
      <header className="page-header">
        <div>
          <h1 className="page-title">الويدجت</h1>
          <p className="page-subtitle">
            بطاقة شخصية أنيقة تبقى على سطح المكتب تعرض ذكرًا أو آية أو تذكيرًا يهمّك — مستقلة عن النافذة الرئيسية
            وعن الإشعارات.
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className={cx('btn', w.enabled ? 'btn-outline' : 'btn-primary')} onClick={handleToggleVisible}>
            {w.enabled ? <EyeOff size={16} /> : <Eye size={16} />}
            {w.enabled ? 'إخفاء الويدجت' : 'إظهار الويدجت'}
          </button>
        </div>
      </header>

      <div className="editor-layout">
        {/* ───────────── Left: controls ───────────── */}
        <div className="stack">
          {/* Content management */}
          <section className="card panel" aria-label="محتوى الويدجت">
            <div className="panel-head">
              <div className="panel-head-main">
                <h2 className="panel-title">
                  <Layers size={17} />
                  محتوى الويدجت
                </h2>
                <p className="panel-desc">
                  أضف ما تحب أن يظهر على الويدجت: أذكار، آيات، اقتباسات، تذكيرات أو ملاحظات. يظهر المحتوى المفعّل
                  فقط، ويمكنك تثبيت عنصر ليبقى ظاهرًا دون دوران.
                </p>
              </div>
              <div className="panel-actions">
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditor({ item: null })}>
                  <Plus size={15} />
                  إضافة محتوى
                </button>
              </div>
            </div>

            {orderedItems.length === 0 ? (
              <div className="empty-state" style={{ padding: '26px 16px' }}>
                <span className="empty-icon">
                  <Layers size={24} />
                </span>
                <div className="empty-title">لا يوجد محتوى بعد</div>
                <p className="empty-desc">
                  أضف أول ذكر أو آية أو تذكير شخصي ليظهر على الويدجت وعلى سطح المكتب.
                </p>
                <div className="empty-action">
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditor({ item: null })}>
                    <Plus size={15} />
                    إضافة محتوى
                  </button>
                </div>
              </div>
            ) : (
              <div className="item-list">
                {orderedItems.map((item, index) => {
                  const isCurrent = currentItem?.id === item.id;
                  const isPinned = w.pinnedId === item.id;
                  return (
                    <article
                      key={item.id}
                      className={cx('item-row', isCurrent && 'is-current', !item.enabled && 'is-disabled')}
                      data-widget-item-id={item.id}
                    >
                      <div className="item-row-head">
                        <div className="item-row-meta">
                          <span className="item-type-badge">
                            {widgetTypeIcon(item.type, 11)}
                            {WIDGET_TYPE_LABELS[item.type]}
                          </span>
                          {isCurrent && item.enabled && (
                            <span className="chip chip-success">
                              <Eye size={11} />
                              يُعرض الآن
                            </span>
                          )}
                          {isPinned && (
                            <span className="chip chip-accent">
                              <Pin size={11} />
                              مثبّت
                            </span>
                          )}
                          {!item.enabled && <span className="chip chip-muted">معطّل</span>}
                        </div>
                        <div className="item-row-actions">
                        <button
                          type="button"
                          className={cx('icon-btn icon-btn-sm', isCurrent && item.enabled && 'is-active')}
                          aria-label="عرض هذا العنصر الآن"
                          aria-pressed={isCurrent}
                          title={
                            !item.enabled
                              ? 'العنصر معطّل؛ فعّله أولًا'
                              : isCurrent
                                ? 'هذا العنصر معروض الآن على الويدجت'
                                : 'عرض هذا العنصر الآن'
                          }
                          disabled={!item.enabled || isCurrent}
                          onClick={() => handleSetCurrent(item)}
                        >
                          <Eye size={15} />
                        </button>
                        <button
                          type="button"
                          className={cx('icon-btn icon-btn-sm', isPinned && 'is-active')}
                          aria-label={isPinned ? 'إلغاء تثبيت العنصر' : 'تثبيت العنصر'}
                          aria-pressed={isPinned}
                          title={
                            !item.enabled
                              ? 'لا يمكن تثبيت عنصر معطّل'
                              : isPinned
                                ? 'إلغاء التثبيت'
                                : 'تثبيت العنصر ليُعرض دائمًا دون دوران'
                          }
                          disabled={!item.enabled}
                          onClick={() => handlePinItem(item)}
                        >
                          {isPinned ? <PinOff size={15} /> : <Pin size={15} />}
                        </button>
                        <button
                          type="button"
                          className={cx('icon-btn icon-btn-sm', item.favorite && 'is-favorite')}
                          aria-label={item.favorite ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
                          aria-pressed={item.favorite}
                          title={item.favorite ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
                          onClick={() => handleItemToggle(item, 'favorite')}
                        >
                          <Star size={15} fill={item.favorite ? 'currentColor' : 'none'} />
                        </button>
                        <Switch
                          small
                          checked={item.enabled}
                          onChange={() => handleItemToggle(item, 'enabled')}
                          label={item.enabled ? 'تعطيل العنصر' : 'تفعيل العنصر'}
                        />
                        <button
                          type="button"
                          className="icon-btn icon-btn-sm"
                          aria-label="تحريك لأعلى"
                          title="تحريك لأعلى"
                          disabled={index === 0}
                          onClick={() => handleMove(item, -1)}
                        >
                          <ChevronUp size={15} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn icon-btn-sm"
                          aria-label="تحريك لأسفل"
                          title="تحريك لأسفل"
                          disabled={index === orderedItems.length - 1}
                          onClick={() => handleMove(item, 1)}
                        >
                          <ChevronDown size={15} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn icon-btn-sm"
                          aria-label="تعديل المحتوى"
                          title="تعديل المحتوى"
                          onClick={() => setEditor({ item })}
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn icon-btn-sm is-danger"
                          aria-label="حذف المحتوى"
                          title="حذف المحتوى"
                          onClick={() => setDeleteTarget(item)}
                        >
                          <Trash2 size={15} />
                        </button>
                        </div>
                      </div>
                      <p className="item-row-text selectable">{item.text}</p>
                      {item.source && <p className="item-row-source">{item.source}</p>}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Appearance */}
          <section className="card panel" aria-label="مظهر الويدجت">
            <div className="panel-head">
              <div className="panel-head-main">
                <h2 className="panel-title">
                  <SlidersHorizontal size={17} />
                  مظهر الويدجت
                </h2>
                <p className="panel-desc">
                  اختر قالبًا جاهزًا ثم عدّل الألوان والخط والأبعاد كما تشاء. تُطبَّق التغييرات على الويدجت الفعلي
                  بعد الحفظ، وتظهر فورًا في المعاينة.
                </p>
              </div>
            </div>

            <div>
              <span className="control-label">القوالب الجاهزة</span>
              <div className="preset-grid" role="group" aria-label="قوالب مظهر الويدجت">
                {WIDGET_PRESETS.map((preset) => {
                  const active = draft.presetId === preset.id;
                  const p = preset.appearance;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={cx('preset-card', active && 'is-active')}
                      aria-pressed={active}
                      title={preset.description}
                      onClick={() => applyPreset(preset.id)}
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
              {draft.presetId === 'custom' && (
                <p className="control-hint">
                  <Info size={12} style={{ verticalAlign: '-2px', marginInlineEnd: 4 }} />
                  إعدادات مخصصة — اختر أحد القوالب للعودة إلى إعداداته الأساسية.
                </p>
              )}
            </div>

            <hr className="divider" />

            <div className="control-grid">
              <ColorField label="لون الخلفية" value={draft.backgroundColor} onChange={(v) => patchDraft({ backgroundColor: v })} />
              <ColorField label="لون النص" value={draft.textColor} onChange={(v) => patchDraft({ textColor: v })} />
              <ColorField label="اللون المميز" value={draft.accentColor} onChange={(v) => patchDraft({ accentColor: v })} />
              <ColorField label="لون الإطار" value={draft.borderColor} onChange={(v) => patchDraft({ borderColor: v })} />
              <RangeField
                label="عتامة الخلفية"
                value={draft.backgroundOpacity}
                min={range.backgroundOpacity.min}
                max={range.backgroundOpacity.max}
                step={range.backgroundOpacity.step}
                formatValue={(v) => `${v}%`}
                onChange={(v) => patchDraft({ backgroundOpacity: v })}
              />
              <RangeField
                label="قوة الظل"
                value={draft.shadowIntensity}
                min={range.shadowIntensity.min}
                max={range.shadowIntensity.max}
                step={range.shadowIntensity.step}
                formatValue={(v) => `${v}%`}
                onChange={(v) => patchDraft({ shadowIntensity: v })}
              />
            </div>

            <hr className="divider" />

            <div className="control-grid">
              <div className="field">
                <label className="field-label" htmlFor="widget-font">
                  الخط
                </label>
                <select
                  id="widget-font"
                  className="select"
                  value={draft.fontFamily}
                  onChange={(event) => patchDraft({ fontFamily: event.target.value as WidgetAppearance['fontFamily'] })}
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
                      className={cx(draft.fontWeight === opt.value && 'is-active')}
                      aria-pressed={draft.fontWeight === opt.value}
                      onClick={() => patchDraft({ fontWeight: opt.value })}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="field">
                <span className="field-label">محاذاة النص</span>
                <div className="segmented" role="group" aria-label="محاذاة النص">
                  {TEXT_ALIGN_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={cx(draft.textAlign === opt.value && 'is-active')}
                      aria-pressed={draft.textAlign === opt.value}
                      onClick={() => patchDraft({ textAlign: opt.value })}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <RangeField
                label="حجم الخط"
                value={draft.fontSize}
                min={range.fontSize.min}
                max={range.fontSize.max}
                step={range.fontSize.step}
                formatValue={(v) => `${v}px`}
                onChange={(v) => patchDraft({ fontSize: v })}
              />
            </div>

            <hr className="divider" />

            <div className="control-grid">
              <RangeField
                label="العرض"
                value={draft.width}
                min={range.width.min}
                max={range.width.max}
                step={range.width.step}
                formatValue={(v) => `${v}px`}
                onChange={(v) => patchDraft({ width: v })}
              />
              <RangeField
                label="الارتفاع"
                value={draft.height}
                min={range.height.min}
                max={range.height.max}
                step={range.height.step}
                formatValue={(v) => `${v}px`}
                onChange={(v) => patchDraft({ height: v })}
              />
              <RangeField
                label="الحشوة الداخلية"
                value={draft.padding}
                min={range.padding.min}
                max={range.padding.max}
                step={range.padding.step}
                formatValue={(v) => `${v}px`}
                onChange={(v) => patchDraft({ padding: v })}
              />
              <RangeField
                label="استدارة الزوايا"
                value={draft.cornerRadius}
                min={range.cornerRadius.min}
                max={range.cornerRadius.max}
                step={range.cornerRadius.step}
                formatValue={(v) => `${v}px`}
                onChange={(v) => patchDraft({ cornerRadius: v })}
              />
              <RangeField
                label="سماكة الإطار"
                value={draft.borderWidth}
                min={range.borderWidth.min}
                max={range.borderWidth.max}
                step={range.borderWidth.step}
                formatValue={(v) => (v === 0 ? 'بدون' : `${v}px`)}
                onChange={(v) => patchDraft({ borderWidth: v })}
              />
            </div>

            {dirty && (
              <div className="notice notice-warning" role="status">
                <CircleAlert size={14} />
                <span>لديك تغييرات في المظهر لم تُحفظ بعد. اضغط «حفظ المظهر» لتطبيقها على الويدجت.</span>
              </div>
            )}
          </section>

          {/* Rotation */}
          <section className="card panel" aria-label="الدوران التلقائي">
            <div className="panel-head">
              <div className="panel-head-main">
                <h2 className="panel-title">
                  <RotateCw size={17} />
                  الدوران التلقائي
                </h2>
                <p className="panel-desc">
                  بدّل المحتوى المعروض على الويدجت تلقائيًا بين العناصر المفعّلة وفق الفاصل الزمني المحدد.
                </p>
              </div>
            </div>

            <div className="toggle-list">
              <ToggleRow
                title="تبديل المحتوى تلقائيًا"
                description="يتوقف الدوران تلقائيًا إذا كان العنصر الحالي مثبّتًا أو كان هناك عنصر مفعّل واحد فقط."
                checked={w.autoRotate}
                onChange={(next) => void updateSettings({ widget: { autoRotate: next } })}
              />
            </div>

            {w.pinnedId && (
              <div className="notice">
                <Pin size={14} />
                <span>
                  العنصر الحالي مثبّت ({truncate(pinnedItem?.text ?? '', 48) || '—'})؛ لن يتغير حتى تُلغي التثبيت.
                </span>
              </div>
            )}

            <div>
              <span className="control-label">الفاصل الزمني بين كل تبديل</span>
              <div className="interval-row" role="group" aria-label="فاصل الدوران">
                {ROTATION_PRESETS.map((seconds) => (
                  <button
                    key={seconds}
                    type="button"
                    className={cx('interval-chip', w.rotationSeconds === seconds && 'is-active')}
                    aria-pressed={w.rotationSeconds === seconds}
                    disabled={rotationDisabled}
                    onClick={() => setRotationSeconds(seconds)}
                  >
                    {formatArabicDuration(seconds, 'short')}
                  </button>
                ))}
                <button
                  type="button"
                  className={cx('interval-chip is-custom', isCustomRotation && 'is-active')}
                  aria-pressed={isCustomRotation}
                  disabled={rotationDisabled}
                  onClick={() => {
                    if (!isCustomRotation) setRotationSeconds(45);
                  }}
                >
                  مخصص
                </button>
              </div>
              {isCustomRotation && (
                <div className="custom-interval">
                  <input
                    type="number"
                    className="input"
                    min={5}
                    max={600}
                    step={5}
                    value={w.rotationSeconds}
                    disabled={rotationDisabled}
                    aria-label="فاصل الدوران بالثواني"
                    onChange={(event) => setRotationSeconds(Number(event.target.value))}
                  />
                  <span className="custom-interval-label">ثانية (من 5 إلى 600)</span>
                </div>
              )}
            </div>

            <div>
              <span className="control-label">طريقة اختيار العنصر التالي</span>
              <div className="segmented" role="group" aria-label="طريقة الدوران">
                {(
                  [
                    { value: 'sequential', label: 'متسلسل حسب الترتيب' },
                    { value: 'random', label: 'عشوائي' },
                  ] as { value: SelectionMode; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className={cx(w.rotationMode === opt.value && 'is-active')}
                    aria-pressed={w.rotationMode === opt.value}
                    disabled={rotationDisabled}
                    onClick={() => void updateSettings({ widget: { rotationMode: opt.value } })}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {w.autoRotate && enabledItems.length <= 1 && (
                <p className="control-hint">
                  {enabledItems.length === 0
                    ? 'لا يوجد محتوى مفعّل؛ أضف محتوى وفعّله ليعمل الدوران.'
                    : 'يوجد عنصر مفعّل واحد فقط؛ أضف عناصر أخرى أو فعّلها ليعمل الدوران.'}
                </p>
              )}
            </div>
          </section>

          {/* Behaviour */}
          <section className="card panel" aria-label="سلوك الويدجت">
            <div className="panel-head">
              <div className="panel-head-main">
                <h2 className="panel-title">
                  <MonitorSmartphone size={17} />
                  السلوك والموضع
                </h2>
                <p className="panel-desc">تحكم في طريقة ظهور الويدجت وتعاملها مع بقية النوافذ.</p>
              </div>
            </div>

            <div className="toggle-list">
              <ToggleRow
                title="الوضع المصغّر"
                description="يعرض النص فقط بتباعد أصغر دون شريط النوع أو المصدر — مناسب للمساحات الصغيرة."
                checked={w.compactMode}
                onChange={(next) => void updateSettings({ widget: { compactMode: next } })}
              />
              <ToggleRow
                title="البقاء دائمًا في المقدمة"
                description="يبقى الويدجت فوق النوافذ الأخرى. أوقفه إذا أردت أن يبقى خلف نافذة العمل."
                checked={w.alwaysOnTop}
                onChange={(next) => void updateSettings({ widget: { alwaysOnTop: next } })}
              />
            </div>

            <div className="notice">
              <Move size={14} />
              <span>
                اسحب الويدجت من أي مكان في بطاقته لتحريكه أينما شئت، وسيتذكر موضعه بعد إعادة التشغيل. تظهر أدواته
                (السابق، التالي، التثبيت، الإعدادات، الإخفاء) عند المرور عليه بالمؤشر.
              </span>
            </div>

            <div className="row-between">
              <span className="field-hint">
                {w.position
                  ? 'الموضع الحالي محفوظ من آخر مرة حرّكت فيها الويدجت.'
                  : 'الويدجت في موضعه الافتراضي (الزاوية السفلى من الشاشة الرئيسية).'}
              </span>
              <button type="button" className="btn btn-outline btn-sm" onClick={resetPosition} disabled={!w.position}>
                <Undo2 size={14} />
                إعادة إلى الموضع الافتراضي
              </button>
            </div>
          </section>
        </div>

        {/* ───────────── Right (RTL: left): live preview ───────────── */}
        <aside className="editor-side" aria-label="المعاينة الحية للويدجت">
          <div className="preview-panel">
            <div className="preview-panel-head">
              <span className="preview-panel-title">
                <Eye size={14} />
                معاينة حية
              </span>
              <span className="preview-panel-note">مطابقة لما يظهر على سطح المكتب</span>
            </div>

            <div className="preview-stage is-widget">
              <FitPreview>
                <WidgetCard
                  item={currentItem}
                  appearance={draft}
                  compactMode={w.compactMode}
                  mode="preview"
                  pinned={Boolean(w.pinnedId)}
                />
              </FitPreview>
            </div>

            <div className="widget-now">
              <span>
                {w.enabled ? (
                  <>
                    الويدجت <strong>ظاهر</strong> على سطح المكتب
                  </>
                ) : (
                  <>
                    الويدجت <strong>مخفي</strong> حاليًا
                  </>
                )}
                {enabledItems.length > 0 && (
                  <>
                    {' '}
                    • العنصر {enabledItems.findIndex((i) => i.id === currentItem?.id) + 1} من {enabledItems.length}
                  </>
                )}
              </span>
              <span className={cx('chip', w.enabled ? 'chip-success' : 'chip-muted')}>
                <span className="status-dot" />
                {w.enabled ? 'ظاهر' : 'مخفي'}
              </span>
            </div>

            <div className="preview-actions-row">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void run(() => window.mudhakker.widgetNext())}
                disabled={enabledItems.length === 0}
              >
                <ChevronLeft size={15} />
                العنصر التالي
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void run(() => window.mudhakker.widgetPrev())}
                disabled={enabledItems.length === 0}
              >
                <ChevronRight size={15} />
                العنصر السابق
              </button>
              <button
                type="button"
                className={cx('btn btn-sm', w.pinnedId ? 'btn-primary' : 'btn-secondary')}
                onClick={handlePinToggle}
                disabled={!currentItem}
                title={w.pinnedId ? 'إلغاء تثبيت العنصر الحالي' : 'تثبيت العنصر الحالي'}
              >
                {w.pinnedId ? <PinOff size={14} /> : <Pin size={14} />}
                {w.pinnedId ? 'إلغاء التثبيت' : 'تثبيت الحالي'}
              </button>
              <button
                type="button"
                className={cx('btn btn-sm', w.enabled ? 'btn-outline' : 'btn-primary')}
                onClick={handleToggleVisible}
              >
                {w.enabled ? <EyeOff size={14} /> : <Eye size={14} />}
                {w.enabled ? 'إخفاء' : 'إظهار'}
              </button>
            </div>

            {dirty && (
              <div className="preview-actions">
                <div className="draft-status is-dirty" role="status">
                  <CircleAlert size={14} />
                  <span>لديك تغييرات في المظهر لم تُحفظ بعد.</span>
                </div>
                <button type="button" className="btn btn-primary" onClick={() => void saveDraft()} disabled={saving}>
                  <Save size={16} />
                  {saving ? 'جارٍ الحفظ…' : 'حفظ المظهر'}
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={discardDraft} disabled={saving}>
                  <Undo2 size={14} />
                  التراجع عن التغييرات
                </button>
              </div>
            )}
            {!dirty && (
              <div className="draft-status is-clean">
                <Save size={14} />
                <span>المظهر المعروض محفوظ ومطبَّق على الويدجت.</span>
              </div>
            )}
          </div>
        </aside>
      </div>

      {editor && <WidgetItemEditor item={editor.item} onClose={() => setEditor(null)} onSaved={handleSavedItem} />}

      {deleteTarget && (
        <ConfirmDialog
          title="حذف المحتوى من الويدجت؟"
          message={
            <>
              سيُحذف هذا العنصر نهائيًا من قائمة محتوى الويدجت:
              <div
                style={{
                  marginTop: 8,
                  padding: '8px 11px',
                  borderRadius: 10,
                  background: 'rgba(255,255,255,0.04)',
                  border: '1px solid var(--border)',
                  color: 'var(--text-soft)',
                  fontSize: 13,
                }}
              >
                {truncate(deleteTarget.text, 140)}
              </div>
            </>
          }
          confirmLabel={deleting ? 'جارٍ الحذف…' : 'حذف نهائيًا'}
          cancelLabel="إلغاء"
          tone="danger"
          icon="warning"
          busy={deleting}
          onCancel={() => {
            if (!deleting) setDeleteTarget(null);
          }}
          onConfirm={() => void confirmDelete()}
        />
      )}
    </div>
  );
}

/* ───────────────────────────── Widget item editor ───────────────────────────── */

interface WidgetItemEditorProps {
  item: WidgetItem | null;
  onClose: () => void;
  onSaved: (isEdit: boolean) => void;
}

const WIDGET_TYPES: WidgetItemType[] = ['dhikr', 'verse', 'quote', 'reminder', 'note'];

const SOURCE_PLACEHOLDERS: Record<WidgetItemType, string> = {
  dhikr: 'مثال: صحيح البخاري 6406، صحيح مسلم 2694',
  verse: 'مثال: سورة الرعد: 28',
  quote: 'مثال: اسم القائل أو الكتاب',
  reminder: 'اختياري',
  note: 'اختياري',
};

function WidgetItemEditor({ item, onClose, onSaved }: WidgetItemEditorProps) {
  const isEdit = Boolean(item);
  const [type, setType] = useState<WidgetItemType>(item?.type ?? 'reminder');
  const [text, setText] = useState(item?.text ?? '');
  const [source, setSource] = useState(item?.source ?? '');
  const [enabled, setEnabled] = useState(item?.enabled ?? true);
  const [favorite, setFavorite] = useState(item?.favorite ?? false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const initialSnapshot = useRef(
    JSON.stringify({
      type: item?.type ?? 'reminder',
      text: item?.text ?? '',
      source: item?.source ?? '',
      enabled: item?.enabled ?? true,
      favorite: item?.favorite ?? false,
    }),
  );
  const dirty = JSON.stringify({ type, text, source, enabled, favorite }) !== initialSnapshot.current;

  const requestClose = useCallback(() => {
    if (saving) return;
    if (dirty) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  }, [dirty, onClose, saving]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const cleanText = text.trim();
    if (!cleanText) {
      setError('اكتب نص المحتوى أولًا.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      const payload: WidgetItemInput = { type, text: cleanText, source, enabled, favorite };
      if (isEdit && item) {
        await window.mudhakker.widgetUpdate(item.id, payload);
      } else {
        await window.mudhakker.widgetAdd(payload);
      }
      onSaved(isEdit);
    } catch (err) {
      setError(getErrorMessage(err));
      setSaving(false);
    }
  };

  return (
    <>
      <Modal
        title={isEdit ? 'تعديل محتوى الويدجت' : 'إضافة محتوى للويدجت'}
        subtitle="محتوى قصير وأنيق يظهر على بطاقة الويدجت وعلى سطح المكتب."
        onClose={requestClose}
        size="md"
        closeOnBackdrop={!saving}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={requestClose} disabled={saving}>
              إلغاء
            </button>
            <button type="submit" form="widget-item-form" className="btn btn-primary" disabled={saving}>
              {saving ? 'جارٍ الحفظ…' : isEdit ? 'حفظ التعديلات' : 'إضافة المحتوى'}
            </button>
          </>
        }
      >
        <form id="widget-item-form" className="modal-form" onSubmit={handleSubmit} noValidate>
          <div className="field">
            <label className="field-label" htmlFor="widget-item-type">
              نوع المحتوى
            </label>
            <select
              id="widget-item-type"
              className="select"
              value={type}
              onChange={(event) => setType(event.target.value as WidgetItemType)}
            >
              {WIDGET_TYPES.map((t) => (
                <option key={t} value={t}>
                  {WIDGET_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
            <span className="field-hint">{WIDGET_TYPE_DESCRIPTIONS[type]}</span>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="widget-item-text">
              النص
            </label>
            <textarea
              id="widget-item-text"
              className="textarea"
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                if (error) setError('');
              }}
              placeholder={
                type === 'verse'
                  ? 'مثال: ﴿أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ﴾'
                  : type === 'dhikr'
                    ? 'مثال: سُبْحَانَ اللَّهِ وَبِحَمْدِهِ'
                    : 'اكتب النص الذي تريد أن يظهر على الويدجت…'
              }
              maxLength={600}
              rows={4}
              data-autofocus="true"
              aria-invalid={Boolean(error)}
            />
            <div className="row-between">
              {error ? (
                <span className="field-error" role="alert">
                  {error}
                </span>
              ) : (
                <span className="field-hint">كلما كان النص موجزًا كان ظهوره على الويدجت أجمل.</span>
              )}
              <span className="char-count">{text.length} / 600</span>
            </div>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="widget-item-source">
              المصدر أو المرجع <span className="optional">(اختياري)</span>
            </label>
            <input
              id="widget-item-source"
              type="text"
              className="input"
              value={source}
              onChange={(event) => setSource(event.target.value)}
              placeholder={SOURCE_PLACEHOLDERS[type]}
              maxLength={240}
            />
          </div>

          <div className="toggle-list">
            <div className="toggle-row">
              <div className="toggle-row-text">
                <div className="toggle-row-title">مفعّل</div>
                <div className="toggle-row-desc">يشترك في الدوران التلقائي ويمكن عرضه على الويدجت.</div>
              </div>
              <Switch checked={enabled} onChange={setEnabled} label="مفعّل" />
            </div>
            <div className="toggle-row">
              <div className="toggle-row-text">
                <div className="toggle-row-title">في المفضلة</div>
                <div className="toggle-row-desc">وسم سريع للعناصر التي تحب العودة إليها.</div>
              </div>
              <Switch checked={favorite} onChange={setFavorite} label="في المفضلة" />
            </div>
          </div>
        </form>
      </Modal>

      {confirmDiscard && (
        <ConfirmDialog
          title="التخلّص من التغييرات؟"
          message="لديك تغييرات لم تُحفظ. إذا أغلقت الآن، ستُفقد هذه التغييرات."
          confirmLabel="تجاهل التغييرات"
          cancelLabel="متابعة التحرير"
          tone="danger"
          icon="warning"
          onCancel={() => setConfirmDiscard(false)}
          onConfirm={() => {
            setConfirmDiscard(false);
            onClose();
          }}
        />
      )}
    </>
  );
}
