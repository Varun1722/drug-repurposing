import "./more-tools.css";
import { INTRO, LINK, TITLE } from "./content";
import { TerminalCard } from "./TerminalCard";
import { ToolGrid } from "./ToolGrid";

/**
 * "More useful tools for scientists" — 5th child of <main> (no id, per the
 * source). Static apart from the blinking caret in <CommandCaret />. Server
 * component; the section has no background of its own (body #050608 shows
 * through). See docs/specs/more-tools.spec.md.
 */
export function MoreTools() {
  return (
    <section className="px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-45">
      <div className="mx-auto w-full max-w-[1440px]">
        <div className="grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16">
          {/* font-light -> font-normal: TWK Everett has no 300, so the source paints Regular 400 */}
          <h2 className="text-balance text-headline-1 font-normal leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg">
            {TITLE}
          </h2>
          <div className="flex flex-col gap-6">
            <p className="max-w-[48ch] text-pretty text-body-lg leading-[1.72] text-fg-secondary">
              {INTRO}
            </p>
          </div>
        </div>

        <TerminalCard />
        <ToolGrid />

        <div className="mt-4 flex justify-end">
          <a
            href={LINK.href}
            target="_blank"
            rel="noopener noreferrer"
            className="whitespace-nowrap text-body text-fg-muted underline decoration-fg-muted/50 underline-offset-4 transition-colors hover:text-fg-secondary hover:decoration-fg-secondary"
          >
            {LINK.label} <span aria-hidden="true">→</span>
          </a>
        </div>
      </div>
    </section>
  );
}
