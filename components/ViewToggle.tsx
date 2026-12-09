"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { runWarp } from "@/lib/warp";
import styles from "./ViewToggle.module.css";

// The homepage's way to the simple version: one more quiet icon at the end of
// the social row. It is a real link (it works before scripts load); with them
// it collapses the islands first (lib/warp.ts). data-native-navigation keeps
// the rocket's own link launch out of it.
export function ToSimple() {
  const router = useRouter();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [warping, setWarping] = useState(false);

  useEffect(() => {
    if (!warping) return;
    return runWarp(canvasRef.current!, () => {
      // Tells the simple page to pick up the point of light where this left it.
      document.documentElement.dataset.arrival = "warp";
      router.push("/simple");
    });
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
          if (!warping) setWarping(true);
        }}
      >
        {/* A plain page of text: the site without its islands. */}
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
          <path d="M3.5 6h17M3.5 12h17M3.5 18h10" />
        </svg>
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
        // The column folds away before the sky comes back.
        page.animate([
          { transform: "none", filter: "none", opacity: 1 },
          { transform: "scale(0.94)", filter: "blur(6px)", opacity: 0 },
        ], { duration: 320, easing: "cubic-bezier(0.5, 0, 0.9, 0.4)", fill: "forwards" }).onfinish = () => router.push("/");
      }}
    >
      <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M13 8H3m0 0 4.5-4.5M3 8l4.5 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      Islands
    </Link>
  );
}
