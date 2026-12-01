import { DesktopStageFlow } from "./DesktopStageFlow";
import { MobileStageList } from "./MobileStageList";
import { TerminalLine } from "./TerminalLine";
import { SUBTITLE, TITLE } from "./content";

/**
 * "From prompt to vial, one pipeline" — `#pipeline`.
 *
 * Two parallel DOM trees inside the panel, exactly one visible at a time,
 * hard-switched at `tablet:` (800px; 768px still shows the list):
 *   - `<ul>` list           (`tablet:hidden`)
 *   - flow row + canvas loop (`hidden … tablet:flex`)
 * Server component; the client boundary starts at `IterativeLoopGroup`.
 */
export function Pipeline() {
  return (
    <section
      id="pipeline"
      className="py-16 phone:py-20 tablet:py-45 px-3 tablet:px-8 lg:px-4 "
    >
      <div className="mx-auto w-full max-w-[1440px]">
        {/* font-light → font-normal: TWK Everett only ships 400/700, so the
            source's 300 paints Regular; Space Grotesk needs 400 to match. */}
        <h2 className="max-w-none text-balance text-headline-1 font-normal text-[var(--pl-fg)] tablet:max-w-4xl tablet:text-headline-1-lg">
          {TITLE}
        </h2>
        <p className="mt-3 max-w-lg text-body text-[var(--pl-fg-secondary)]">
          {SUBTITLE}
        </p>
        <div className="mt-8 overflow-visible rounded-[6px] border border-[color:var(--pl-border)] phone:mt-10">
          <MobileStageList />
          <DesktopStageFlow />
          <TerminalLine />
        </div>
      </div>
    </section>
  );
}
