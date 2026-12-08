"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "./use-animation-activity";

/** Source alphabet, in order. */
const CHARS =
  String.raw`ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%&*-_=+<>?/|\~░▒▓`;

interface ScrambleNumberProps {
  text: string;
  /** ms after the IntersectionObserver fires (source: 90 * rowIndex). */
  startDelay?: number;
}

/**
 * The "01 / 02 / 03" index numerals: real digits from first paint, then a
 * one-shot rAF "decode" scramble the first time the numeral scrolls into view
 * (IO threshold 0.4, rootMargin bottom -6%). Character j locks to its real
 * glyph at 120 + j*(38 + floor(34*r1)) + floor(90*r2) ms after the scramble
 * starts. Never replays; reduced motion never observes and shows the real
 * text. The `invisible` sizer always holds the real text so the box never
 * resizes; the overlay paints one `inline-block` span per character.
 */
export function ScrambleNumber({ text, startDelay = 0 }: ScrambleNumberProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const [scrambled, setScrambled] = useState(text);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (reducedMotion) return;
    const el = ref.current;
    if (!el) return;

    let raf = 0;
    let runId = 0;
    let fired = false;

    const run = () => {
      const token = ++runId;
      cancelAnimationFrame(raf);
      const plan = [...text].map((ch, j) => ({
        ch,
        lockAt:
          ch === " "
            ? 0
            : 120 +
              j * (38 + Math.floor(34 * Math.random())) +
              Math.floor(90 * Math.random()),
      }));
      const t0 = performance.now() + startDelay;

      const frame = (now: number) => {
        if (token !== runId) return;
        const t = now - t0;
        if (t < 0) {
          // Still inside the start delay: keep showing the real text.
          raf = requestAnimationFrame(frame);
          return;
        }
        let done = true;
        const out = plan.map((p) => {
          if (p.ch === " " || t >= p.lockAt) return p.ch;
          done = false;
          return CHARS[Math.floor(Math.random() * CHARS.length)];
        });
        setScrambled(out.join(""));
        if (!done) raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting && !fired) {
          fired = true;
          run();
          io.disconnect();
        }
      },
      { threshold: 0.4, rootMargin: "0px 0px -6% 0px" },
    );
    io.observe(el);

    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
      runId++;
    };
  }, [text, startDelay, reducedMotion]);

  const shown = reducedMotion ? text : scrambled;

  return (
    <span
      ref={ref}
      className="relative inline-block shrink-0 whitespace-nowrap row-start-1 font-mono text-body tabular-nums text-[var(--dl-fg-muted)]"
      aria-hidden="true"
    >
      <span className="invisible block select-none whitespace-nowrap">
        {text}
      </span>
      <span className="absolute left-0 top-0 whitespace-nowrap">
        {[...shown].map((ch, i) => (
          <span key={i} className="inline-block">
            {ch}
          </span>
        ))}
      </span>
    </span>
  );
}
