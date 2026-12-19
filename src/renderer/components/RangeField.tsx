import type { CSSProperties } from 'react';

interface RangeFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  formatValue?: (value: number) => string;
  ariaLabel?: string;
}

export function RangeField({ label, value, min, max, step = 1, onChange, formatValue, ariaLabel }: RangeFieldProps) {
  const clamped = Math.min(max, Math.max(min, value));
  const percent = max === min ? 0 : ((clamped - min) / (max - min)) * 100;
  return (
    <label className="range-field">
      <span className="range-head">
        <span className="range-name">{label}</span>
        <span className="range-value">{formatValue ? formatValue(clamped) : clamped}</span>
      </span>
      <input
        type="range"
        className="range"
        min={min}
        max={max}
        step={step}
        value={clamped}
        aria-label={ariaLabel ?? label}
        onChange={(event) => onChange(Number(event.target.value))}
        style={{ '--fill': `${percent}%` } as CSSProperties}
      />
    </label>
  );
}
