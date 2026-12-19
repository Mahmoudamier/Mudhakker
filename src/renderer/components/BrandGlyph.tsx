interface BrandGlyphProps {
  size?: number;
  className?: string;
}

/** Minimal mihrab-arch mark derived from the app icon. */
export function BrandGlyph({ size = 18, className }: BrandGlyphProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
      style={{ flex: 'none' }}
    >
      <path
        d="M4.8 20.2V10.9c0-2.9 2.3-4.9 7.2-7.5 4.9 2.6 7.2 4.6 7.2 7.5v9.3"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M12 10.2l2.5 3.3-2.5 3.3-2.5-3.3z" fill="currentColor" />
    </svg>
  );
}
