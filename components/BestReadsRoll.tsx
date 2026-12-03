"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import styles from "./BestReads.module.css";

// How much of a section lies open above the roll to start with, in px.
const SHOWN = 480;
// A finger held this long on the roll has hold of it, whichever way it moves next.
const HOLD_MS = 180;
// How close to the top or bottom of the screen a drag starts moving the page along too.
const EDGE = 130;
const EDGE_SPEED = 1; // px/ms, right at the edge
const GLIDE_MS = 325; // how quickly a thrown roll slows down
const HINT = 48; // how much paper the roll lets out, once, to show that it pulls
const HINT_MS = 1300;
// Once a visit to the page, and never after a visitor has already moved a roll.
let hinted = false;
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// The rest of a section, wound up like a scroll at the foot of the paper. Hold
// the roll and drag: it stays under the finger (or mouse) and the paper comes
// out above it, line by line, then stays wherever it is let go. Dragging back up
// winds it in again. Held near the edge of the screen, the page moves along so
// one drag can go on. A tap unrolls the whole section, or rolls it all back up.
//
// The height is set directly, not through React, so it keeps up with the drag.
// `open` only says whether the whole section is out.
export default function BestReadsRoll({ topic, children }: { topic: string; children: ReactNode }) {
  const id = useId();
  const roll = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const toggle = useRef<() => void>(() => {});
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const handle = roll.current, paper = sheet.current, inner = content.current;
    if (!handle || !paper || !inner) return;
    const root = document.documentElement;
    let height = SHOWN;
    let whole = false;
    let frame = 0;
    let dragged = false;

    const full = () => inner.offsetHeight;
    const least = () => Math.min(SHOWN, full());
    const set = (next: number) => {
      height = Math.max(least(), Math.min(full(), next));
      paper.style.height = `${height}px`;
    };
    // Stories still wound up can't be tabbed to or read out.
    const settle = () => {
      if (!full()) return; // This section isn't showing.
      set(whole ? full() : height);
      whole = height >= full() - 1;
      setOpen(whole);
      const top = inner.getBoundingClientRect().top;
      for (const part of inner.querySelectorAll<HTMLElement>("li")) {
        const hidden = !whole && part.getBoundingClientRect().top - top >= height - 8;
        part.inert = hidden;
        if (hidden) part.setAttribute("aria-hidden", "true"); else part.removeAttribute("aria-hidden");
      }
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      delete handle.dataset.hint;
      root.style.overflowAnchor = "";
    };
    // The browser's own scroll anchoring is off while the paper moves, so the two don't both correct for it.
    const run = (step: (now: number, elapsed: number) => boolean) => {
      stop();
      root.style.overflowAnchor = "none";
      let last = performance.now();
      const tick = (now: number) => {
        const elapsed = Math.max(0, Math.min(40, now - last));
        last = now;
        if (step(now, elapsed)) frame = requestAnimationFrame(tick);
        else { stop(); settle(); }
      };
      frame = requestAnimationFrame(tick);
    };
    // Instant: the site scrolls smoothly, which would always trail the roll.
    const scrollPage = (by: number) => window.scrollBy({ top: by, behavior: "instant" });

    // Unrolling goes down the page from where the roll was. Rolling up keeps the roll
    // where it is on screen, so the reader isn't left far below the paper.
    toggle.current = () => {
      hinted = true;
      const from = height, to = whole ? least() : full(), up = to < from;
      const place = handle.getBoundingClientRect().top;
      const keep = () => { if (up) scrollPage(handle.getBoundingClientRect().top - place); };
      whole = !up;
      setOpen(whole);
      if (reducedMotion()) { set(to); keep(); settle(); return; }
      const started = performance.now(), lasts = Math.min(1400, 450 + Math.abs(to - from) * .25);
      run(now => {
        const part = Math.max(0, Math.min(1, (now - started) / lasts));
        set(from + (to - from) * (1 - (1 - part) ** 3));
        keep();
        return part < 1;
      });
    };

    // One drag, by finger or mouse. The roll's place is worked out from where the
    // pointer and the page are now, so it is always exactly under the finger.
    let drag: { start: number; y: number; offset: number; speed: number; lastY: number; time: number } | null = null;
    const grab = (startY: number) => {
      stop();
      hinted = true;
      drag = { start: startY, y: startY, offset: height - startY - scrollY, speed: 0, lastY: startY, time: performance.now() };
      whole = false;
      handle.dataset.pulling = "";
      run((_, elapsed) => {
        if (!drag) return false;
        const low = drag.y - (innerHeight - EDGE), high = EDGE - drag.y;
        const push = low > 0 && drag.y > drag.start ? Math.min(1, low / EDGE) : high > 0 && drag.y < drag.start ? -Math.min(1, high / EDGE) : 0;
        // Only while there is paper left to move that way.
        if (push > 0 ? height < full() : push < 0 && height > least()) scrollPage(push * EDGE_SPEED * elapsed);
        set(drag.y + scrollY + drag.offset);
        return true;
      });
    };
    const moveTo = (y: number) => {
      if (!drag) return;
      const now = performance.now(), elapsed = now - drag.time;
      if (elapsed > 0) drag.speed = drag.speed * .3 + (y - drag.lastY) / elapsed * .7;
      drag.y = drag.lastY = y;
      drag.time = now;
    };
    const letGo = (thrown: boolean) => {
      if (!drag) return;
      set(drag.y + scrollY + drag.offset);
      let speed = thrown && performance.now() - drag.time < 80 ? drag.speed : 0;
      drag = null;
      stop();
      delete handle.dataset.pulling;
      // A drag is never also a click.
      dragged = true;
      setTimeout(() => { dragged = false; }, 60);
      if (Math.abs(speed) < .25 || reducedMotion()) { settle(); return; }
      // Thrown, it rolls on a little by itself.
      run((_, elapsed) => {
        set(height + speed * elapsed);
        speed *= Math.exp(-elapsed / GLIDE_MS);
        return Math.abs(speed) > .03 && height > least() && height < full();
      });
    };

    // Touch: Safari decides on the first move whether a touch scrolls the page, so
    // the roll claims it there or not at all. A pull down is the roll's. A quick
    // swipe up over it still scrolls the page; held first, it winds the paper in.
    let touch: { id: number; x: number; y: number; time: number } | null = null;
    const touchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) { touch = null; letGo(false); return; }
      const point = event.touches[0];
      if (frame) { stop(); settle(); }
      touch = { id: point.identifier, x: point.clientX, y: point.clientY, time: event.timeStamp };
    };
    const touchMove = (event: TouchEvent) => {
      const point = touch && Array.from(event.changedTouches).find(item => item.identifier === touch!.id);
      if (!touch || !point) return;
      if (!drag) {
        const dx = point.clientX - touch.x, dy = point.clientY - touch.y;
        const held = event.timeStamp - touch.time >= HOLD_MS;
        const canMove = dy > 0 ? height < full() - 1 : height > least() + 1;
        if (!event.cancelable || Math.abs(dy) < Math.abs(dx) || !dy || !canMove || (dy < 0 && !held)) { touch = null; return; }
        grab(touch.y);
      }
      event.preventDefault();
      moveTo(point.clientY);
    };
    const touchEnd = (event: TouchEvent) => {
      if (!touch || !Array.from(event.changedTouches).some(item => item.identifier === touch!.id)) return;
      touch = null;
      letGo(event.type === "touchend");
    };

    // Mouse: the same drag, held with pointer capture.
    let press: number | null = null;
    const pointerDown = (event: PointerEvent) => {
      if (event.pointerType === "touch" || event.button !== 0) return;
      if (frame) { stop(); settle(); }
      press = event.clientY;
      handle.setPointerCapture(event.pointerId);
    };
    const pointerMove = (event: PointerEvent) => {
      if (event.pointerType === "touch" || press === null) return;
      if (!drag) {
        if (Math.abs(event.clientY - press) < 4) return;
        grab(press);
      }
      moveTo(event.clientY);
    };
    const pointerUp = (event: PointerEvent) => {
      if (event.pointerType === "touch" || press === null) return;
      press = null;
      letGo(event.type === "pointerup");
    };
    const click = () => { if (!dragged) toggle.current(); };
    const menu = (event: Event) => { if (touch) event.preventDefault(); };

    // The first time a roll is properly on screen, it lets out a little paper and
    // winds it back, so it's clear there is more inside and that it moves.
    const hint = () => {
      if (hinted || frame || drag || height > least() + 1 || full() < least() + HINT || reducedMotion()) return;
      hinted = true;
      const from = height, started = performance.now();
      run(now => {
        const part = Math.max(0, Math.min(1, (now - started) / HINT_MS));
        set(from + HINT * Math.sin(Math.PI * part) ** 2);
        return part < 1;
      });
      handle.dataset.hint = "";
    };
    // Clear of the phone's tab bar, but reachable with the paper last on a tall screen.
    let soon = 0;
    const seen = new IntersectionObserver(([entry]) => {
      clearTimeout(soon);
      if (entry.isIntersecting) soon = window.setTimeout(hint, 350);
    }, { rootMargin: "0px 0px -120px 0px", threshold: .5 });
    seen.observe(handle);

    // A resize, late fonts, or the section showing.
    const observer = new ResizeObserver(() => { if (!frame) settle(); });
    observer.observe(inner);
    const controller = new AbortController();
    const { signal } = controller;
    handle.addEventListener("touchstart", touchStart, { passive: true, signal });
    handle.addEventListener("touchmove", touchMove, { passive: false, signal });
    handle.addEventListener("touchend", touchEnd, { signal });
    handle.addEventListener("touchcancel", touchEnd, { signal });
    handle.addEventListener("pointerdown", pointerDown, { signal });
    handle.addEventListener("pointermove", pointerMove, { signal });
    handle.addEventListener("pointerup", pointerUp, { signal });
    handle.addEventListener("pointercancel", pointerUp, { signal });
    handle.addEventListener("click", click, { signal });
    handle.addEventListener("contextmenu", menu, { signal });
    return () => {
      controller.abort();
      observer.disconnect();
      seen.disconnect();
      clearTimeout(soon);
      stop();
    };
  }, []);

  return <>
    <div ref={sheet} id={id} className={styles.sheet} style={{ height: SHOWN }}>
      <div ref={content} className={styles.sheetContent}>{children}</div>
    </div>
    <button ref={roll} type="button" className={styles.roll} aria-controls={id} aria-expanded={open}
      aria-label={open ? `Roll up the rest of ${topic}` : `Unroll the rest of ${topic}`} />
  </>;
}
