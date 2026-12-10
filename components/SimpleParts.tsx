"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import styles from "@/app/simple/simple.module.css";

// What time it is where Carter is.
export function TaipeiTime() {
  const [time, setTime] = useState("");
  useEffect(() => {
    const format = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", hour: "numeric", minute: "2-digit" });
    const tick = () => setTime(format.format(new Date()));
    tick();
    const timer = window.setInterval(tick, 15_000);
    return () => window.clearInterval(timer);
  }, []);
  return <span className={styles.time} aria-label={time ? `${time} in Taipei` : undefined}>{time}</span>;
}

type Row = { href: string; title: string; meta?: string; image?: string; style?: CSSProperties };

// A list whose rows show their cover or screenshot beside the pointer.
// `hosts`: the meta is a web address; phones swap it for an arrow rather than
// cut it off.
export function PreviewRows({ rows, hosts = false }: { rows: Row[]; hosts?: boolean }) {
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
    return () => cancelAnimationFrame(frame);
  }, [active]);

  const move = (event: React.PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    target.current = { x: event.clientX + 24, y: event.clientY - 70 };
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
                if (!active) position.current = { x: event.clientX + 24, y: event.clientY - 70 };
                target.current = { x: event.clientX + 24, y: event.clientY - 70 };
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
      <div ref={previewRef} className={styles.preview} data-visible={Boolean(active)} aria-hidden="true"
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

// One of Carter's own posts at a time; the arrow deals another.
export function ThoughtShuffle({ thoughts }: { thoughts: Thought[] }) {
  const [index, setIndex] = useState(0);
  const thought = thoughts[index];
  const date = new Date(thought.date).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "Asia/Taipei" });
  return (
    <figure className={styles.thought}>
      <blockquote key={thought.source} className={styles.thoughtText}>
        <a href={thought.source} target="_blank" rel="noopener noreferrer">{thought.excerpt}</a>
      </blockquote>
      <figcaption className={styles.thoughtMeta}>
        <span>{thought.topic} · {date}</span>
        <button type="button" className={styles.shuffle} onClick={() => setIndex((index + 1) % thoughts.length)}>
          Another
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
    const name = document.querySelector<HTMLElement>("[data-name-text]");
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // The light runs through the name once, then the attribute goes so
    // nothing of it is left behind.
    const light = () => {
      if (!name || still) return;
      name.addEventListener("animationend", () => name.removeAttribute("data-lit"), { once: true });
      name.setAttribute("data-lit", "");
    };
    if (root.dataset.arrival !== "warp") {
      // Arriving directly: the name catches the light once it has risen in.
      const later = window.setTimeout(light, 700);
      return () => window.clearTimeout(later);
    }
    // The flag sets every line's delay, so it stays until they have all
    // finished; clearing it sooner would make them jump ahead.
    const settled = window.setTimeout(() => { delete root.dataset.arrival; }, 3600);
    if (!name || still) return () => window.clearTimeout(settled);
    const point = document.createElement("div");
    point.className = styles.point;
    point.setAttribute("aria-hidden", "true");
    document.body.append(point);
    // It lands on the first letter, where the light then starts its run. The
    // name is still held 10px low by its rise (see .in); aim for where it ends up.
    const rect = name.getBoundingClientRect();
    const from = { x: innerWidth / 2, y: innerHeight / 2 };
    const to = { x: rect.left + 6, y: rect.top + rect.height / 2 - 10 };
    // A gentle arc: out sideways first, then up into place.
    const mid = { x: from.x + (to.x - from.x) * 0.35, y: from.y + (to.y - from.y) * 0.75 };
    const flight = point.animate([
      { transform: `translate(${from.x}px, ${from.y}px) scale(2.6)`, opacity: 1 },
      { transform: `translate(${mid.x}px, ${mid.y}px) scale(1.7)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${to.x}px, ${to.y}px) scale(0.9)`, opacity: 1, offset: 0.9 },
      { transform: `translate(${to.x}px, ${to.y}px) scale(0.4)`, opacity: 0 },
    ], { duration: 900, easing: "cubic-bezier(0.55, 0, 0.25, 1)", fill: "forwards" });
    // The light passes into the letters as the point goes out.
    const handoff = window.setTimeout(light, 780);
    flight.onfinish = () => point.remove();
    return () => { flight.cancel(); point.remove(); window.clearTimeout(handoff); window.clearTimeout(settled); delete root.dataset.arrival; };
  }, []);
  return null;
}
