import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { cx } from '../lib/utils';

interface FitPreviewProps {
  children: ReactNode;
  className?: string;
}

/**
 * Scales its child down (never up) to fit the available width while preserving
 * the exact pixel layout of the real overlay window.
 */
export function FitPreview({ children, className }: FitPreviewProps) {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState({ scale: 1, height: 0 });

  useLayoutEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;

    const update = () => {
      const avail = outer.clientWidth;
      const iw = inner.offsetWidth;
      const ih = inner.offsetHeight;
      if (!avail || !iw || !ih) return;
      const scale = Math.min(1, avail / iw);
      const nextHeight = Math.ceil(ih * scale);
      setLayout((prev) =>
        Math.abs(prev.scale - scale) < 0.002 && Math.abs(prev.height - nextHeight) <= 1
          ? prev
          : { scale, height: nextHeight },
      );
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(outer);
    observer.observe(inner);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={outerRef} className={cx('fit-preview', className)} style={{ height: layout.height || undefined }}>
      <div
        ref={innerRef}
        className="fit-preview-inner"
        style={{ transform: `translateX(-50%) scale(${layout.scale})` }}
      >
        {children}
      </div>
    </div>
  );
}
