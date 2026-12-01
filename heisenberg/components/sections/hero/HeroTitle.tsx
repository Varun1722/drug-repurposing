import { Fragment, type CSSProperties } from "react";

interface HeroTitleProps {
  /** Rows separated by "\n"; each row is split into words, each word into letters. */
  text: string;
}

interface Letter {
  ch: string;
  delayMs: number;
}
interface Row {
  delayMs: number;
  words: Letter[][];
}

/**
 * letter-delay = 60ms + 38ms * i + 700ms * row   (i = letter index across the
 * whole headline, spaces excluded); row-delay = delay of that row's first
 * letter. Row delays come out at 60 / 1102 / 2296 ms; the last glyph finishes
 * at 2562 + 440 = 3002 ms.
 */
function buildRows(text: string): Row[] {
  let i = 0;
  return text.split("\n").map((row, r) => {
    const delayMs = 60 + 38 * i + 700 * r;
    const words = row
      .split(" ")
      .map((word) =>
        Array.from(word).map((ch) => ({ ch, delayMs: 60 + 38 * i++ + 700 * r })),
      );
    return { delayMs, words };
  });
}

const delayVar = (name: "--row-delay" | "--letter-delay", ms: number) =>
  ({ [name]: `${ms}ms` }) as CSSProperties;

/**
 * Headline with the source's per-letter reveal. Pure markup — the animation is
 * CSS-only (hero.css) driven by the inline delay variables. The full sentence
 * is duplicated in an `sr-only` span (the h1's accessible name); the visual
 * copy is `aria-hidden`.
 */
export function HeroTitle({ text }: HeroTitleProps) {
  const rows = buildRows(text);
  const srText = text.split("\n").join(" ");

  return (
    <h1 className="text-pretty font-display text-display font-normal text-[var(--glass-stage-fg)] phone:text-display-md tablet:text-display-lg lg:text-display-xl">
      <span className="sr-only">{srText}</span>
      <span aria-hidden="true" className="block">
        {rows.map((row, r) => (
          <span
            className="hero-row"
            style={delayVar("--row-delay", row.delayMs)}
            key={r}
          >
            <span className="hero-row-clip">
              <span className="hero-row-inner">
                {row.words.map((letters, wi) => (
                  <Fragment key={wi}>
                    {wi > 0 ? " " : null}
                    <span className="inline-block whitespace-nowrap">
                      {letters.map((letter, li) => (
                        <span
                          className="hero-letter"
                          style={delayVar("--letter-delay", letter.delayMs)}
                          key={li}
                        >
                          {letter.ch}
                        </span>
                      ))}
                    </span>
                  </Fragment>
                ))}
              </span>
            </span>
          </span>
        ))}
      </span>
    </h1>
  );
}
