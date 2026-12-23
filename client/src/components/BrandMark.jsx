/** Shared RostIfy logo mark used on login, splash and app shell. */
export default function BrandMark({ size = 20 }) {
  return (
    <span className="brand-mark" aria-hidden="true">
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
        <path d="M5 7h14" />
        <path d="M5 12h9" />
        <path d="M5 17h12" />
        <circle cx="18.5" cy="12" r="1.5" fill="currentColor" stroke="none" />
      </svg>
    </span>
  );
}
