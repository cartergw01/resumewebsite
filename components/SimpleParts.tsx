"use client";

import { useEffect, useRef, useState } from "react";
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

type Row = { href: string; title: string; meta?: string; image?: string };

// A list whose rows show their cover or screenshot beside the pointer.
export function PreviewRows({ rows }: { rows: Row[] }) {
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
      <ul className={styles.list} onPointerMove={move} onPointerLeave={() => setActive(null)}>
        {rows.map((row) => (
          <li key={row.href}>
            <a
              className={styles.row}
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
