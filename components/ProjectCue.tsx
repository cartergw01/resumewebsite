import styles from "./WorkshopObjects.module.css";

// Trace the visible silhouettes in the same 1200 × 800 coordinates as the
// workshop render. The stool covers part of the shield's lower left edge.
const outlines: Record<string, string> = {
  "taipei-run": "M170 244 L241 254 L248 391 L220 432 L141 415 L151 404 V359 H145 L144 342 L154 324 L147 283 L151 263 Z",
  "poker-odds": "M472 388 L538 394 L533 435 L523 461 L460 455 V447 L471 427 Z",
  stocker: "M378 194 L438 201 L438 240 L378 232 Z",
  shield: "M577 460 A60 60 0 1 1 590 497 L588 480 Q590 470 577 464 Z",
  lightstick: "M592 188 Q592 183 598 182 L602 181 L625 194 Q627 198 618 210 L612 207 V231 Q621 236 608 239 Q596 237 604 231 V202 Z",
};

// A sibling of the hit area so clipping a touch target never cuts the line.
// Both travel with the object, including the ball after a shot.
export default function ProjectCue({ id, bounds, scale, x, y }: {
  id: string; bounds: number[]; scale: number; x: number; y: number;
}) {
  const [left, top, width, height] = bounds;
  return <svg aria-hidden="true" className={styles.cue} data-project-cue={id} viewBox={bounds.join(" ")}
    style={{ left: left * scale - x, top: top * scale - y, width: width * scale, height: height * scale }}>
    {id === "basketball"
      ? <circle cx={left + width / 2} cy={top + height / 2} r="21" />
      : <path d={outlines[id]} />}
  </svg>;
}
