export function Logo({ className }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 align-middle ${className ?? ''}`}>
      <img
        src="./icons/logo-mark.png"
        alt=""
        aria-hidden="true"
        className="h-8 w-8 shrink-0 rounded-lg border border-line/70 object-cover"
      />
      <span className="font-display text-[22px] font-bold leading-none tracking-[0.14em]">ATLYS</span>
    </span>
  );
}
