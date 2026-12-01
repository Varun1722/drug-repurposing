import { TOOLS } from "./content";

/**
 * Bordered tool tiles. The frame clips (`overflow-hidden`) a grid pulled 1px
 * up/left (`-ml-px -mt-px`); each tile carries only `border-l border-t`, so
 * the frame's own border draws the outer edge and the tiles' borders draw the
 * interior dividers. Load-bearing for pixel parity — do not swap for gap/divide.
 */
export function ToolGrid() {
  return (
    <div className="mt-3 overflow-hidden rounded-[6px] border border-[color:var(--de-border)]">
      <div className="-ml-px -mt-px grid grid-cols-2 tablet:grid-cols-4">
        {TOOLS.map(({ eyebrow, title, icon: Icon, color }) => (
          <div
            key={title}
            className="flex aspect-square min-h-0 flex-col border-l border-t border-[color:var(--de-border)] bg-[var(--de-bg)] p-4 tablet:aspect-auto tablet:min-h-64 tablet:p-8"
          >
            <div
              className="flex h-[50px] w-[50px] items-center justify-center rounded-[8px]"
              style={{
                backgroundColor: `color-mix(in srgb, ${color} 22%, #000)`,
              }}
            >
              <Icon
                size={20}
                strokeWidth={1.5}
                style={{ color }}
                aria-hidden="true"
              />
            </div>
            <div className="mt-auto">
              <p className="font-mono text-label-mono leading-tight uppercase text-[var(--de-fg-muted)] tablet:text-label-mono">
                {eyebrow}
              </p>
              {/* font-medium -> font-normal: TWK Everett has no 500, so the source paints Regular 400 */}
              <h3 className="mt-2 text-headline-3 font-normal leading-tight text-[var(--de-fg)] [overflow-wrap:anywhere]">
                {title}
              </h3>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
