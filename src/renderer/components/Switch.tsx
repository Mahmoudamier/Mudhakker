interface SwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
  small?: boolean;
}

export function Switch({ checked, onChange, label, disabled = false, small = false }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={small ? 'switch switch-sm' : 'switch'}
      onClick={() => onChange(!checked)}
    />
  );
}
