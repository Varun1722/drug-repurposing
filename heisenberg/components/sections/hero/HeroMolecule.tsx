"use client";

import { useEffect, useRef, useState } from "react";
import type { Stage } from "ngl";

/**
 * HeroMolecule — a real drug–target complex drawn with NGL on top of the
 * aurora gradient (the mesh gradient / rain / symbol layers are untouched).
 *
 * Structure: PDB 1HSG, HIV-1 protease (homodimer, chains A + B) bound to the
 * drug indinavir (ligand code MK1). Coordinates are the unmodified RCSB file
 * (public/hero/1HSG.pdb, https://www.rcsb.org/structure/1HSG); waters are
 * simply not drawn.
 *
 * Rendering:
 *  - protein  → translucent cartoon ribbon, chain A green / chain B blue
 *  - ligand   → ball-and-stick, amber carbons (element colours otherwise)
 *  - the canvas is opaque black and the wrapper uses `mix-blend-mode: screen`
 *    (see hero.css `.hero-molecule`): black adds nothing, so only the
 *    molecule lights up over the gradient — no reliance on WebGL alpha.
 *
 * Cost control (same policy as the rest of the hero):
 *  - NGL (~800 KB) is dynamically imported after mount, on an idle callback,
 *    so it never blocks first paint or the headline reveal.
 *  - Only mounted at >= 768px (mirrors the matrix-rain gate); phones keep the
 *    plain gradient.
 *  - The spin runs only while the hero is `active` (in view, tab visible, no
 *    reduced-motion). Otherwise NGL stops requesting frames entirely.
 */

const PDB_URL = "/hero/1HSG.pdb";
const DESKTOP_QUERY = "(min-width: 768px)";

// HOUSE palette (globals.css): green / blue / amber.
const CHAIN_A = "#8edc87";
const CHAIN_B = "#42a8d4";
const LIGAND_CARBON = "#f59e0b";

interface HeroMoleculeProps {
  active: boolean;
  reducedMotion: boolean;
}

export function HeroMolecule({ active, reducedMotion }: HeroMoleculeProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Stage | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [ready, setReady] = useState(false);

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

    const boot = async () => {
      const NGL = await import("ngl");
      if (disposed) return;

      stage = new NGL.Stage(host, {
        backgroundColor: "black",
        tooltip: false, // no hover tooltips: the layer is decorative
        quality: "medium",
      });
      stageRef.current = stage;

      // Chain A green, chain B blue, anything else amber.
      const proteinScheme = NGL.ColormakerRegistry.addSelectionScheme(
        [
          [CHAIN_A, ":A", undefined],
          [CHAIN_B, ":B", undefined],
          [LIGAND_CARBON, "*", undefined],
        ],
        "bios-chains",
      );

      const component = await stage.loadFile(PDB_URL, {
        defaultRepresentation: false,
      });
      if (disposed || !component || !("addRepresentation" in component)) return;

      component.addRepresentation("cartoon", {
        sele: "protein",
        color: proteinScheme,
        opacity: 0.55,
        aspectRatio: 4,
        subdiv: 8,
      });
      // Drug: indinavir (MK1). Carbon amber, N/O/S keep element colours.
      component.addRepresentation("ball+stick", {
        sele: "MK1",
        colorScheme: "element",
        colorValue: LIGAND_CARBON,
        multipleBond: "symmetric",
        radiusScale: 1.4,
      });

      stage.autoView(0); // frame the whole complex, no camera tween
      stage.setSpin(false); // the activity effect below decides
      stage.handleResize();

      resizeObserver = new ResizeObserver(() => stage?.handleResize());
      resizeObserver.observe(host);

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

  // Spin only while the hero is active; a stopped stage requests no frames.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !ready) return;
    stage.setSpin(active && !reducedMotion);
  }, [active, reducedMotion, ready]);

  if (!enabled) return null;

  return (
    <div
      className="hero-molecule"
      data-ready={ready ? "true" : "false"}
      aria-hidden="true"
    >
      <div ref={hostRef} className="absolute inset-0" />
    </div>
  );
}
