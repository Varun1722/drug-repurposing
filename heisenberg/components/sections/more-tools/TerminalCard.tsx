import { CommandCaret } from "./CommandCaret";
import { COMMAND, STATS } from "./content";

/** Static terminal strip: prompt + command (blinking caret) and the stat row. */
export function TerminalCard() {
  return (
    <div className="mt-8 rounded-[6px] border border-[color:var(--de-border)] bg-[var(--de-panel-bg)]">
      <div className="flex flex-col gap-2 p-3 font-mono text-label-mono text-[var(--de-fg-secondary)] tablet:flex-row tablet:items-center tablet:justify-between tablet:p-4">
        <p className="min-w-0 break-words leading-relaxed">
          <span className="text-[var(--de-green)]">$</span>{" "}
          <span className="break-all phone:break-words">{COMMAND}</span>
          <CommandCaret />
        </p>
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-label-mono uppercase text-[var(--de-fg-muted)]">
          {STATS.map((stat) => (
            <span key={stat.label}>
              <span className="text-[var(--de-fg)]">{stat.value}</span>{" "}
              {stat.label}
            </span>
          ))}
        </p>
      </div>
    </div>
  );
}
