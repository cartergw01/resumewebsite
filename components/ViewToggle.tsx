"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { carriedLight, FLIGHT_DURATION, islandsReady, lightTrail, runUnwarp, runWarp, UNWARP_DURATION, UNWARP_HOLD } from "@/lib/warp";
import styles from "./ViewToggle.module.css";

const DEEP = "rgb(3, 6, 17)"; // --cw-deep

// The point of light carried between the two pages. It is appended to the
// body, outside React, so it survives the route change; styled inline because
// neither page's stylesheet is guaranteed on the other.

// The homepage's way to the simple version: one quiet icon in the header's
// upper-left corner. It is a real link (it works before scripts load); with them
// it collapses the islands first (lib/warp.ts). data-native-navigation keeps
// the rocket's own link launch out of it. Coming back from the simple page, it
// also pours the islands back out of the middle of the screen (runUnwarp).
export function ToSimple() {
  const router = useRouter();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [warping, setWarping] = useState(false);
  const [returning, setReturning] = useState(false);

  useEffect(() => {
    if (!warping) return;
    return runWarp(canvasRef.current!, () => {
      // Tells the simple page to pick up the point of light where this left it.
      document.documentElement.dataset.arrival = "warp";
      router.push("/simple");
    });
  }, [warping, router]);

  // Back from the simple page (ToIslands set the flag): the page is hidden
  // until the light has flown back here and let the islands out again.
  useLayoutEffect(() => {
    if (document.documentElement.dataset.arrival === "unwarp") setReturning(true);
  }, []);

  useEffect(() => {
    if (!returning) return;
    const root = document.documentElement;
    const canvas = canvasRef.current!;
    // Back to the middle of the screen, where the islands fell in.
    const to = { x: innerWidth / 2, y: innerHeight / 2 };
    const from = { x: Number(root.dataset.returnX) || innerWidth / 2, y: Number(root.dataset.returnY) || innerHeight / 2 };
    const light = carriedLight(from);
    const reveal: Animation[] = [];
    let stopUnwarp = () => {};
    let stopTrail = () => {};
    let over = false;
    const done = () => {
      if (over) return;
      over = true;
      delete root.dataset.arrival; delete root.dataset.returnX; delete root.dataset.returnY;
      reveal.forEach((animation) => animation.cancel());
      stopTrail();
      light.remove();
      setReturning(false);
    };
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { done(); return; }
    // The flight back happens in the dark the simple page left.
    canvas.style.background = DEEP;
    const flight = light.animate([
      { transform: `translate(${from.x}px, ${from.y}px) scale(2.6)` },
      { transform: `translate(${to.x}px, ${to.y}px) scale(2.2)` },
    ], { duration: FLIGHT_DURATION, easing: "cubic-bezier(0.55, 0, 0.25, 1)", fill: "forwards" });
    stopTrail = lightTrail(light);
    Promise.all([flight.finished.catch(() => undefined), islandsReady()]).then(() => {
      if (over) return;
      stopTrail();
      canvas.style.background = "";
      // The same light gathers itself for a beat, swelling, then bursts and
      // shrinks back to a small point that goes out as the islands settle.
      const total = UNWARP_HOLD + UNWARP_DURATION;
      const at = (ms: number) => ms / total;
      const place = `translate(${to.x}px, ${to.y}px)`;
      reveal.push(light.animate([
        { transform: `${place} scale(2.2)`, opacity: 1, easing: "cubic-bezier(0.5, 0, 0.9, 0.5)" },
        { transform: `${place} scale(3.6)`, opacity: 1, offset: at(UNWARP_HOLD), easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
        { transform: `${place} scale(1.4)`, opacity: 1, offset: at(UNWARP_HOLD + UNWARP_DURATION * 0.1) },
        { transform: `${place} scale(1)`, opacity: 1, offset: at(UNWARP_HOLD + UNWARP_DURATION * 0.6) },
        { transform: `${place} scale(0.6)`, opacity: 0 },
      ], { duration: total, fill: "forwards" }));
      const fade = (element: Element, delay: number, duration: number) =>
        reveal.push(element.animate([{ opacity: 0 }, { opacity: 1 }], { duration, delay: UNWARP_HOLD + delay, easing: "ease-out", fill: "both" }));
      // The scene shows the instant it bursts: the wave's dark hides what it
      // hasn't reached, and each island stays hidden until it snaps solid
      // (runUnwarp). The header and the scene controls come back last.
      document.querySelectorAll("[data-island-stage]").forEach((element) => fade(element, 0, 60));
      document.querySelectorAll(".site-nav, [data-scene-nav], [data-next-scene]").forEach((element) => fade(element, UNWARP_DURATION * 0.62, UNWARP_DURATION * 0.22));
      reveal.push(canvas.animate([{ opacity: 1 }, { opacity: 0 }], { duration: UNWARP_DURATION * 0.2, delay: UNWARP_HOLD + UNWARP_DURATION * 0.75, fill: "both" }));
      stopUnwarp = runUnwarp(canvas, to, done);
    });
    return () => { stopUnwarp(); done(); };
  }, [returning]);

  return (
    <>
      <Link
        href="/simple"
        prefetch={false}
        className={styles.icon}
        data-native-navigation
        data-tip="Simple version"
        aria-label="Simple version"
        onPointerEnter={() => router.prefetch("/simple")}
        onFocus={() => router.prefetch("/simple")}
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
          event.preventDefault();
          if (!warping && !returning) setWarping(true);
        }}
      >
        {/* A single point of light: what the islands collapse into. */}
        <span className={styles.point} aria-hidden="true" />
      </Link>
      {/* Outside the header: it is transformed (which would pin a fixed
          canvas to it) and fades out as the warp begins. */}
      {warping || returning ? createPortal(<canvas ref={canvasRef} className={styles.overlay} aria-hidden="true" />, document.body) : null}
    </>
  );
}

// The simple page's way back, at the end of its top row.
export function ToIslands() {
  const router = useRouter();
  // Have the islands ready before anyone reaches for the way back: phones and
  // keyboards never hover, so the prefetch below would come too late for them.
  useEffect(() => {
    const later = window.setTimeout(() => router.prefetch("/"), 2500);
    return () => window.clearTimeout(later);
  }, [router]);
  return (
    <Link
      href="/"
      prefetch={false}
      className={styles.back}
      onPointerEnter={() => router.prefetch("/")}
      onFocus={() => router.prefetch("/")}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        const page = document.querySelector<HTMLElement>("[data-simple-page]");
        if (!page || matchMedia("(prefers-reduced-motion: reduce)").matches) return router.push("/");
        // The full stop turns back into the light and pulls the page into
        // itself, nearest lines first, swelling with each; then the light is
        // carried back to the homepage, which bursts the islands out of it
        // (ToSimple). The timer is a backstop: if the pull never finishes
        // (the tab was switched away mid-click), the page must not stay blank.
        const root = document.documentElement;
        const stop = document.querySelector<HTMLElement>("[data-stop]");
        const rect = stop?.getBoundingClientRect();
        // Scrolled down past the name, the light waits at the top of the window.
        const at = rect
          ? { x: rect.left + rect.width * 0.5, y: Math.min(innerHeight - 40, Math.max(40, rect.top + rect.height * 0.72)) }
          : { x: innerWidth / 2, y: innerHeight / 2 };
        const light = carriedLight(at);
        if (stop) stop.style.opacity = "0";
        const PULL = 380, SPREAD = 220;
        light.animate([
          { transform: `translate(${at.x}px, ${at.y}px) scale(1)` },
          { transform: `translate(${at.x}px, ${at.y}px) scale(2.6)` },
        ], { duration: PULL + SPREAD, easing: "cubic-bezier(0.5, 0, 0.75, 0)", fill: "forwards" });
        const lines = [...page.querySelectorAll<HTMLElement>('[style*="--d"]')].map((line) => {
          const box = line.getBoundingClientRect();
          const x = box.left + box.width / 2, y = box.top + box.height / 2;
          return { line, dx: at.x - x, dy: at.y - y, distance: Math.hypot(at.x - x, at.y - y), seen: box.bottom > 0 && box.top < innerHeight };
        });
        const farthest = Math.max(1, ...lines.filter((entry) => entry.seen).map((entry) => entry.distance));
        for (const { line, dx, dy, distance, seen } of lines) {
          if (!seen) { line.style.opacity = "0"; continue; }
          line.animate([
            { transform: "none", opacity: 1, filter: "none" },
            { transform: `translate(${dx}px, ${dy}px) scale(0.04)`, opacity: 0, filter: "blur(3px)" },
          ], { duration: PULL, delay: (distance / farthest) * SPREAD, easing: "cubic-bezier(0.55, 0, 1, 0.45)", fill: "forwards" });
        }
        let gone = false;
        const go = () => {
          if (gone) return;
          gone = true;
          root.dataset.arrival = "unwarp";
          root.dataset.returnX = String(Math.round(at.x));
          root.dataset.returnY = String(Math.round(at.y));
          // If the homepage never picks the light up, nothing stays hidden.
          window.setTimeout(() => {
            if (root.dataset.arrival !== "unwarp") return;
            delete root.dataset.arrival; delete root.dataset.returnX; delete root.dataset.returnY;
            document.querySelector("[data-carried-light]")?.remove();
          }, 8000);
          router.push("/");
        };
        window.setTimeout(go, PULL + SPREAD + 20);
      }}
    >
      <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M13 8H3m0 0 4.5-4.5M3 8l4.5 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      Islands
    </Link>
  );
}
