"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { runWarp } from "@/lib/warp";
import styles from "./ViewToggle.module.css";

// The homepage's way to the simple version: one quiet icon in the header's
// upper-left corner. It is a real link (it works before scripts load); with them
// it collapses the islands first (lib/warp.ts). data-native-navigation keeps
// the rocket's own link launch out of it.
export function ToSimple() {
  const router = useRouter();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [warping, setWarping] = useState(false);
  // Where the clicked point of light is: the islands fall into it.
  const origin = useRef<{ x: number; y: number } | undefined>(undefined);

  useEffect(() => {
    if (!warping) return;
    return runWarp(canvasRef.current!, () => {
      // Tells the simple page to pick up the point of light where this left it.
      const root = document.documentElement;
      root.dataset.arrival = "warp";
      if (origin.current) {
        root.dataset.arrivalX = String(Math.round(origin.current.x));
        root.dataset.arrivalY = String(Math.round(origin.current.y));
      }
      router.push("/simple");
    }, origin.current);
  }, [warping, router]);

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
          if (warping) return;
          const point = event.currentTarget.querySelector("span")?.getBoundingClientRect();
          origin.current = point ? { x: point.left + point.width / 2, y: point.top + point.height / 2 } : undefined;
          setWarping(true);
        }}
      >
        {/* A single point of light: what the islands collapse into. */}
        <span className={styles.point} aria-hidden="true" />
      </Link>
      {/* Outside the header: it is transformed (which would pin a fixed
          canvas to it) and fades out as the warp begins. */}
      {warping ? createPortal(<canvas ref={canvasRef} className={styles.overlay} aria-hidden="true" />, document.body) : null}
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
        // The column folds away before the sky comes back. The timer is a
        // backstop: if the fold never finishes (the tab was switched away mid-
        // click), the page must not stay folded and blank.
        let gone = false;
        const go = () => { if (!gone) { gone = true; router.push("/"); } };
        page.animate([
          { transform: "none", filter: "none", opacity: 1 },
          { transform: "scale(0.94)", filter: "blur(6px)", opacity: 0 },
        ], { duration: 320, easing: "cubic-bezier(0.5, 0, 0.9, 0.4)", fill: "forwards" }).onfinish = go;
        window.setTimeout(go, 450);
      }}
    >
      <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M13 8H3m0 0 4.5-4.5M3 8l4.5 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      Islands
    </Link>
  );
}
