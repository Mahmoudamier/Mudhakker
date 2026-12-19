import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createRoot } from 'react-dom/client';
import type { AppState } from '../shared/types';
import { getEnabledWidgetItems } from '../shared/schedule';
import { WidgetCard } from './components/WidgetCard';
import './styles/fonts.css';
import './styles/base.css';
import './styles/cards.css';
import './styles/widget.css';

function WidgetApp() {
  const [state, setState] = useState<AppState | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragActive = useRef(false);

  useEffect(() => {
    const api = window.mudhakker;
    let mounted = true;
    void api.getBootstrap().then((boot) => {
      if (mounted) setState(boot.state);
    });
    const off = api.onState((next) => setState(next));
    return () => {
      mounted = false;
      off();
    };
  }, []);

  const current = useMemo(() => {
    if (!state) return null;
    const enabled = getEnabledWidgetItems(state.widgetItems);
    const w = state.settings.widget;
    const anchor = w.pinnedId ?? w.currentId;
    return enabled.find((i) => i.id === anchor) ?? enabled[0] ?? null;
  }, [state]);

  const handlePointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    dragActive.current = true;
    setDragging(true);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // ignore
    }
    window.mudhakker.widgetDragStart();
  }, []);

  const finishDrag = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragActive.current) return;
    dragActive.current = false;
    setDragging(false);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // ignore
    }
    window.mudhakker.widgetDragEnd();
  }, []);

  const cancelDrag = useCallback(() => {
    if (!dragActive.current) return;
    dragActive.current = false;
    setDragging(false);
    window.mudhakker.widgetDragEnd();
  }, []);

  if (!state) return <div className="widget-overlay-root" />;

  const { widget, widgetAppearance } = state.settings;
  const enabledCount = state.widgetItems.filter((i) => i.enabled).length;

  return (
    <div className="widget-overlay-root">
      <WidgetCard
        item={current}
        appearance={widgetAppearance}
        compactMode={widget.compactMode}
        mode="overlay"
        pinned={Boolean(widget.pinnedId)}
        dragging={dragging}
        onPrev={() => void window.mudhakker.widgetPrev()}
        onNext={() => void window.mudhakker.widgetNext()}
        onTogglePin={() => void window.mudhakker.widgetSetPinned(widget.pinnedId ? null : current?.id ?? null)}
        onHide={() => void window.mudhakker.widgetHide()}
        onSettings={() => void window.mudhakker.widgetOpenSettings()}
        onDragPointerDown={handlePointerDown}
        onDragPointerUp={finishDrag}
        onDragPointerCancel={finishDrag}
        onDragLostCapture={cancelDrag}
      />
      <span className="sr-only" aria-live="polite">
        {enabledCount > 0 ? `الويدجت يعرض ${current ? 'محتوى محدد' : 'لا شيء'}` : 'لا يوجد محتوى مفعّل'}
      </span>
    </div>
  );
}

createRoot(document.getElementById('root') as HTMLElement).render(<WidgetApp />);
