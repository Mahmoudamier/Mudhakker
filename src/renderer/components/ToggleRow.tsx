import type { ReactNode } from 'react';
import { Switch } from './Switch';

interface ToggleRowProps {
  title: string;
  description?: ReactNode;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  leading?: ReactNode;
  trailing?: ReactNode;
}

export function ToggleRow({ title, description, checked, onChange, disabled = false, leading, trailing }: ToggleRowProps) {
  return (
    <div className={`toggle-row${disabled ? ' is-disabled' : ''}`}>
      {leading && <span className="toggle-row-leading">{leading}</span>}
      <div className="toggle-row-text">
        <div className="toggle-row-title">
          {title}
          {trailing}
        </div>
        {description && <div className="toggle-row-desc">{description}</div>}
      </div>
      <Switch checked={checked} onChange={onChange} label={title} disabled={disabled} />
    </div>
  );
}
