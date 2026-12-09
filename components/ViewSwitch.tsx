"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { runWarp } from "@/lib/warp";
import styles from "./ViewSwitch.module.css";

type View = "islands" | "simple";

// One switch in the same corner of both pages: Islands or Simple. Choosing
// Simple collapses the islands into a point (lib/warp.ts); choosing Islands
// folds the column away and flies back out.
export default function ViewSwitch({ view }: { view: View }) {
  const router = useRouter();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [target, setTarget] = useState<View>(view);
  const [warping, setWarping] = useState(false);
  const other: View = view === "islands" ? "simple" : "islands";
  const href = other === "simple" ? "/simple" : "/";

  useEffect(() => {
    if (!warping) return;
    return runWarp(canvasRef.current!, () => router.push("/simple"));
  }, [warping, router]);

  const choose = (next: View) => {
    if (next === view || target !== view) return;
    setTarget(next);
    router.prefetch(href);
    if (next === "simple") {
      // The thumb slides over before the sky starts to fall.
      window.setTimeout(() => setWarping(true), 160);
      return;
    }
    const page = document.querySelector<HTMLElement>("[data-simple-page]");
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!page || reduce) { router.push(href); return; }
    page.animate([
      { transform: "none", filter: "none", opacity: 1 },
      { transform: "scale(0.94)", filter: "blur(6px)", opacity: 0 },
    ], { duration: 320, easing: "cubic-bezier(0.5, 0, 0.9, 0.4)", fill: "forwards" }).onfinish = () => router.push(href);
  };

  return (
    <>
      <div className={styles.switch} data-view-switch data-on={target} data-page={view} role="group" aria-label="How to view the site">
        <span className={styles.thumb} aria-hidden="true" />
        {(["islands", "simple"] as const).map((option) => (
          <button
            key={option}
            type="button"
            className={styles.option}
            aria-pressed={option === view}
            onPointerEnter={() => option !== view && router.prefetch(href)}
            onFocus={() => option !== view && router.prefetch(href)}
            onClick={() => choose(option)}
          >
            {option === "islands" ? "Islands" : "Simple"}
          </button>
        ))}
      </div>
      {warping ? <canvas ref={canvasRef} className={styles.overlay} aria-hidden="true" /> : null}
    </>
  );
}
