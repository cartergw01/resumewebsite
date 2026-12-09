"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "./WarpToSimple.module.css";

const DEEP = "3, 6, 17"; // --cw-deep
const PAPER = "255, 247, 234"; // --cw-paper
const DURATION = 1350;

// The whole sky falls into one point: the islands spiral inward while the
// stars streak toward the centre, a last flash, and the simple page is what
// is left when it clears.
export default function WarpToSimple() {
  const router = useRouter();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [warping, setWarping] = useState(false);

  useEffect(() => {
    if (!warping) return;
    const canvas = canvasRef.current!;
    const context = canvas.getContext("2d")!;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const stage = document.querySelector<HTMLElement>("[data-island-stage]");
    const chrome = [...document.querySelectorAll<HTMLElement>(".site-nav, [data-warp-trigger]")];
    const animations: Animation[] = [];
    let frame = 0;
    let done = false;

    const finish = () => {
      if (done) return;
      done = true;
      router.push("/simple");
    };

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    context.scale(dpr, dpr);

    if (reduce) {
      // No spiral: the islands simply fade into the night.
      animations.push(canvas.animate([{ backgroundColor: `rgba(${DEEP}, 0)` }, { backgroundColor: `rgb(${DEEP})` }], { duration: 300, fill: "forwards" }));
      animations[0].onfinish = finish;
      return () => animations.forEach((animation) => animation.cancel());
    }

    chrome.forEach((element) => animations.push(element.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: "forwards" })));
    if (stage) {
      stage.style.transformOrigin = "50% 50%";
      animations.push(stage.animate([
        { transform: "none", filter: "none", opacity: 1 },
        { transform: "scale(0.82) rotate(-4deg)", filter: "brightness(1.15) blur(0px)", opacity: 1, offset: 0.35 },
        { transform: "scale(0.18) rotate(-24deg)", filter: "brightness(1.8) blur(3px)", opacity: 0.9, offset: 0.75 },
        { transform: "scale(0.001) rotate(-40deg)", filter: "brightness(4) blur(8px)", opacity: 0 },
      ], { duration: DURATION * 0.78, easing: "cubic-bezier(0.55, 0, 0.9, 0.35)", fill: "forwards" }));
    }

    // Stars on the edge of the screen, pulled ever faster into the centre.
    const cx = width / 2;
    const cy = height / 2;
    const reach = Math.hypot(cx, cy);
    const stars = Array.from({ length: Math.round(Math.min(520, (width * height) / 2600)) }, () => ({
      angle: Math.random() * Math.PI * 2,
      radius: reach * (0.25 + Math.random() * 0.95),
      weight: 0.4 + Math.random() * 1.1,
      spin: (Math.random() - 0.5) * 0.4,
    }));

    const start = performance.now();
    let last = start;
    const draw = (now: number) => {
      const t = Math.min(1, (now - start) / DURATION);
      const dt = Math.min(48, now - last) / 1000;
      last = now;
      context.clearRect(0, 0, width, height);

      // The night closes in from the edges as the pull grows.
      const dark = Math.min(1, Math.max(0, (t - 0.15) / 0.65));
      const veil = context.createRadialGradient(cx, cy, 0, cx, cy, reach);
      veil.addColorStop(0, `rgba(${DEEP}, ${dark * 0.55})`);
      veil.addColorStop(1, `rgba(${DEEP}, ${Math.min(1, dark * 1.4)})`);
      context.fillStyle = veil;
      context.fillRect(0, 0, width, height);

      const pull = 0.08 + Math.pow(t, 2.2) * 3.2; // screen reaches per second
      context.lineCap = "round";
      for (const star of stars) {
        const speed = pull * reach * (0.6 + star.weight * 0.4);
        star.radius -= speed * dt;
        star.angle += star.spin * dt * (1 + t * 4);
        if (star.radius < 4) {
          if (t > 0.7) continue;
          star.radius = reach * (0.9 + Math.random() * 0.3);
        }
        const trail = Math.min(reach * 0.5, speed * (0.03 + t * 0.12));
        const cos = Math.cos(star.angle), sin = Math.sin(star.angle);
        const near = Math.max(2, star.radius);
        const far = near + trail;
        const alpha = Math.min(1, 0.25 + t * 0.9) * Math.min(1, near / 40);
        context.strokeStyle = `rgba(${PAPER}, ${alpha})`;
        context.lineWidth = star.weight * (1 + t * 0.6);
        context.beginPath();
        context.moveTo(cx + cos * near, cy + sin * near);
        context.lineTo(cx + cos * far, cy + sin * far);
        context.stroke();
      }

      // The point everything fell into flares once, then goes out.
      if (t > 0.62) {
        const flare = Math.sin(Math.min(1, (t - 0.62) / 0.3) * Math.PI);
        const size = 10 + flare * Math.min(width, height) * 0.22;
        const glow = context.createRadialGradient(cx, cy, 0, cx, cy, size);
        glow.addColorStop(0, `rgba(255, 255, 255, ${flare})`);
        glow.addColorStop(0.18, `rgba(${PAPER}, ${flare * 0.65})`);
        glow.addColorStop(1, `rgba(${PAPER}, 0)`);
        context.fillStyle = glow;
        context.fillRect(cx - size, cy - size, size * 2, size * 2);
      }
      if (t > 0.9) {
        context.fillStyle = `rgba(${DEEP}, ${(t - 0.9) / 0.1})`;
        context.fillRect(0, 0, width, height);
      }

      if (t < 1) frame = requestAnimationFrame(draw);
      else finish();
    };
    frame = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(frame);
      animations.forEach((animation) => animation.cancel());
      if (stage) stage.style.transformOrigin = "";
    };
  }, [warping, router]);

  return (
    <>
      <button
        type="button"
        className={styles.trigger}
        data-warp-trigger
        onPointerEnter={() => router.prefetch("/simple")}
        onFocus={() => router.prefetch("/simple")}
        onClick={() => { router.prefetch("/simple"); setWarping(true); }}
        disabled={warping}
      >
        Simple version
      </button>
      {warping ? <canvas ref={canvasRef} className={styles.overlay} aria-hidden="true" /> : null}
    </>
  );
}
