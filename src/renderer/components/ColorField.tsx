interface ColorFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
}

export function ColorField({ label, value, onChange }: ColorFieldProps) {
  return (
    <label className="color-field">
      <span className="color-field-label">{label}</span>
      <span className="color-field-control">
        <span className="color-hex">{value.toUpperCase()}</span>
        <input
          type="color"
          className="color-input"
          value={value}
          aria-label={label}
          onChange={(event) => onChange(event.target.value.toUpperCase())}
        />
      </span>
    </label>
  );
}
