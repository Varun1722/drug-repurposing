"use client";

import { DropdownMenu } from "radix-ui";
import { useChatShell } from "./ChatShellProvider";
import { CHAT_APP } from "./content";
import { CentralIcon, type CentralIconName } from "./icons";
import { RESEARCH_MENU_CONTENT, RESEARCH_MENU_ITEM } from "./menu-styles";

/**
 * The two pills under the composer in Scientific Report mode — workflow tier
 * ("Standard" / "Pro") and autonomy ("Steering" / "Smart" / "Autonomous") —
 * class strings verbatim from chat.bio.xyz/chat (docs/specs/chat-scientific-report.spec.md).
 * Each opens a Radix dropdown below it (`side=bottom align=end sideOffset=4`,
 * flipping to the top on collision); picking a row swaps the pill's label and
 * icon and closes the menu. Nothing else reacts to the choice — the source's
 * run view is not captured, so the mock reply ignores it.
 */

const PILL =
  "flex cursor-pointer items-center gap-1.5 rounded-lg border border-border/50 bg-muted/50 px-2.5 py-1.5 font-medium text-muted-foreground text-xs transition-all duration-200 hover:bg-muted/80 hover:text-foreground";

type Option = {
  readonly id: string;
  readonly label: string;
  readonly icon: CentralIconName;
  readonly iconClass: string;
  readonly description: string;
  readonly duration?: string;
};

function PillMenu({
  options,
  value,
  onChange,
  widthClass,
  usage,
  footer,
}: {
  options: readonly Option[];
  value: string;
  onChange: (id: string) => void;
  widthClass: string;
  /** Right-aligned meta on each row (autonomy menu only). */
  usage?: string;
  /** Funds note under the rows (autonomy menu only). */
  footer?: string;
}) {
  const { portalContainer } = useChatShell();
  const current = options.find((o) => o.id === value) ?? options[0];

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button type="button" data-slot="dropdown-menu-trigger" className={PILL}>
          <CentralIcon name={current.icon} className={`h-3.5 w-3.5 ${current.iconClass}`} />
          <span>{current.label}</span>
          <CentralIcon name="IconChevronBottom" className="ml-0.5 h-3 w-3 opacity-60" />
        </button>
      </DropdownMenu.Trigger>

      <DropdownMenu.Portal container={portalContainer}>
        <DropdownMenu.Content
          side="bottom"
          align="end"
          sideOffset={4}
          className={`${RESEARCH_MENU_CONTENT} ${widthClass}`}
        >
          {options.map((o) => (
            <DropdownMenu.Item
              key={o.id}
              onSelect={() => onChange(o.id)}
              className={`${RESEARCH_MENU_ITEM}${o.id === value ? " bg-muted" : ""}`}
            >
              <div className="flex w-full items-center gap-2">
                <CentralIcon name={o.icon} className={`h-4 w-4 ${o.iconClass}`} />
                <span className="font-medium">{o.label}</span>
                {o.duration && (
                  <span className="text-muted-foreground text-xs">{o.duration}</span>
                )}
                {usage && (
                  <span className="ml-auto text-muted-foreground text-xs">{usage}</span>
                )}
              </div>
              <p className="pl-6 text-muted-foreground text-xs">{o.description}</p>
            </DropdownMenu.Item>
          ))}
          {footer && (
            <div className="mt-1 border-border/50 border-t px-3 py-2.5">
              <div className="flex items-start gap-2">
                <CentralIcon
                  name="IconCircleInfo"
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground"
                />
                <p className="text-[11px] text-muted-foreground leading-relaxed">{footer}</p>
              </div>
            </div>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function ResearchPills({
  depth,
  onDepthChange,
  autonomy,
  onAutonomyChange,
}: {
  depth: string;
  onDepthChange: (id: string) => void;
  autonomy: string;
  onAutonomyChange: (id: string) => void;
}) {
  const { research } = CHAT_APP;
  return (
    <div className="mt-3 flex animate-fade-in flex-wrap items-center justify-center gap-2">
      <PillMenu
        options={research.depth.options}
        value={depth}
        onChange={onDepthChange}
        widthClass="w-64"
      />
      <PillMenu
        options={research.autonomy.options}
        value={autonomy}
        onChange={onAutonomyChange}
        widthClass="w-72"
        usage={research.autonomy.usage}
        footer={research.autonomy.fundsNote}
      />
    </div>
  );
}
