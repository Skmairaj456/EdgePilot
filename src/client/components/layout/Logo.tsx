/** A compass needle seen from above, with its leading edge lit. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path d="M12 2 3.5 21 12 16.6Z" fill="var(--fg)" />
      <path d="M12 2 20.5 21 12 16.6Z" fill="var(--accent)" />
    </svg>
  );
}
