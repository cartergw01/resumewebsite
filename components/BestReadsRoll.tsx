"use client";

import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import styles from "./BestReads.module.css";

const UNROLL_MS = 520;
// Whether the section's roll is unrolled, for the rolled-up parts under each year.
const RollContext = createContext(false);

// The rest of a section, rolled up like a parchment at the foot of the paper.
// A press of the roll unrolls it: each year's other stories open under that
// year's own heading, all together. The roll stays where it is on screen both
// ways, the paper coming out of it and winding back into it above, so what the
// reader is looking at doesn't jump (most of the new stories open above them).
export default function BestReadsRoll({ topic, children }: { topic: string; children: ReactNode }) {
  const id = useId();
  const roll = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  const press = () => {
    if (roll.current) holdInPlace(roll.current);
    setOpen(!open);
  };

  return (
    <RollContext.Provider value={open}>
      <div id={id}>{children}</div>
      <button ref={roll} type="button" className={styles.roll} aria-controls={id} aria-expanded={open}
        aria-label={open ? `Roll up the rest of ${topic}` : `Unroll the rest of ${topic}`} onClick={press} />
    </RollContext.Provider>
  );
}

// While the paper above it unrolls or rolls up, scroll the page along so the roll stays
// put on screen, until it has stopped moving (a busy page can start or finish
// the glide a little late). The browser's own scroll anchoring is off
// meanwhile, so the two don't both correct for it.
function holdInPlace(element: HTMLElement) {
  const root = document.documentElement;
  const top = element.getBoundingClientRect().top;
  const start = performance.now();
  let still = 0;
  root.style.overflowAnchor = "none";
  const follow = () => {
    const drift = element.getBoundingClientRect().top - top;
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
