export function Logo({ className }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className ?? ''}`}>
      <svg viewBox="0 0 64 64" className="h-7 w-7" aria-hidden="true">
        <rect x="10" y="22" width="7" height="20" rx="2" fill="rgb(var(--accent))" />
        <rect x="18" y="17" width="7" height="30" rx="2" fill="rgb(var(--accent))" />
        <rect x="26" y="29" width="12" height="6" fill="rgb(var(--ink))" />
        <rect x="39" y="17" width="7" height="30" rx="2" fill="rgb(var(--accent))" />
        <rect x="47" y="22" width="7" height="20" rx="2" fill="rgb(var(--accent))" />
      </svg>
      <span className="font-display text-[22px] font-bold tracking-wide">IRONLOG</span>
    </span>
  );
}
