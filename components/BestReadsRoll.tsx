"use client";

import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import styles from "./BestReads.module.css";

const UNROLL_MS = 520;
// How far the roll has to be pulled down before letting go unrolls it.
const PULL = 28;
// Whether the section's roll is unrolled, for the rolled-up parts under each year.
const RollContext = createContext(false);

// The roll gives under a pull, less the further it goes, up to this far.
const give = (pull: number) => 44 * (1 - Math.exp(-pull / 70));

// The rest of a section, rolled up like a parchment at the foot of the paper.
// A tap of the roll unrolls it, and so does pulling it down (by finger or
// mouse): each year's other stories open under that year's own heading, all
// together. The roll stays where it is on screen both ways, the paper coming
// out of it and winding back into it above, so what the reader is looking at
// doesn't jump (most of the new stories open above them).
export default function BestReadsRoll({ topic, children }: { topic: string; children: ReactNode }) {
  const id = useId();
  const roll = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const state = useRef({ open, pulled: false });
  state.current.open = open;

  const toggle = () => {
    if (sheet.current) holdInPlace(sheet.current);
    setOpen(!state.current.open);
  };

  // A pull down unrolls it. Only a pull that starts downwards is the roll's:
  // any other swipe across it scrolls the page as usual, and once unrolled the
  // roll is only tapped to roll it back up.
  useEffect(() => {
    const element = roll.current;
    if (!element) return;
    let startX = 0, startY = 0, pull = 0;
    let pulling: boolean | null = null;
    const begin = (x: number, y: number) => { startX = x; startY = y; pull = 0; pulling = null; };
    const follow = (x: number, y: number) => {
      const dx = x - startX, dy = y - startY;
      if (pulling === null) {
        pulling = !state.current.open && dy > 0 && dy >= Math.abs(dx);
        if (pulling) element.dataset.pulling = "";
      }
      if (!pulling) return false;
      pull = Math.max(0, dy);
      element.style.translate = `0 ${give(pull).toFixed(1)}px`;
      return true;
    };
    const finish = () => {
      const was = pulling;
      pulling = null;
      if (was === null) return;
      // A drag, either way, is never also a click.
      state.current.pulled = true;
      setTimeout(() => { state.current.pulled = false; }, 400);
      if (!was) return;
      delete element.dataset.pulling;
      element.style.translate = "";
      if (pull >= PULL) toggle();
    };

    // Touch: Safari decides on the first move whether a touch scrolls, so the
    // roll claims the touch there or not at all.
    let touch: number | null = null;
    const touchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) { touch = null; return; }
      touch = event.touches[0].identifier;
      begin(event.touches[0].clientX, event.touches[0].clientY);
    };
    const touchMove = (event: TouchEvent) => {
      const point = Array.from(event.changedTouches).find(t => t.identifier === touch);
      if (!point) return;
      if (pulling === false) return;
      if (follow(point.clientX, point.clientY) && event.cancelable) event.preventDefault();
      else touch = null;
    };
    const touchEnd = () => { if (touch !== null) { touch = null; finish(); } };

    // Mouse: the same pull, held with pointer capture.
    const pointerDown = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || event.button !== 0) return;
      begin(event.clientX, event.clientY);
      element.setPointerCapture(event.pointerId);
    };
    const pointerMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || !element.hasPointerCapture(event.pointerId)) return;
      if (pulling === null && Math.hypot(event.clientX - startX, event.clientY - startY) < 4) return;
      if (pulling !== false) follow(event.clientX, event.clientY);
    };
    const pointerUp = (event: PointerEvent) => { if (event.pointerType === "mouse") finish(); };

    element.addEventListener("touchstart", touchStart, { passive: true });
    element.addEventListener("touchmove", touchMove, { passive: false });
    element.addEventListener("touchend", touchEnd);
    element.addEventListener("touchcancel", touchEnd);
    element.addEventListener("pointerdown", pointerDown);
    element.addEventListener("pointermove", pointerMove);
    element.addEventListener("pointerup", pointerUp);
    element.addEventListener("pointercancel", pointerUp);
    return () => {
      element.removeEventListener("touchstart", touchStart);
      element.removeEventListener("touchmove", touchMove);
      element.removeEventListener("touchend", touchEnd);
      element.removeEventListener("touchcancel", touchEnd);
      element.removeEventListener("pointerdown", pointerDown);
      element.removeEventListener("pointermove", pointerMove);
      element.removeEventListener("pointerup", pointerUp);
      element.removeEventListener("pointercancel", pointerUp);
    };
  }, []);

  const press = () => {
    if (state.current.pulled) return;
    toggle();
  };

  return (
    <RollContext.Provider value={open}>
      <div ref={sheet} id={id}>{children}</div>
      <button ref={roll} type="button" className={styles.roll} aria-controls={id} aria-expanded={open}
        aria-label={open ? `Roll up the rest of ${topic}` : `Unroll the rest of ${topic}`} onClick={press} />
    </RollContext.Provider>
  );
}

// While the paper above the roll unrolls or rolls up, scroll the page along so
// the roll stays put on screen, until it has stopped moving (a busy page can
// start or finish the glide a little late). It follows the foot of the paper,
// not the roll itself, which may still be springing back from a pull. The
// browser's own scroll anchoring is off meanwhile, so the two don't both
// correct for it.
function holdInPlace(element: HTMLElement) {
  const root = document.documentElement;
  const bottom = element.getBoundingClientRect().bottom;
  const start = performance.now();
  let still = 0;
  root.style.overflowAnchor = "none";
  const follow = () => {
    const drift = element.getBoundingClientRect().bottom - bottom;
    // Instant: the site scrolls smoothly, which would always trail the roll.
    if (Math.abs(drift) >= .5) window.scrollBy({ top: drift, behavior: "instant" });
    still = Math.abs(drift) < .5 ? still + 1 : 0;
    const elapsed = performance.now() - start;
    if (elapsed < 2000 && (elapsed < UNROLL_MS || still < 3)) requestAnimationFrame(follow);
    else root.style.overflowAnchor = "";
  };
  requestAnimationFrame(follow);
}

// A year's stories past the first few, rolled up under that year until the
// section's roll is pressed.
export function RolledUp({ children }: { children: ReactNode }) {
  const open = useContext(RollContext);
  const content = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(0);

  // Follow the content's height (a resize, late fonts, the section showing).
  useEffect(() => {
    const element = content.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setFull(element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div className={styles.unrolled} style={{ height: open ? full : 0 }} aria-hidden={!open} inert={!open}>
      <div ref={content}>{children}</div>
    </div>
  );
}
