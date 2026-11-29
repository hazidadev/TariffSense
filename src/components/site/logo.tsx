export function LogoMark({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="9" className="fill-primary" />
      <path d="M17.5 5 9 18h6l-1.5 9L23 13.5h-6.2L17.5 5Z" className="fill-primary-foreground" />
    </svg>
  );
}
