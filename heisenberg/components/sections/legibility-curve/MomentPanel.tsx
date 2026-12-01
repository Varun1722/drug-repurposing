import type { Milestone } from "./content";

type Props = {
  milestone: Milestone;
  onClose: () => void;
};

/**
 * Caption region, state B (a year is selected). The parent keys this by year
 * so the fade-in replays on every selection.
 */
export function MomentPanel({ milestone, onClose }: Props) {
  const { year, label, listDetail, story } = milestone;
  return (
    <div
      aria-live="polite"
      className="relative grid gap-x-6 gap-y-4 pr-10 motion-safe:animate-fade-in tablet:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] tablet:gap-x-12"
    >
      <div>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="font-mono text-body-lg text-green tablet:text-headline-3">
            {year}
          </span>
          <h3 className="text-headline-3 text-fg">{label}</h3>
        </div>
        <p className="mt-2 text-body text-fg-muted">{listDetail}</p>
      </div>
      <div className="max-w-4xl">
        <p className="text-body text-fg-secondary tablet:text-body-lg">
          {story.summary}
        </p>
        <a
          href={story.sourceHref}
          target="_blank"
          rel="noreferrer noopener"
          className="mt-4 inline-flex items-center gap-1.5 font-mono text-label-mono text-green transition-opacity hover:opacity-70 tablet:mt-6"
        >
          {story.sourceLabel}
          <svg
            width="10"
            height="10"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M4 12L12 4M12 4H6M12 4V10"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </a>
      </div>
      <button
        type="button"
        aria-label="Close moment"
        className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center rounded-full text-fg-muted outline-[#c9d4e4] transition-colors hover:bg-white/5 hover:text-fg focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
        onClick={onClose}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M18 6L6 18M6 6L18 18"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
    </div>
  );
}
