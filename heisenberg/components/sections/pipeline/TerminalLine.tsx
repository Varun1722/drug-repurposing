/**
 * Static mono line under the flow. Mind the exact spacing: single space
 * after `$`, before `→`, and a trailing space after `ETA`. Quotes are
 * straight U+0022; the arrow is U+2192 (drawn by the Arial fallback face).
 */
export function TerminalLine() {
  return (
    <p className="break-words border-t border-[color:var(--pl-border)] px-3 py-3 font-mono text-label-mono leading-relaxed text-[var(--pl-fg-muted)] phone:px-4 tablet:px-6">
      <span className="text-[var(--pl-green)]">$</span>
      {' bios design "a stable GLP-1R agonist"'}
      <span className="text-[var(--pl-fg-secondary)]">
        {" → ETA "}
        <span className="text-[var(--pl-green)]">~50 min</span>
      </span>
    </p>
  );
}
