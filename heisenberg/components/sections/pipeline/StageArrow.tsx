/**
 * Decorative "→" connector between stage cards. Deliberately a plain text
 * glyph (U+2192) in `font-mono`, NOT an icon: the source draws it via the
 * Red Hat Mono fallback face (advance ≈14.8px in a 12px box).
 */
export function StageArrow() {
  return (
    <span
      className="flex w-2 shrink-0 items-center justify-center self-center font-mono text-[10px] leading-none text-[color:var(--pl-fg-arrow)] phone:w-2.5 phone:text-[11px] tablet:w-3"
      aria-hidden="true"
    >
      →
    </span>
  );
}
