import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BellOff,
  BellRing,
  BookMarked,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Clock3,
  Flower2,
  Heart,
  Info,
  Landmark,
  Pencil,
  PenLine,
  Plus,
  ScrollText,
  Search,
  SearchX,
  Sparkle,
  Sparkles,
  Star,
  Sunrise,
  Sunset,
  Trash2,
  X,
} from 'lucide-react';
import { CATEGORIES, CATEGORY_MAP, KIND_LABELS } from '../../shared/categories';
import type { AppState, CategoryId, DhikrItem, DhikrKind } from '../../shared/types';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Modal } from '../components/Modal';
import { Switch } from '../components/Switch';
import { useToast } from '../components/Toast';
import { getErrorMessage, truncate } from '../lib/utils';

interface LibraryPageProps {
  state: AppState;
  addToken: number;
}

type FilterCategory = 'all' | CategoryId;

const CATEGORY_ICONS: Record<CategoryId, typeof Sparkles> = {
  general: Sparkles,
  morning: Sunrise,
  evening: Sunset,
  'after-prayer': Landmark,
  istighfar: Heart,
  salawat: Flower2,
  tasbih: Sparkle,
  personal: PenLine,
};

const KIND_ICONS: Record<DhikrKind, typeof BookOpen> = {
  quran: BookOpen,
  prophetic: ScrollText,
  general: Sparkles,
  personal: PenLine,
};

/** Normalizes Arabic text so search ignores diacritics and common letter variants. */
function normalizeArabic(text: string): string {
  return text
    .replace(/[\u064B-\u0652\u0670\u0640\u06D6-\u06ED]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function sortByOrder(items: DhikrItem[]): DhikrItem[] {
  return [...items].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}

export function LibraryPage({ state, addToken }: LibraryPageProps) {
  const { toast } = useToast();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<FilterCategory>('all');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [editor, setEditor] = useState<{ item: DhikrItem | null } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DhikrItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const lastToken = useRef(addToken);

  useEffect(() => {
    if (addToken !== lastToken.current) {
      lastToken.current = addToken;
      setEditor({ item: null });
    }
  }, [addToken]);

  const normalizedQuery = normalizeArabic(query);

  const matchesQuery = useCallback(
    (item: DhikrItem) => {
      if (!normalizedQuery) return true;
      const haystack = normalizeArabic(
        `${item.text} ${item.source ?? ''} ${item.notes ?? ''} ${CATEGORY_MAP[item.category].label} ${KIND_LABELS[item.kind]}`,
      );
      return normalizedQuery.split(' ').every((token) => haystack.includes(token));
    },
    [normalizedQuery],
  );

  const counts = useMemo(() => {
    const byCategory: Record<string, number> = {};
    let favorites = 0;
    for (const item of state.dhikr) {
      byCategory[item.category] = (byCategory[item.category] ?? 0) + 1;
      if (item.favorite) favorites += 1;
    }
    return { byCategory, favorites, total: state.dhikr.length };
  }, [state.dhikr]);

  const filtered = useMemo(
    () =>
      state.dhikr.filter((item) => {
        if (category !== 'all' && item.category !== category) return false;
        if (favoritesOnly && !item.favorite) return false;
        return matchesQuery(item);
      }),
    [state.dhikr, category, favoritesOnly, matchesQuery],
  );

  const groups = useMemo(() => {
    const visibleCategories = CATEGORIES.filter((c) => category === 'all' || c.id === category);
    return visibleCategories
      .map((cat) => ({
        category: cat,
        items: sortByOrder(filtered.filter((item) => item.category === cat.id)),
      }))
      .filter((group) => group.items.length > 0);
  }, [filtered, category]);

  const hasActiveFilters = normalizedQuery.length > 0 || category !== 'all' || favoritesOnly;

  const clearFilters = () => {
    setQuery('');
    setCategory('all');
    setFavoritesOnly(false);
  };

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

  const handleToggle = (item: DhikrItem, field: 'favorite' | 'enabled' | 'allowNotification') => {
    const messages: Record<'favorite' | 'enabled' | 'allowNotification', string> = {
      favorite: item.favorite ? 'تمت الإزالة من المفضلة.' : 'تمت الإضافة إلى المفضلة.',
      enabled: item.enabled ? 'تم تعطيل الذكر.' : 'تم تفعيل الذكر.',
      allowNotification: item.allowNotification
        ? 'لن يظهر هذا الذكر في الإشعارات الدورية.'
        : 'أصبح هذا الذكر مؤهلًا للإشعارات الدورية.',
    };
    void run(() => window.mudhakker.dhikrToggle(item.id, field), messages[field]);
  };

  const handleMove = (item: DhikrItem, direction: -1 | 1) => {
    void run(() => window.mudhakker.dhikrMove(item.id, direction));
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const ok = await run(() => window.mudhakker.dhikrDelete(deleteTarget.id), 'تم حذف الذكر المخصص.');
    setDeleting(false);
    if (ok) setDeleteTarget(null);
  };

  const handleSaved = (isEdit: boolean) => {
    setEditor(null);
    toast(isEdit ? 'تم حفظ تعديلات الذكر.' : 'تمت إضافة الذكر إلى المكتبة.', 'success');
  };

  return (
    <div className="library-page">
      <header className="page-header">
        <div>
          <h1 className="page-title">الأذكار</h1>
          <p className="page-subtitle">
            مكتبتك من الأذكار والأدعية الموثّقة، مع إمكانية إضافة تذكيراتك الشخصية والتحكم بها.
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-primary" onClick={() => setEditor({ item: null })}>
            <Plus size={17} />
            إضافة ذكر
          </button>
        </div>
      </header>

      <div className="form-notice" style={{ marginBottom: 16 }}>
        <BookMarked size={15} />
        <span>
          الأذكار الأساسية موثّقة المصادر: النص القرآني، والذكر النبوي مع تخريجه، والصيغ العامة. أما ما تضيفه أنت
          فيُعرض كـ«تذكير شخصي» من إنشائك، ولا يُنسب إلى السنة النبوية.
        </span>
      </div>

      <div className="library-toolbar">
        <div className="search-box">
          <Search size={16} />
          <input
            type="text"
            className="input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="ابحث في النصوص والمصادر…"
            aria-label="بحث في الأذكار"
          />
          {query.length > 0 && (
            <button type="button" className="search-clear" aria-label="مسح البحث" title="مسح البحث" onClick={() => setQuery('')}>
              <X size={15} />
            </button>
          )}
        </div>
        <div className="grow" />
        {hasActiveFilters && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilters}>
            <X size={14} />
            مسح عوامل التصفية
          </button>
        )}
      </div>

      <div className="filter-scroll" role="group" aria-label="تصفية حسب الفئة">
        <button
          type="button"
          className={`filter-chip${category === 'all' ? ' is-active' : ''}`}
          aria-pressed={category === 'all'}
          onClick={() => setCategory('all')}
        >
          الكل
          <span className="count">{counts.total}</span>
        </button>
        {CATEGORIES.map((cat) => {
          const Icon = CATEGORY_ICONS[cat.id];
          return (
            <button
              key={cat.id}
              type="button"
              className={`filter-chip${category === cat.id ? ' is-active' : ''}`}
              aria-pressed={category === cat.id}
              title={cat.description}
              onClick={() => setCategory(cat.id)}
            >
              <Icon size={13} />
              {cat.label}
              <span className="count">{counts.byCategory[cat.id] ?? 0}</span>
            </button>
          );
        })}
        <button
          type="button"
          className={`filter-chip is-fav${favoritesOnly ? ' is-active' : ''}`}
          aria-pressed={favoritesOnly}
          onClick={() => setFavoritesOnly((v) => !v)}
        >
          <Star size={13} />
          المفضلة فقط
          <span className="count">{counts.favorites}</span>
        </button>
      </div>

      {groups.length === 0 ? (
        <div className="card empty-state">
          <span className="empty-icon">
            <SearchX size={24} />
          </span>
          <div className="empty-title">
            {state.dhikr.length === 0 ? 'المكتبة فارغة' : 'لا توجد نتائج مطابقة'}
          </div>
          <p className="empty-desc">
            {state.dhikr.length === 0
              ? 'أضف أول ذكر أو تذكير شخصي لتظهر هنا وتدخل في دورة التذكير.'
              : 'جرّب كلمات بحث أخرى، أو امسح عوامل التصفية لعرض جميع الأذكار.'}
          </p>
          <div className="empty-action">
            {hasActiveFilters ? (
              <button type="button" className="btn btn-secondary" onClick={clearFilters}>
                مسح عوامل التصفية
              </button>
            ) : (
              <button type="button" className="btn btn-primary" onClick={() => setEditor({ item: null })}>
                <Plus size={16} />
                إضافة ذكر
              </button>
            )}
          </div>
        </div>
      ) : (
        groups.map(({ category: cat, items }) => {
          const GroupIcon = CATEGORY_ICONS[cat.id];
          return (
            <section className="library-group" key={cat.id} aria-label={cat.label}>
              <div className="group-head">
                <div>
                  <h2 className="group-title">
                    <GroupIcon size={17} />
                    {cat.label}
                  </h2>
                  <p className="group-desc">{cat.description}</p>
                </div>
                <span className="group-count">{items.length} ذكر</span>
              </div>

              <div className="dhikr-list">
                {items.map((item) => {
                  const siblings = sortByOrder(state.dhikr.filter((i) => i.category === item.category));
                  const index = siblings.findIndex((i) => i.id === item.id);
                  const isCustom = item.origin === 'custom';
                  const neverNotifiable = cat.policy === 'never';
                  const KindIcon = KIND_ICONS[item.kind];
                  return (
                    <article
                      key={item.id}
                      className={[
                        'dhikr-card',
                        isCustom && 'is-custom',
                        !item.enabled && 'is-disabled',
                        item.favorite && 'is-favorite',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      data-dhikr-id={item.id}
                    >
                      <div className="dhikr-main">
                        <div className="dhikr-meta">
                          <span className={`kind-badge kind-${item.kind}`}>
                            <KindIcon size={11} />
                            {KIND_LABELS[item.kind]}
                          </span>
                          {isCustom && (
                            <span className="kind-badge kind-personal" title="محتوى من إنشائك، وليس ذكرًا مأثورًا">
                              <PenLine size={11} />
                              مخصص
                            </span>
                          )}
                          {!item.enabled && <span className="chip chip-muted">معطّل</span>}
                          {item.enabled && !neverNotifiable && !item.allowNotification && (
                            <span className="chip chip-muted">
                              <BellOff size={11} />
                              غير مؤهل للإشعارات
                            </span>
                          )}
                          {item.enabled && neverNotifiable && (
                            <span className="chip chip-muted">
                              <Clock3 size={11} />
                              لا يُدرج في الإشعارات الدورية
                            </span>
                          )}
                        </div>

                        <p className="dhikr-text selectable">{item.text}</p>

                        {item.source && (
                          <p className="dhikr-source">
                            <BookMarked size={12} />
                            <span>{item.source}</span>
                          </p>
                        )}
                        {item.notes && <p className="dhikr-notes selectable">{item.notes}</p>}
                      </div>

                      <div className="dhikr-actions">
                        <button
                          type="button"
                          className={`icon-btn icon-btn-sm${item.favorite ? ' is-favorite' : ''}`}
                          aria-label={item.favorite ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
                          aria-pressed={item.favorite}
                          title={item.favorite ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
                          onClick={() => handleToggle(item, 'favorite')}
                        >
                          <Star size={16} fill={item.favorite ? 'currentColor' : 'none'} />
                        </button>
                        <button
                          type="button"
                          className={`icon-btn icon-btn-sm${item.allowNotification && !neverNotifiable ? ' is-notify' : ' is-muted'}`}
                          aria-label={item.allowNotification ? 'إيقاف الإشعارات لهذا الذكر' : 'تفعيل الإشعارات لهذا الذكر'}
                          aria-pressed={item.allowNotification}
                          disabled={neverNotifiable}
                          title={
                            neverNotifiable
                              ? 'أذكار بعد الصلاة مرتبطة بأداء الصلاة، ولا تُدرج في الإشعارات الدورية'
                              : item.allowNotification
                                ? 'مؤهل للإشعارات — اضغط لإيقافه'
                                : 'غير مؤهل للإشعارات — اضغط لتفعيله'
                          }
                          onClick={() => handleToggle(item, 'allowNotification')}
                        >
                          {item.allowNotification && !neverNotifiable ? <BellRing size={16} /> : <BellOff size={16} />}
                        </button>
                        <Switch
                          small
                          checked={item.enabled}
                          onChange={() => handleToggle(item, 'enabled')}
                          label={item.enabled ? 'تعطيل الذكر' : 'تفعيل الذكر'}
                        />
                        <button
                          type="button"
                          className="icon-btn icon-btn-sm"
                          aria-label="تحريك لأعلى"
                          title="تحريك لأعلى"
                          disabled={index <= 0}
                          onClick={() => handleMove(item, -1)}
                        >
                          <ChevronUp size={16} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn icon-btn-sm"
                          aria-label="تحريك لأسفل"
                          title="تحريك لأسفل"
                          disabled={index === -1 || index >= siblings.length - 1}
                          onClick={() => handleMove(item, 1)}
                        >
                          <ChevronDown size={16} />
                        </button>
                        {isCustom && (
                          <>
                            <button
                              type="button"
                              className="icon-btn icon-btn-sm"
                              aria-label="تعديل الذكر"
                              title="تعديل الذكر"
                              onClick={() => setEditor({ item })}
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn icon-btn-sm is-danger"
                              aria-label="حذف الذكر"
                              title="حذف الذكر"
                              onClick={() => setDeleteTarget(item)}
                            >
                              <Trash2 size={15} />
                            </button>
                          </>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })
      )}

      {editor && (
        <DhikrEditor
          item={editor.item}
          defaultCategory={category === 'all' ? 'personal' : category}
          onClose={() => setEditor(null)}
          onSaved={handleSaved}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="حذف الذكر المخصص؟"
          message={
            <>
              سيُحذف هذا التذكير نهائيًا من المكتبة ولن يظهر في الإشعارات أو الويدجت:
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

/* ───────────────────────────── Editor modal ───────────────────────────── */

interface DhikrEditorProps {
  item: DhikrItem | null;
  defaultCategory: CategoryId;
  onClose: () => void;
  onSaved: (isEdit: boolean) => void;
}

function DhikrEditor({ item, defaultCategory, onClose, onSaved }: DhikrEditorProps) {
  const isEdit = Boolean(item);
  const initialCategory = item?.category ?? defaultCategory;
  const [text, setText] = useState(item?.text ?? '');
  const [category, setCategory] = useState<CategoryId>(initialCategory);
  const [source, setSource] = useState(item?.source ?? '');
  const [notes, setNotes] = useState(item?.notes ?? '');
  const [enabled, setEnabled] = useState(item?.enabled ?? true);
  const [favorite, setFavorite] = useState(item?.favorite ?? false);
  const [allowNotification, setAllowNotification] = useState(
    item ? item.allowNotification : CATEGORY_MAP[initialCategory].policy !== 'never',
  );
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const policy = CATEGORY_MAP[category].policy;
  const neverNotifiable = policy === 'never';
  const effectiveAllowNotification = neverNotifiable ? false : allowNotification;

  const initialSnapshot = useRef(
    JSON.stringify({
      text: item?.text ?? '',
      category: initialCategory,
      source: item?.source ?? '',
      notes: item?.notes ?? '',
      enabled: item?.enabled ?? true,
      favorite: item?.favorite ?? false,
      allowNotification: item ? item.allowNotification : CATEGORY_MAP[initialCategory].policy !== 'never',
    }),
  );
  const snapshot = JSON.stringify({ text, category, source, notes, enabled, favorite, allowNotification });
  const dirty = snapshot !== initialSnapshot.current;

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
      setError('اكتب نص الذكر أو التذكير أولًا.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      if (isEdit && item) {
        await window.mudhakker.dhikrUpdate(item.id, {
          text: cleanText,
          category,
          source,
          notes,
          enabled,
          favorite,
          allowNotification: effectiveAllowNotification,
        });
      } else {
        await window.mudhakker.dhikrAdd({
          text: cleanText,
          category,
          source,
          notes,
          enabled,
          favorite,
          allowNotification: effectiveAllowNotification,
        });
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
        title={isEdit ? 'تعديل التذكير' : 'إضافة ذكر أو تذكير'}
        subtitle={
          isEdit
            ? 'حدّث نص التذكير أو تصنيفه أو خياراته.'
            : 'أضف ذكرًا أو تذكيرًا شخصيًا ليدخل في مكتبتك ودورة التذكير.'
        }
        onClose={requestClose}
        size="md"
        closeOnBackdrop={!saving}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={requestClose} disabled={saving}>
              إلغاء
            </button>
            <button type="submit" form="dhikr-form" className="btn btn-primary" disabled={saving}>
              {saving ? 'جارٍ الحفظ…' : isEdit ? 'حفظ التعديلات' : 'إضافة الذكر'}
            </button>
          </>
        }
      >
        <form id="dhikr-form" className="modal-form" onSubmit={handleSubmit} noValidate>
          <div className="form-notice">
            <Info size={15} />
            <span>
              ما تضيفه هنا يُحفظ كـ«تذكير شخصي» من إنشائك، ولا يُنسب إلى السنة النبوية. للأذكار المأثورة استخدم
              الأذكار الأساسية الموجودة في المكتبة.
            </span>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="dhikr-text">
              نص الذكر أو التذكير
            </label>
            <textarea
              id="dhikr-text"
              className="textarea"
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                if (error) setError('');
              }}
              placeholder="اكتب نص الذكر أو التذكير…"
              maxLength={1000}
              rows={4}
              data-autofocus="true"
              aria-invalid={Boolean(error)}
              aria-describedby={error ? 'dhikr-text-error' : undefined}
            />
            <div className="row-between">
              {error ? (
                <span className="field-error" id="dhikr-text-error" role="alert">
                  {error}
                </span>
              ) : (
                <span className="field-hint">يظهر النص كما تكتبه في الإشعارات والويدجت.</span>
              )}
              <span className="char-count">{text.length} / 1000</span>
            </div>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="dhikr-category">
              الفئة
            </label>
            <select
              id="dhikr-category"
              className="select"
              value={category}
              onChange={(event) => setCategory(event.target.value as CategoryId)}
            >
              {CATEGORIES.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.label}
                </option>
              ))}
            </select>
            <span className="field-hint">
              {CATEGORY_MAP[category].description}
              {neverNotifiable
                ? ' لذلك لن يُدرج في الإشعارات الدورية.'
                : policy === 'window'
                  ? ' ويظهر في الإشعارات ضمن نطاقه الزمني فقط.'
                  : ''}
            </span>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="dhikr-source">
              المصدر أو المرجع <span className="optional">(اختياري)</span>
            </label>
            <input
              id="dhikr-source"
              type="text"
              className="input"
              value={source}
              onChange={(event) => setSource(event.target.value)}
              placeholder="مثال: من إنشائي، أو اسم الكتاب والصفحة"
              maxLength={240}
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="dhikr-notes">
              ملاحظات <span className="optional">(اختياري)</span>
            </label>
            <textarea
              id="dhikr-notes"
              className="textarea"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="ملاحظات خاصة تظهر في بطاقة الذكر داخل المكتبة"
              maxLength={400}
              rows={2}
              style={{ minHeight: 72 }}
            />
          </div>

          <div className="toggle-list">
            <div className="toggle-row">
              <div className="toggle-row-text">
                <div className="toggle-row-title">مفعّل</div>
                <div className="toggle-row-desc">يظهر ضمن المكتبة ويدخل في دورة التذكير.</div>
              </div>
              <Switch checked={enabled} onChange={setEnabled} label="مفعّل" />
            </div>
            <div className="toggle-row">
              <div className="toggle-row-text">
                <div className="toggle-row-title">في المفضلة</div>
                <div className="toggle-row-desc">يمكن قصر الإشعارات على المفضلة من إعدادات الإشعارات.</div>
              </div>
              <Switch checked={favorite} onChange={setFavorite} label="في المفضلة" />
            </div>
            <div className={`toggle-row${neverNotifiable ? ' is-disabled' : ''}`}>
              <div className="toggle-row-text">
                <div className="toggle-row-title">مؤهل للإشعارات الدورية</div>
                <div className="toggle-row-desc">
                  {neverNotifiable
                    ? 'أذكار بعد الصلاة مرتبطة بأداء الصلاة، فلا تُدرج في الإشعارات الدورية.'
                    : 'يمكن أن يظهر كإشعار هادئ على سطح المكتب ضمن الفئات المختارة.'}
                </div>
              </div>
              <Switch
                checked={effectiveAllowNotification}
                onChange={setAllowNotification}
                label="مؤهل للإشعارات الدورية"
                disabled={neverNotifiable}
              />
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
