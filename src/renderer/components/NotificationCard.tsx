import type { CSSProperties } from 'react';
import { BookMarked, PenLine, X } from 'lucide-react';
import type { NotificationAppearance, PositionId } from '../../shared/types';
import { cx, hexToRgba } from '../lib/utils';
import { BrandGlyph } from './BrandGlyph';

export interface NotificationCardProps {
  text: string;
  categoryLabel: string;
  kindLabel: string;
  isPersonal: boolean;
  source?: string;
  appearance: NotificationAppearance;
  mode: 'preview' | 'overlay';
  position?: PositionId;
  leaving?: boolean;
  durationMs?: number;
  progressKey?: number;
  onClose?: () => void;
}

export function notificationCardStyle(appearance: NotificationAppearance): CSSProperties {
  const a = appearance;
  const shadow = 0.26 + (a.shadowIntensity / 100) * 0.42;
  const shadowY = 14 + (a.shadowIntensity / 100) * 18;
  const shadowBlur = 26 + (a.shadowIntensity / 100) * 44;
  const vars: Record<string, string> = {
    '--n-width': `${a.width}px`,
    '--n-bg': hexToRgba(a.backgroundColor, a.backgroundOpacity),
    '--n-text': a.textColor,
    '--n-accent': a.accentColor,
    '--n-border': a.borderColor,
    '--n-radius': `${a.cornerRadius}px`,
    '--n-font': `'${a.fontFamily}', 'IBM Plex Sans Arabic', 'Segoe UI', sans-serif`,
    '--n-size': `${a.fontSize}px`,
    '--n-weight': String(a.fontWeight),
    '--n-pad': `${a.padding}px`,
    '--n-muted': hexToRgba(a.textColor, 0.64),
    '--n-accent-soft': hexToRgba(a.accentColor, 0.14),
    '--n-accent-border': hexToRgba(a.accentColor, 0.36),
    '--n-accent-line': hexToRgba(a.accentColor, 0.48),
    '--n-accent-glow': hexToRgba(a.accentColor, 0.12),
    '--n-hairline': hexToRgba(a.accentColor, 0.055),
    '--n-shadow': `0 ${shadowY.toFixed(0)}px ${shadowBlur.toFixed(0)}px rgba(0, 0, 0, ${shadow.toFixed(2)}), 0 2px 6px rgba(0, 0, 0, 0.28)`,
  };
  return vars as CSSProperties;
}

export function NotificationCard({
  text,
  categoryLabel,
  isPersonal,
  source,
  appearance,
  mode,
  position = 'top-right',
  leaving = false,
  durationMs = 12000,
  progressKey = 0,
  onClose,
}: NotificationCardProps) {
  const a = appearance;
  const hasHeader = a.showBrand || a.showCategory || a.showClose;
  const style = notificationCardStyle(a);

  return (
    <article
      className={cx('notif-card', mode === 'preview' && 'is-preview', leaving && 'is-leaving')}
      style={style}
      data-position={position}
      data-interactive="true"
      dir="rtl"
      aria-label="إشعار ذكر"
    >
      <div className="notif-decor" aria-hidden="true" />
      <div className="notif-hairline" aria-hidden="true" />

      {hasHeader && (
        <header className="notif-head">
          <div className="notif-head-start">
            {a.showBrand && (
              <span className="notif-brand">
                <BrandGlyph size={16} />
                <span>مُذَكِّر</span>
              </span>
            )}
            {a.showCategory && (
              <span className={cx('notif-chip', isPersonal && 'is-personal')}>
                {isPersonal && <PenLine size={11} />}
                {categoryLabel}
              </span>
            )}
          </div>
          {a.showClose && (
            <button
              type="button"
              className="notif-close"
              aria-label="إغلاق الإشعار"
              title="إغلاق"
              onClick={onClose}
            >
              <X size={15} strokeWidth={2} />
            </button>
          )}
        </header>
      )}

      <div className="notif-body">
        <div className="notif-ornament" aria-hidden="true">
          <span />
          <i />
          <span />
        </div>
        <p className="notif-text selectable">{text}</p>
        {a.showSource && source && (
          <p className="notif-source">
            <BookMarked size={12} />
            <span>{source}</span>
          </p>
        )}
      </div>

      <div className="notif-progress" aria-hidden="true">
        {mode === 'overlay' ? (
          <span key={progressKey} style={{ animationDuration: `${Math.max(1000, durationMs)}ms` }} />
        ) : (
          <span className="is-static" />
        )}
      </div>
    </article>
  );
}
