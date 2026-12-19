import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  EyeOff,
  Feather,
  MessageSquareQuote,
  PenLine,
  Pin,
  PinOff,
  SlidersHorizontal,
  Sparkles,
  StickyNote,
} from 'lucide-react';
import { WIDGET_TYPE_LABELS } from '../../shared/categories';
import type { WidgetAppearance, WidgetItem, WidgetItemType } from '../../shared/types';
import { cx, hexToRgba } from '../lib/utils';
import { BrandGlyph } from './BrandGlyph';

export const WIDGET_PREVIEW_MARGIN = 16;

export function widgetWindowStyle(appearance: WidgetAppearance): CSSProperties {
  const a = appearance;
  const shadow = 0.28 + (a.shadowIntensity / 100) * 0.42;
  const shadowY = 12 + (a.shadowIntensity / 100) * 14;
  const shadowBlur = 26 + (a.shadowIntensity / 100) * 40;
  const vars: Record<string, string> = {
    '--w-w': `${a.width}px`,
    '--w-h': `${a.height}px`,
    '--w-win-w': `${a.width + WIDGET_PREVIEW_MARGIN * 2}px`,
    '--w-win-h': `${a.height + WIDGET_PREVIEW_MARGIN * 2}px`,
    '--w-bg': hexToRgba(a.backgroundColor, a.backgroundOpacity),
    '--w-text': a.textColor,
    '--w-accent': a.accentColor,
    '--w-border': a.borderColor,
    '--w-border-width': `${a.borderWidth}px`,
    '--w-radius': `${a.cornerRadius}px`,
    '--w-font': `'${a.fontFamily}', 'IBM Plex Sans Arabic', 'Segoe UI', sans-serif`,
    '--w-size': `${a.fontSize}px`,
    '--w-weight': String(a.fontWeight),
    '--w-align': a.textAlign,
    '--w-pad': `${a.padding}px`,
    '--w-muted': hexToRgba(a.textColor, 0.6),
    '--w-accent-soft': hexToRgba(a.accentColor, 0.14),
    '--w-accent-glow': hexToRgba(a.accentColor, 0.11),
    '--w-accent-line': hexToRgba(a.accentColor, 0.5),
    '--w-hairline': hexToRgba(a.accentColor, 0.05),
    '--w-shadow': `0 ${shadowY.toFixed(0)}px ${shadowBlur.toFixed(0)}px rgba(0, 0, 0, ${shadow.toFixed(2)}), 0 2px 6px rgba(0, 0, 0, 0.25)`,
  };
  return vars as CSSProperties;
}

export function widgetTypeIcon(type: WidgetItemType, size = 12) {
  switch (type) {
    case 'dhikr':
      return <Sparkles size={size} />;
    case 'verse':
      return <BookOpen size={size} />;
    case 'quote':
      return <MessageSquareQuote size={size} />;
    case 'note':
      return <StickyNote size={size} />;
    case 'reminder':
    default:
      return <Feather size={size} />;
  }
}

export interface WidgetCardProps {
  item: WidgetItem | null;
  appearance: WidgetAppearance;
  compactMode: boolean;
  mode: 'preview' | 'overlay';
  pinned?: boolean;
  dragging?: boolean;
  onPrev?: () => void;
  onNext?: () => void;
  onTogglePin?: () => void;
  onHide?: () => void;
  onSettings?: () => void;
  onDragPointerDown?: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onDragPointerUp?: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onDragPointerCancel?: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onDragLostCapture?: () => void;
}

export function WidgetCard({
  item,
  appearance,
  compactMode,
  mode,
  pinned = false,
  dragging = false,
  onPrev,
  onNext,
  onTogglePin,
  onHide,
  onSettings,
  onDragPointerDown,
  onDragPointerUp,
  onDragPointerCancel,
  onDragLostCapture,
}: WidgetCardProps) {
  const style = widgetWindowStyle(appearance);

  return (
    <div
      className={cx('widget-window', mode === 'overlay' && 'is-overlay', dragging && 'is-dragging')}
      style={style}
    >
      <article
        className={cx('widget-card', compactMode && 'is-compact', mode === 'preview' && 'is-preview')}
        style={style}
        dir="rtl"
        aria-label="الويدجت الشخصية"
      >
        <div className="widget-decor" aria-hidden="true" />
        <div className="widget-hairline" aria-hidden="true" />

        {mode === 'overlay' && (
          <div className="widget-toolbar" role="toolbar" aria-label="أدوات الويدجت">
            <button
              type="button"
              aria-label="العنصر السابق"
              title="السابق"
              onClick={onPrev}
              disabled={!item}
            >
              <ChevronRight size={15} />
            </button>
            <button
              type="button"
              aria-label="العنصر التالي"
              title="التالي"
              onClick={onNext}
              disabled={!item}
            >
              <ChevronLeft size={15} />
            </button>
            <span className="widget-toolbar-sep" aria-hidden="true" />
            <button
              type="button"
              aria-label={pinned ? 'إلغاء التثبيت' : 'تثبيت العنصر الحالي'}
              title={pinned ? 'إلغاء التثبيت' : 'تثبيت العنصر الحالي'}
              className={cx(pinned && 'is-active')}
              onClick={onTogglePin}
              disabled={!item}
            >
              {pinned ? <PinOff size={14} /> : <Pin size={14} />}
            </button>
            <button
              type="button"
              aria-label="إعدادات الويدجت"
              title="إعدادات الويدجت"
              onClick={onSettings}
            >
              <SlidersHorizontal size={14} />
            </button>
            <button
              type="button"
              aria-label="إخفاء الويدجت"
              title="إخفاء الويدجت"
              onClick={onHide}
            >
              <EyeOff size={14} />
            </button>
          </div>
        )}

        {item ? (
          <div
            className="widget-content"
            data-drag-zone={mode === 'overlay' ? 'true' : undefined}
            onPointerDown={mode === 'overlay' ? onDragPointerDown : undefined}
            onPointerUp={mode === 'overlay' ? onDragPointerUp : undefined}
            onPointerCancel={mode === 'overlay' ? onDragPointerCancel : undefined}
            onLostPointerCapture={mode === 'overlay' ? onDragLostCapture : undefined}
          >
            {!compactMode && (
              <div className="widget-topline">
                <span className="widget-type-chip">
                  {widgetTypeIcon(item.type)}
                  {WIDGET_TYPE_LABELS[item.type]}
                </span>
                <span className="widget-brand">
                  <BrandGlyph size={13} />
                  مُذَكِّر
                </span>
              </div>
            )}
            <p className="widget-text selectable">{item.text}</p>
            {!compactMode && item.source && <p className="widget-source">{item.source}</p>}
          </div>
        ) : (
          <div className="widget-empty">
            <span className="widget-empty-icon">
              <PenLine size={20} />
            </span>
            <span className="widget-empty-title">لا يوجد محتوى مفعّل</span>
            <span className="widget-empty-desc">أضف محتوى من إعدادات الويدجت ليظهر هنا</span>
          </div>
        )}
      </article>
    </div>
  );
}
