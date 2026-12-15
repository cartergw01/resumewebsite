"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import styles from "@/app/simple/simple.module.css";
import { carriedLight, FLIGHT_DURATION, lightTrail } from "@/lib/warp";

const THEME_KEY = "carter-simple-theme";
// On a direct visit, paint the saved background before React hydrates.
const initialTheme = `try {
  if (localStorage.getItem("${THEME_KEY}") === "light") document.documentElement.dataset.simpleTheme = "light";
} catch {}`;

export function ThemeToggle() {
  const [light, setLight] = useState(false);

  const apply = (isLight: boolean) => {
    document.documentElement.dataset.simpleTheme = isLight ? "light" : "dark";
    setLight(isLight);
  };

  // Client-side arrivals from Islands skip the inline script.
  useLayoutEffect(() => {
    try { apply(localStorage.getItem(THEME_KEY) === "light"); } catch { apply(false); }
    return () => { delete document.documentElement.dataset.simpleTheme; };
  }, []);

  const toggle = () => {
    apply(!light);
    try { localStorage.setItem(THEME_KEY, light ? "dark" : "light"); } catch { /* Storage is optional. */ }
  };

  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: initialTheme }} />
      <meta name="theme-color" content={light ? "#fbf9f4" : "#030611"} />
      <meta name="color-scheme" content={light ? "light" : "dark"} />
      <button type="button" className={styles.themeToggle} aria-label={light ? "Dark mode" : "Light mode"} onClick={toggle}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {light ? (
            <path d="M20.7 14A9 9 0 0 1 10 3.3 9 9 0 1 0 20.7 14Z" />
          ) : (
            <>
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
            </>
          )}
        </svg>
      </button>
    </>
  );
}

type Row = { href: string; title: string; meta?: string; image?: string; style?: CSSProperties };

// A list whose rows show their cover or screenshot beside the pointer.
// `hosts`: the meta is a web address; phones swap it for an arrow rather than
// cut it off. `pages`: the pictures are pages (the top of each essay), so the
// preview is tall like one.
export function PreviewRows({ rows, hosts = false, pages = false }: { rows: Row[]; hosts?: boolean; pages?: boolean }) {
  const previewRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<string | null>(null);
  const target = useRef({ x: 0, y: 0 });
  const position = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (!active) return;
    let frame = 0;
    const follow = () => {
      position.current.x += (target.current.x - position.current.x) * 0.2;
      position.current.y += (target.current.y - position.current.y) * 0.2;
      previewRef.current?.style.setProperty("translate", `${position.current.x}px ${position.current.y}px`);
      frame = requestAnimationFrame(follow);
    };
    frame = requestAnimationFrame(follow);
    // A scroll moves the rows out from under a still pointer: the preview
    // would be left describing a row it's no longer over.
    const hide = () => setActive(null);
    window.addEventListener("scroll", hide, { passive: true });
    return () => { cancelAnimationFrame(frame); window.removeEventListener("scroll", hide); };
  }, [active]);

  // Beside the pointer, a little above it, and never off the bottom of the window.
  const place = (event: React.PointerEvent) => {
    const height = previewRef.current?.offsetHeight ?? 0;
    return { x: event.clientX + 24, y: Math.min(event.clientY - (pages ? 90 : 70), innerHeight - height - 16) };
  };
  const move = (event: React.PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    target.current = place(event);
  };

  return (
    <>
      <ul className={`${styles.list}${hosts ? ` ${styles.hosts}` : ""}`} onPointerMove={move} onPointerLeave={() => setActive(null)}>
        {rows.map((row) => (
          <li key={row.href}>
            <a
              className={`${styles.row} ${styles.in}`}
              style={row.style}
              href={row.href}
              target="_blank"
              rel="noopener noreferrer"
              onPointerEnter={(event) => {
                if (event.pointerType !== "mouse" || !row.image) return setActive(null);
                if (!active) position.current = place(event);
                target.current = place(event);
                setActive(row.image);
              }}
            >
              <span className={styles.title}>{row.title}</span>
              {row.meta ? <span className={styles.meta}>{row.meta}</span> : null}
              {hosts ? (
                <svg className={styles.out} width="11" height="11" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M5 11 11 5m0 0H6m5 0v5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              ) : null}
            </a>
          </li>
        ))}
      </ul>
      <div ref={previewRef} className={styles.preview} data-visible={Boolean(active)} data-shape={pages ? "page" : undefined} aria-hidden="true"
        style={{ translate: `${position.current.x}px ${position.current.y}px` }}>
        {rows.filter((row) => row.image).map((row) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={row.image} src={row.image} alt="" loading="lazy" decoding="async" data-shown={row.image === active} />
        ))}
      </div>
    </>
  );
}

type Thought = { source: string; date: string; excerpt: string; topic: string };

// One of Carter's own posts at a time; the arrow deals another. The old one
// fades out, the card eases to the new one's height, and the new one rises in.
export function ThoughtShuffle({ thoughts }: { thoughts: Thought[] }) {
  const [index, setIndex] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const from = useRef<number | null>(null);
  const thought = thoughts[index];
  const date = new Date(thought.date).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "Asia/Taipei" });

  // After the swap renders: ease from the old height to the new one.
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box || from.current === null) return;
    box.getAnimations().forEach((animation) => animation.cancel());
    const to = box.offsetHeight;
    if (Math.abs(to - from.current) > 1) {
      box.animate([{ height: `${from.current}px` }, { height: `${to}px` }], { duration: 320, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
    }
    from.current = null;
    busy.current = false;
  }, [index]);

  const deal = () => {
    const box = boxRef.current;
    const nextIndex = (index + 1) % thoughts.length;
    if (!box || matchMedia("(prefers-reduced-motion: reduce)").matches) return setIndex(nextIndex);
    if (busy.current) return;
    busy.current = true;
    from.current = box.offsetHeight;
    let dealt = false;
    const swap = () => { if (!dealt) { dealt = true; setIndex(nextIndex); } };
    box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, easing: "ease-in", fill: "forwards" }).onfinish = swap;
    window.setTimeout(swap, 260);
  };

  return (
    <figure className={styles.thought}>
      <div ref={boxRef} className={styles.thoughtBox}>
        <blockquote key={thought.source} className={styles.thoughtText}>
          <a href={thought.source} target="_blank" rel="noopener noreferrer">{thought.excerpt}</a>
        </blockquote>
      </div>
      <figcaption className={styles.thoughtMeta}>
        <span key={thought.source} className={styles.thoughtWhen}>{thought.topic} · {date}</span>
        <button type="button" className={styles.shuffle} onClick={deal}>
          next thought
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M3 8h10m0 0-4.5-4.5M13 8l-4.5 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </figcaption>
    </figure>
  );
}

// Coming out of the warp, the point of light the islands fell into is still in
// the middle of the screen. It arcs up to the name and becomes the dot beside
// it; the page writes itself in behind it (the --base delay in the CSS).
export function Arrival() {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const stop = document.querySelector<HTMLElement>("[data-stop]");
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // The stop flares once and cools; the attribute goes when it has.
    const light = () => {
      if (!stop) return;
      stop.setAttribute("data-landed", "");
      if (still) return;
      stop.addEventListener("animationend", () => stop.removeAttribute("data-lit"), { once: true });
      stop.setAttribute("data-lit", "");
    };
    if (root.dataset.arrival !== "warp") {
      document.querySelector("[data-carried-light]")?.remove();
      // Arriving directly: a faint flare once the name has risen in.
      const later = window.setTimeout(light, 700);
      return () => window.clearTimeout(later);
    }
    // The flag sets every line's delay, so it stays until they have all
    // finished; clearing it sooner would make them jump ahead.
    // Only this arrival's flag: on the way back out it means something else.
    const forget = () => { if (root.dataset.arrival === "warp") delete root.dataset.arrival; };
    const settled = window.setTimeout(forget, 3600);
    if (!stop || still) {
      document.querySelector("[data-carried-light]")?.remove();
      light();
      return () => window.clearTimeout(settled);
    }
    // The very light the islands fell into, still where the collapse left it.
    const point = carriedLight({ x: innerWidth / 2, y: innerHeight / 2 }, 2.6);
    point.dataset.flying = "";
    let flight: Animation | undefined;
    let stopTrail = () => {};
    let handoff = 0;
    // Measure two frames on: the page we came from tidies its own layout up
    // just after this one mounts, which can still move the name (by ~100px
    // on phones).
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        // Aim for the dot of the full stop, near the baseline. The name is still
        // held 10px low by its rise (see .in); aim for where it ends up.
        const rect = stop.getBoundingClientRect();
        const from = { x: innerWidth / 2, y: innerHeight / 2 };
        const to = { x: rect.left + rect.width * 0.5, y: rect.top + rect.height * 0.72 - 10 };
        // A gentle arc: out sideways first, then up into place.
        const mid = { x: from.x + (to.x - from.x) * 0.35, y: from.y + (to.y - from.y) * 0.75 };
        flight = point.animate([
          { transform: `translate(${from.x}px, ${from.y}px) scale(2.6)`, opacity: 1 },
          { transform: `translate(${mid.x}px, ${mid.y}px) scale(1.7)`, opacity: 1, offset: 0.55 },
          { transform: `translate(${to.x}px, ${to.y}px) scale(1)`, opacity: 1, offset: 0.9 },
          { transform: `translate(${to.x}px, ${to.y}px) scale(0.6)`, opacity: 0 },
        ], { duration: FLIGHT_DURATION, easing: "cubic-bezier(0.55, 0, 0.25, 1)", fill: "forwards" });
        stopTrail = lightTrail(point);
        // The point becomes the stop as it goes out.
        handoff = window.setTimeout(light, FLIGHT_DURATION - 100);
        flight.onfinish = () => { stopTrail(); point.remove(); };
      });
    });
    return () => { cancelAnimationFrame(frame); flight?.cancel(); stopTrail(); point.remove(); window.clearTimeout(handoff); window.clearTimeout(settled); light(); forget(); };
  }, []);
  return null;
}
