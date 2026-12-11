"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { carriedLight, FLIGHT_DURATION, islandsReady, lightTrail, RETURN_ARRIVES, RETURN_EASING, runUnwarp, runWarp, UNWARP_DURATION } from "@/lib/warp";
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

  // Have the simple page ready before anyone reaches for it: otherwise a
  // first visitor who clicks without hovering waits on it, with the light
  // left hanging in the dark for a second before it flies to the name.
  useEffect(() => {
    const later = window.setTimeout(() => router.prefetch("/simple"), 2500);
    return () => window.clearTimeout(later);
  }, [router]);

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
    // The simple page started the light's flight the moment it was clicked;
    // it is usually still on its way here.
    const started = Number(root.dataset.flightStart);
    const inFlight = Boolean(started) && Boolean(document.querySelector("[data-carried-light]"));
    const light = carriedLight(from) as HTMLElement & { stopTrail?: () => void };
    const reveal: Animation[] = [];
    let stopUnwarp = () => {};
    let wait = 0;
    let over = false;
    const done = () => {
      if (over) return;
      over = true;
      delete root.dataset.arrival; delete root.dataset.returnX; delete root.dataset.returnY; delete root.dataset.flightStart;
      window.clearTimeout(wait);
      reveal.forEach((animation) => animation.cancel());
      light.stopTrail?.();
      light.remove();
      setReturning(false);
    };
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { done(); return; }
    // The rest of the flight happens in the dark the simple page left.
    canvas.style.background = DEEP;
    let arrives = started + FLIGHT_DURATION * RETURN_ARRIVES;
    if (!inFlight) {
      light.animate([
        { transform: `translate(${from.x}px, ${from.y}px) scale(1)` },
        { transform: `translate(${to.x}px, ${to.y}px) scale(2.2)` },
      ], { duration: FLIGHT_DURATION, easing: RETURN_EASING, fill: "forwards" });
      lightTrail(light);
      arrives = performance.now() + FLIGHT_DURATION * RETURN_ARRIVES;
    }
    const landed = new Promise<void>((resolve) => { wait = window.setTimeout(resolve, Math.max(0, arrives - performance.now())); });
    Promise.all([landed, islandsReady()]).then(() => {
      if (over) return;
      light.stopTrail?.();
      canvas.style.background = "";
      // The same light pours the islands out, shrinking back to a small point
      // and going out as they settle.
      reveal.push(light.animate([
        { transform: `translate(${to.x}px, ${to.y}px) scale(2.2)`, opacity: 1 },
        { transform: `translate(${to.x}px, ${to.y}px) scale(1)`, opacity: 1, offset: 0.75 },
        { transform: `translate(${to.x}px, ${to.y}px) scale(0.6)`, opacity: 0 },
      ], { duration: UNWARP_DURATION, easing: "ease-out", fill: "forwards" }));
      const fade = (element: Element, delay: number, duration: number) =>
        reveal.push(element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: UNWARP_DURATION * duration, delay: UNWARP_DURATION * delay, easing: "ease-out", fill: "both" }));
      // The real islands come up under their dust; the header and the scene
      // controls last.
      document.querySelectorAll("[data-island-stage]").forEach((element) => fade(element, 0.5, 0.45));
      document.querySelectorAll(".site-nav, [data-scene-nav], [data-next-scene]").forEach((element) => fade(element, 0.8, 0.2));
      reveal.push(canvas.animate([{ opacity: 1 }, { opacity: 0 }], { duration: UNWARP_DURATION * 0.25, delay: UNWARP_DURATION * 0.78, fill: "both" }));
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
  // The browser's Back button gets the same way home: the light leaves the
  // full stop and the islands spiral out of the middle. Next.js swaps the
  // page out before a popstate listener would hear about it, so this hooks
  // the moment this page is taken down instead: if the address is already
  // "/" and "← Islands" didn't set the flags itself, the way home was Back.
  // A layout cleanup runs before the homepage is painted or reads the flags.
  useLayoutEffect(() => () => {
    const root = document.documentElement;
    if (location.pathname !== "/" || (root.dataset.arrival && root.dataset.arrival !== "warp")) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rect = document.querySelector<HTMLElement>("[data-stop]")?.getBoundingClientRect();
    const at = rect && rect.width
      ? { x: rect.left + rect.width * 0.5, y: Math.min(innerHeight - 40, Math.max(40, rect.top + rect.height * 0.72)) }
      : { x: innerWidth / 2, y: innerHeight / 2 };
    root.dataset.arrival = "unwarp";
    root.dataset.returnX = String(Math.round(at.x));
    root.dataset.returnY = String(Math.round(at.y));
    window.setTimeout(() => {
      if (root.dataset.arrival !== "unwarp") return;
      delete root.dataset.arrival; delete root.dataset.returnX; delete root.dataset.returnY;
      document.querySelector("[data-carried-light]")?.remove();
    }, 8000);
  }, []);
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
        // The full stop lets go of its light and it sets off for the middle of
        // the screen at once, while the column fades away under it; the page
        // changes mid-flight and the homepage pours the islands out of it
        // when it arrives (ToSimple). The timer is a backstop: if the fade
        // never finishes (the tab was switched away mid-click), the page must
        // not stay faded and blank.
        const root = document.documentElement;
        const stop = document.querySelector<HTMLElement>("[data-stop]");
        const rect = stop?.getBoundingClientRect();
        const at = rect ? { x: rect.left + rect.width * 0.5, y: rect.top + rect.height * 0.72 } : { x: innerWidth / 2, y: innerHeight / 2 };
        const to = { x: innerWidth / 2, y: innerHeight / 2 };
        const light = carriedLight(at);
        if (stop) stop.style.opacity = "0";
        light.animate([
          { transform: `translate(${at.x}px, ${at.y}px) scale(1)` },
          { transform: `translate(${to.x}px, ${to.y}px) scale(2.2)` },
        ], { duration: FLIGHT_DURATION, easing: RETURN_EASING, fill: "forwards" });
        lightTrail(light);
        root.dataset.flightStart = String(performance.now());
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
            delete root.dataset.arrival; delete root.dataset.returnX; delete root.dataset.returnY; delete root.dataset.flightStart;
            document.querySelector("[data-carried-light]")?.remove();
          }, 8000);
          router.push("/");
        };
        // Fast at first, so the click registers the instant it lands.
        page.animate([
          { transform: "none", filter: "none", opacity: 1 },
          { transform: "scale(0.97)", filter: "blur(4px)", opacity: 0 },
        ], { duration: 260, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "forwards" }).onfinish = go;
        window.setTimeout(go, 400);
      }}
    >
      <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M13 8H3m0 0 4.5-4.5M3 8l4.5 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      Islands
    </Link>
  );
}
