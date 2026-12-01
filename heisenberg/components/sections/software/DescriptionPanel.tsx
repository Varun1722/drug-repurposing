import { FileText } from "lucide-react";
import {
  ACCENT_BG_CLASS,
  ACCENT_TEXT_CLASS,
  ACCENT_VAR,
  findEngine,
  findFilter,
  OVERVIEW_CONTENT,
  type Engine,
  type FilterItem,
  type SelectionId,
  type TextSegment,
} from "./content";

/**
 * Right-column description panel — desktop/tablet only (`hidden
 * tablet:block`, spec: Layout §"Two-column detail explorer"). One shared
 * `selected` state picks one of 3 content templates: Overview (idle
 * default) / Engine / Filter. Panel background resolves transparent on
 * the live site (`bg-[var(--de-panel)]` is an undefined token there —
 * intentionally not replicated with an invented fill, per spec Colors
 * §Backgrounds); the visible boundary is the border alone.
 */
export function DescriptionPanel({
  selected,
}: {
  selected: SelectionId | null;
}) {
  const engine = findEngine(selected);
  const filter = findFilter(selected);

  return (
    <div className="hidden rounded-[6px] border border-[var(--de-border)] p-4 tablet:block">
      {engine ? (
        <EnginePanel engine={engine} />
      ) : filter ? (
        <FilterPanel filter={filter} />
      ) : (
        <OverviewContent />
      )}
    </div>
  );
}

function ResourceLink({
  href,
  children,
  className,
}: {
  href: string;
  children: React.ReactNode;
  className: string;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex items-center gap-1 underline-offset-2 hover:underline ${className}`}
    >
      {children}
      <FileText aria-hidden="true" className="size-3" strokeWidth={1.75} />
    </a>
  );
}

function Divider() {
  return <div className="my-4 h-px bg-[var(--de-border-subtle)]" />;
}

/** Idle/mount default — also reused verbatim by the mobile static card. */
export function OverviewContent() {
  return (
    <div>
      <p className="font-mono text-[12px] leading-[16px] tracking-[1.68px] uppercase text-bios-muted tablet:text-[11px] tablet:leading-[14.6667px] tablet:tracking-[1.54px]">
        {OVERVIEW_CONTENT.eyebrow}
      </p>
      <p className="mt-1 font-sans text-[20px] leading-[27.5px] text-bios-fg tablet:text-[18px] tablet:leading-[24.75px]">
        {OVERVIEW_CONTENT.tagline}
      </p>
      <Divider />
      <p className="font-sans text-[16px] leading-[27.2px] text-bios-muted tablet:text-[14px] tablet:leading-[22.75px]">
        {OVERVIEW_CONTENT.paragraph}
      </p>
      <p className="mt-4 font-mono text-[12px] leading-[16px] tracking-normal text-bios-muted tablet:text-[11px] tablet:leading-[14.6667px]">
        {OVERVIEW_CONTENT.hint}
      </p>
    </div>
  );
}

function EnginePanel({ engine }: { engine: Engine }) {
  const accentText = ACCENT_TEXT_CLASS[engine.accentVar];
  const accentBg = ACCENT_BG_CLASS[engine.accentVar];
  const accentVarRef = `var(${ACCENT_VAR[engine.accentVar]})`;

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        {engine.panel.href ? (
          <ResourceLink
            href={engine.panel.href}
            className={`font-mono text-[18px] leading-[24.75px] ${accentText}`}
          >
            {engine.name}
          </ResourceLink>
        ) : (
          <p className={`font-mono text-[18px] leading-[24.75px] ${accentText}`}>
            {engine.name}
          </p>
        )}
        <span
          className={`mt-1.5 size-2 shrink-0 rounded-full ${accentBg}`}
          style={{ boxShadow: `0 0 6px 0 ${accentVarRef}` }}
        />
      </div>
      <p className="mt-1 font-mono text-[12px] leading-[16px] tracking-[1.68px] uppercase text-bios-muted tablet:text-[11px] tablet:leading-[14.6667px] tablet:tracking-[1.54px]">
        {engine.panel.eyebrow}
      </p>
      <Divider />
      <p className="font-sans text-[16px] leading-[27.2px] text-bios-muted tablet:text-[14px] tablet:leading-[22.75px]">
        {engine.panel.description}
      </p>
    </div>
  );
}

function ModelsToolsValue({ segments }: { segments: TextSegment[] }) {
  return (
    <>
      {segments.map((seg, i) =>
        seg.href ? (
          <ResourceLink key={i} href={seg.href} className="text-bios-green">
            {seg.text}
          </ResourceLink>
        ) : (
          <span key={i}>{seg.text}</span>
        ),
      )}
    </>
  );
}

function FilterPanel({ filter }: { filter: FilterItem }) {
  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <p className="font-sans text-[20px] leading-[27.5px] text-bios-fg tablet:text-[18px] tablet:leading-[22.5px]">
          {filter.panel.heading}
        </p>
        <span className="shrink-0 rounded-md border border-[var(--de-border)] px-2 py-1 font-mono text-[11px] leading-[16.5px] tracking-[1.1px] uppercase text-bios-muted tablet:text-[10px] tablet:leading-[15px] tablet:tracking-[1px]">
          {filter.panel.badge}
        </span>
      </div>
      {filter.panel.subtitle && (
        <p className="mt-1 font-mono text-[12px] leading-[16px] tracking-[1.68px] uppercase text-bios-green tablet:text-[10px] tablet:leading-[13.3333px] tablet:tracking-[1.4px]">
          {filter.panel.subtitle}
        </p>
      )}
      <Divider />
      <dl className="flex flex-col gap-4">
        <div>
          <dt className="font-mono text-[12px] leading-[16px] tracking-[1.68px] uppercase text-bios-muted tablet:text-[10px] tablet:leading-[13.3333px] tablet:tracking-[1.4px]">
            Models / Tools
          </dt>
          <dd className="mt-1 font-sans text-[16px] leading-[27.2px] text-bios-muted tablet:text-[14px] tablet:leading-[22.75px]">
            <ModelsToolsValue segments={filter.panel.modelsTools} />
          </dd>
        </div>
        <div>
          <dt className="font-mono text-[12px] leading-[16px] tracking-[1.68px] uppercase text-bios-muted tablet:text-[10px] tablet:leading-[13.3333px] tablet:tracking-[1.4px]">
            Key metrics
          </dt>
          <dd className="mt-1 font-sans text-[16px] leading-[27.2px] text-bios-muted tablet:text-[14px] tablet:leading-[22.75px]">
            {filter.panel.keyMetrics}
          </dd>
        </div>
        <div>
          <dt className="font-mono text-[12px] leading-[16px] tracking-[1.68px] uppercase text-bios-muted tablet:text-[10px] tablet:leading-[13.3333px] tablet:tracking-[1.4px]">
            Catches
          </dt>
          {/* Catches value is brighter fg, not muted — same metrics, spec: Typography §Text Treatments */}
          <dd className="mt-1 font-sans text-[16px] leading-[27.2px] text-bios-fg tablet:text-[14px] tablet:leading-[22.75px]">
            {filter.panel.catches}
          </dd>
        </div>
      </dl>
    </div>
  );
}
