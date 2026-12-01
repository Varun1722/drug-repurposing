"use client";

import { useEffect, useRef, useState } from "react";
import type { Stage } from "ngl";
import { useAnimationActivity } from "../hero/useAnimationActivity";
import { CHAT_AUTH, CHAT_MOLECULE } from "./content";

/**
 * Right panel of /login (docs/specs/chat-auth.spec.md §1.3, §5.4). Panel chrome
 * and the square stage box are the source's classes verbatim; the source's
 * three.js fluid + baked "B/OS" are replaced (D7) by a real ferritin cage drawn
 * with NGL and live "HOUSE" text.
 *
 * Structure: PDB 2FHA, human H-chain ferritin, an octahedral 24-mer. The file
 * is the unmodified RCSB entry (public/chat/2FHA.pdb); its REMARK 350 records
 * describe 24 operators, and `assembly: "BU1"` makes NGL draw all of them.
 * Waters and the two Ca²⁺ are not drawn (`sele: "protein"`).
 *
 * Same cost policy as HeroMolecule:
 *  - NGL (~800 KB) is dynamically imported on an idle callback, never on the
 *    critical path.
 *  - Mounted only at >= 768px; below that the panel is `display:none` anyway.
 *  - Spins only while the box is in view, the tab is visible and motion is not
 *    reduced; a stopped stage requests no frames.
 *
 * Light/dark: HeroMolecule relies on a black canvas + `mix-blend-mode: screen`,
 * which does nothing on a white panel. Here the stage background follows the
 * theme (white / black) and the host blends with `multiply` (light) / `screen`
 * (dark) — see chat-auth.css — so the canvas background vanishes and the
 * panel's glow shows through.
 */

const DESKTOP_QUERY = "(min-width: 768px)";

// HOUSE palette: green → blue along each chain, N- to C-terminus.
const GREEN = "#8edc87";
const BLUE = "#42a8d4";

const isDark = (el: Element | null) =>
  !!el?.closest(".chat-auth")?.classList.contains("dark");
const stageBackground = (el: Element | null) => (isDark(el) ? "black" : "white");

export function MoleculePanel() {
  const boxRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Stage | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [ready, setReady] = useState(false);
  const { active } = useAnimationActivity(boxRef);

  // Viewport gate (>= 768px), live-updating.
  useEffect(() => {
    const mq = window.matchMedia(DESKTOP_QUERY);
    const update = () => setEnabled(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // Create / destroy the NGL stage.
  useEffect(() => {
    if (!enabled) return;
    const host = hostRef.current;
    if (!host) return;

    let disposed = false;
    let stage: Stage | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let themeObserver: MutationObserver | null = null;

    const boot = async () => {
      const NGL = await import("ngl");
      if (disposed) return;

      stage = new NGL.Stage(host, {
        backgroundColor: stageBackground(host),
        tooltip: false, // decorative layer: no hover tooltips
        quality: "medium",
      });
      stageRef.current = stage;

      const component = await stage.loadFile(CHAT_MOLECULE.pdbUrl, {
        // the server labels .pdb as application/vnd.palm, so force the parser
        ext: "pdb",
        defaultRepresentation: false,
      });
      if (disposed || !component || !("addRepresentation" in component)) return;

      component.addRepresentation("cartoon", {
        sele: "protein",
        assembly: "BU1",
        colorScheme: "residueindex",
        colorScale: [GREEN, BLUE],
        aspectRatio: 4,
        subdiv: 8,
        opacity: 1,
      });

      stage.autoView(0); // frame the whole cage, no camera tween
      stage.setSpin(false); // the activity effect below decides
      stage.handleResize();

      resizeObserver = new ResizeObserver(() => stage?.handleResize());
      resizeObserver.observe(host);

      // The theme class lives on the `.chat-auth` wrapper (owned by the DOM,
      // not React): follow it so the stage background matches the blend mode.
      const wrapper = host.closest(".chat-auth");
      if (wrapper) {
        themeObserver = new MutationObserver(() =>
          stage?.setParameters({ backgroundColor: stageBackground(host) }),
        );
        themeObserver.observe(wrapper, {
          attributes: true,
          attributeFilter: ["class"],
        });
      }

      setReady(true);
    };

    // Keep NGL off the critical path: run boot() when the browser is idle.
    let cancelIdle: () => void;
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(() => void boot(), {
        timeout: 2000,
      });
      cancelIdle = () => window.cancelIdleCallback(id);
    } else {
      const id = window.setTimeout(() => void boot(), 300);
      cancelIdle = () => window.clearTimeout(id);
    }

    return () => {
      disposed = true;
      cancelIdle();
      resizeObserver?.disconnect();
      themeObserver?.disconnect();
      stageRef.current = null;
      setReady(false);
      // NGL's loader and representation builders keep running after we leave.
      // Disposing a stage that still has tasks pending destroys the signals
      // their completion then fires on, which throws "Cannot read properties of
      // undefined (reading 'length')" (seen when navigating away mid-load).
      // `tasks.onZeroOnce` runs the callback now if idle, else when it goes idle.
      const leaving = stage;
      leaving?.tasks.onZeroOnce(() => leaving.dispose());
    };
  }, [enabled]);

  // Spin only while active; a stopped stage requests no frames.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !ready) return;
    stage.setSpin(active);
  }, [active, ready]);

  return (
    <div className="relative hidden min-w-0 flex-1 flex-col md:flex">
      <section
        aria-hidden="true"
        className="relative flex min-h-0 flex-1 animate-panel-slide-in flex-col overflow-hidden rounded-[28px] border border-border bg-card h-full"
      >
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_80%_60%_at_50%_40%,var(--info)_0%,transparent_55%)] opacity-[0.07] dark:opacity-[0.12]" />
        <div className="relative flex min-h-0 flex-1 items-center justify-center px-6 py-10 md:px-10 lg:px-12">
          {/* `shrink-0` is the one deviation from the source's classes: its box
              holds a <canvas> with an inline pixel width, which gives the flex
              item a min-content width, so it never shrinks below its size
              (540px at 768–943px, where the panel is narrower and clips it).
              The clone's box has no such child, so say it explicitly. */}
          <div
            ref={boxRef}
            aria-hidden="true"
            className="chat-molecule-box relative aspect-square shrink-0 size-[min(480px,88vw)] sm:size-[min(540px,78vw)] lg:size-[min(620px,min(58vh,52vw))] xl:size-[min(680px,min(62vh,48vw))]"
          >
            {enabled && (
              <div
                className="chat-molecule"
                data-ready={ready ? "true" : "false"}
              >
                <div ref={hostRef} className="absolute inset-0" />
              </div>
            )}
            <span className="chat-molecule-wordmark">
              {CHAT_AUTH.panelWordmark}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
