"use client";

import { useEffect, useState, type RefObject } from "react";

// On phones the island overhangs the screen by 3rem each side, so it shows at
// ~115vw; asking for 90vw made phones upscale a smaller file.
export const SHARP_STILL_SIZES = "(max-width: 760px) 115vw, 68vw";
// The opening view shows the islands small, so it asks for a lighter file.
export const PREVIEW_STILL_SIZES = "(max-width: 760px) 60vw, 34vw";

// The `sizes` an island's still should ask for. It starts with the light
// preview and asks for the full still only once that file has downloaded and
// decoded: switching `sizes` straight away swapped a showing island to a file
// still on its way, and it popped sharper (or blinked, in WebKit) mid-flight.
// The full still is fetched once the page has loaded and gone idle, while the
// islands are still small, or at once when travel starts.
export function useStillSizes(still: RefObject<HTMLImageElement | null>, warm: boolean) {
  const [wanted, setWanted] = useState(false);
  const [sharp, setSharp] = useState(false);

  useEffect(() => {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (connection?.saveData) return;
    let idle: number | undefined, timer: ReturnType<typeof setTimeout> | undefined;
    const want = () => setWanted(true);
    const schedule = () => {
      if ("requestIdleCallback" in window) idle = window.requestIdleCallback(want, { timeout: 4000 });
      else timer = setTimeout(want, 2000);
    };
    if (document.readyState === "complete") schedule();
    else window.addEventListener("load", schedule, { once: true });
    return () => {
      window.removeEventListener("load", schedule);
      if (idle !== undefined) window.cancelIdleCallback(idle);
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (sharp || !(warm || wanted)) return;
    const image = still.current;
    if (!image?.srcset) { setSharp(true); return; }
    let cancelled = false;
    // A detached copy picks the same file the still will once its sizes change.
    const probe = new window.Image();
    probe.decoding = "async";
    probe.sizes = SHARP_STILL_SIZES;
    probe.srcset = image.srcset;
    // If the full still can't load, ask for it anyway, as before.
    probe.decode().catch(() => undefined).then(() => { if (!cancelled) setSharp(true); });
    return () => { cancelled = true; };
  }, [still, warm, wanted, sharp]);

  return sharp ? SHARP_STILL_SIZES : PREVIEW_STILL_SIZES;
}
