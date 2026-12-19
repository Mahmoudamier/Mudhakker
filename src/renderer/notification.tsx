import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { NotificationPayload } from '../shared/types';
import { NotificationCard } from './components/NotificationCard';
import { OVERLAY_SHADOW_MARGIN } from '../shared/constants';
import './styles/fonts.css';
import './styles/base.css';
import './styles/cards.css';
import './styles/overlay.css';

function OverlayApp() {
  const [payload, setPayload] = useState<NotificationPayload | null>(null);
  const [showKey, setShowKey] = useState(0);
  const [leaving, setLeaving] = useState(false);
  // While measuring, the card must be laid out at its natural size (no viewport clamping),
  // otherwise a large card measured inside a small window would never grow the window.
  const [ready, setReady] = useState(false);
  const ignoringRef = useRef(true);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const latestToken = useRef(0);
  const readyRef = useRef(false);

  useEffect(() => {
    const api = window.mudhakker;
    const offShow = api.onNotificationShow((next) => {
      const token = ++latestToken.current;
      latestToken.current = token;
      readyRef.current = false;
      ignoringRef.current = true;
      setLeaving(false);
      setReady(false);
      setPayload(next);
      setShowKey((k) => k + 1);
    });
    const offHide = api.onNotificationHide(() => {
      if (!readyRef.current) return;
      const token = latestToken.current;
      setLeaving(true);
      window.setTimeout(() => {
        if (latestToken.current === token) api.notifyHidden();
      }, 215);
    });
    return () => {
      offShow();
      offHide();
    };
  }, []);

  const measure = useCallback(() => {
    const card = cardRef.current?.querySelector<HTMLElement>('.notif-card');
    if (!card) return null;
    return {
      width: Math.ceil(card.offsetWidth) + OVERLAY_SHADOW_MARGIN * 2,
      height: Math.ceil(card.offsetHeight) + OVERLAY_SHADOW_MARGIN * 2,
    };
  }, []);

  // Once the card is rendered, wait for fonts, measure it, then tell the main process to show.
  useEffect(() => {
    if (!payload) return;
    const token = latestToken.current;
    let cancelled = false;
    let observer: ResizeObserver | null = null;

    const run = async () => {
      try {
        await document.fonts.ready;
      } catch {
        // ignore
      }
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      if (cancelled || token !== latestToken.current) return;
      const size = measure();
      if (!size) return;
      readyRef.current = true;
      window.mudhakker.notifyReady(size);
      // Allow viewport clamping only after the window has been sized to the card.
      requestAnimationFrame(() => {
        if (!cancelled && token === latestToken.current) setReady(true);
      });

      const card = cardRef.current?.querySelector<HTMLElement>('.notif-card');
      if (card && typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(() => {
          if (cancelled || token !== latestToken.current || !readyRef.current) return;
          const next = measure();
          if (next) window.mudhakker.notifyResize(next);
        });
        observer.observe(card);
      }
    };
    void run();

    return () => {
      cancelled = true;
      observer?.disconnect();
    };
  }, [payload, showKey, measure]);

  const handleMouseMove = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target as Element | null;
    const interactive = Boolean(target?.closest?.('[data-interactive]'));
    if (interactive === !ignoringRef.current) return;
    ignoringRef.current = !interactive;
    window.mudhakker.setIgnoreMouse(!interactive);
  }, []);

  const handleMouseLeave = useCallback(() => {
    if (ignoringRef.current) return;
    ignoringRef.current = true;
    window.mudhakker.setIgnoreMouse(true);
  }, []);

  if (!payload) return <div className="overlay-root" />;

  const animation = payload.appearance.animation;
  const stageClass = [
    'overlay-stage',
    animation !== 'none' ? `enter-${animation}` : '',
    leaving ? 'is-leaving' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={`overlay-root${ready ? ' is-ready' : ''}`}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      <div className={stageClass} ref={stageRef} key={showKey}>
        <div ref={cardRef} className="overlay-card-wrap">
          <NotificationCard
            text={payload.text}
            categoryLabel={payload.categoryLabel}
            kindLabel={payload.kindLabel}
            isPersonal={payload.isPersonal}
            source={payload.source}
            appearance={payload.appearance}
            mode="overlay"
            position={payload.position}
            durationMs={payload.durationMs}
            progressKey={showKey}
            onClose={() => window.mudhakker.notifyDismiss()}
          />
        </div>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root') as HTMLElement).render(<OverlayApp />);
