// The collapse from the islands into the simple page. The islands are read
// pixel by pixel into coloured dust; that dust and the stars fall into one
// vortex at the centre of the screen, and everything that falls in feeds the
// light there, which flares once and goes out.

const DEEP = "3, 6, 17"; // --cw-deep
const PAPER = "255, 247, 234"; // --cw-paper
export const WARP_DURATION = 1900;
// The light's trip between the centre and the full stop, the same both ways.
export const FLIGHT_DURATION = 900;

// The one point of light the whole trip is about. It is a single element on
// <body>, outside React, so the same light survives the change of page in
// both directions: the collapse leaves it at the centre, the simple page flies
// it to the full stop, and the way back flies it home again. Drawing it once
// means there is no seam where one drawing of it hands over to another.
export function carriedLight(at: { x: number; y: number }, scale = 1) {
  const existing = document.querySelector<HTMLElement>("[data-carried-light]");
  if (existing) return existing;
  const light = document.createElement("div");
  light.dataset.carriedLight = "";
  light.setAttribute("aria-hidden", "true");
  Object.assign(light.style, {
    position: "fixed", top: "0", left: "0", zIndex: "1001", width: "6px", height: "6px",
    margin: "-3px 0 0 -3px", borderRadius: "50%", background: "#fff", pointerEvents: "none",
    boxShadow: `0 0 8px 2px rgba(${PAPER}, 0.9), 0 0 26px 8px rgba(${PAPER}, 0.28)`,
    transform: `translate(${at.x}px, ${at.y}px) scale(${scale})`,
  });
  document.body.append(light);
  return light;
}

// A comet tail behind the light while it flies: it points back along the way
// the light is actually moving and grows with its speed, so it stretches out
// mid-flight and draws back in as the light slows to land. Returns a stop.
export function lightTrail(light: HTMLElement) {
  const tail = document.createElement("div");
  tail.setAttribute("aria-hidden", "true");
  Object.assign(tail.style, {
    position: "fixed", top: "0", left: "0", zIndex: "1000", width: "0px", height: "5px",
    marginTop: "-2.5px", transformOrigin: "0 50%", pointerEvents: "none", opacity: "0",
    background: `linear-gradient(to right, rgba(${PAPER}, 0.8), rgba(${PAPER}, 0.25) 45%, rgba(${PAPER}, 0))`,
    clipPath: "polygon(0 15%, 100% 50%, 0 85%)", filter: "blur(0.5px)",
  });
  document.body.append(tail);
  let last: { x: number; y: number; t: number } | undefined;
  let length = 0, frame = 0;
  const tick = (now: number) => {
    const style = getComputedStyle(light);
    const matrix = new DOMMatrixReadOnly(style.transform === "none" ? undefined : style.transform);
    const x = matrix.e, y = matrix.f;
    if (last && now > last.t) {
      const dx = x - last.x, dy = y - last.y;
      const speed = Math.hypot(dx, dy) / ((now - last.t) / 1000);
      // Eased toward its target so a dropped frame doesn't make it flicker.
      length += (Math.min(150, speed * 0.085) - length) * 0.35;
      if (Math.hypot(dx, dy) > 0.2) {
        tail.style.transform = `translate(${x}px, ${y}px) rotate(${Math.atan2(-dy, -dx)}rad)`;
      }
      tail.style.width = `${length}px`;
      tail.style.opacity = String(Math.min(1, length / 24) * Number(style.opacity || 1));
    }
    last = { x, y, t: now };
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  return () => { cancelAnimationFrame(frame); tail.remove(); };
}

type Mote = {
  x: number; y: number; px: number; py: number;
  radius: number; angle: number;
  delay: number; weight: number; spin: number;
  star: boolean; gone: boolean; bucket: number;
};

function visibleOpacity(element: HTMLElement, stop: Element) {
  let opacity = 1;
  for (let node: HTMLElement | null = element; node && node !== stop; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.visibility === "hidden" || style.display === "none") return 0;
    opacity *= Number(style.opacity);
  }
  return opacity;
}

// Where an object-fit: contain image actually paints inside its box.
function paintedRect(image: HTMLImageElement) {
  const box = image.getBoundingClientRect();
  if (getComputedStyle(image).objectFit !== "contain") return box;
  const scale = Math.min(box.width / image.naturalWidth, box.height / image.naturalHeight);
  const width = image.naturalWidth * scale, height = image.naturalHeight * scale;
  return new DOMRect(box.left + (box.width - width) / 2, box.top + (box.height - height) / 2, width, height);
}

function islandImages() {
  const scene = document.querySelector('[data-island-scene][data-active="true"]') ?? document.body;
  const images = [...new Set(scene.querySelectorAll<HTMLImageElement>("[data-island-visual] img, [data-scene-art] img"))];
  return images.filter((image) => {
    if (!image.complete || !image.naturalWidth) return false;
    const rect = image.getBoundingClientRect();
    if (rect.width < 8 || rect.bottom < 0 || rect.top > innerHeight || rect.right < 0 || rect.left > innerWidth) return false;
    return visibleOpacity(image, scene) > 0.05;
  });
}

function sampleIslands(images: HTMLImageElement[], width: number, height: number) {
  const motes: Omit<Mote, "delay" | "radius" | "angle" | "px" | "py" | "gone" | "spin" | "star" | "weight">[] = [];
  const colors: string[] = [];
  if (!images.length) return { motes, colors, step: 6 };
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return { motes, colors, step: 6 };
  let area = 0;
  for (const image of images) {
    const rect = paintedRect(image);
    context.filter = getComputedStyle(image).filter === "none" ? "none" : getComputedStyle(image).filter;
    context.drawImage(image, rect.left, rect.top, rect.width, rect.height);
    area += rect.width * rect.height * 0.5;
  }
  // Enough dust to read as the island, few enough for a phone to fly.
  const budget = width < 760 ? 3200 : 7000;
  const step = Math.max(3, Math.min(12, Math.round(Math.sqrt(area / budget))));
  let pixels: Uint8ClampedArray;
  try { pixels = context.getImageData(0, 0, width, height).data; } catch { return { motes, colors, step }; }
  const buckets = new Map<number, number>();
  for (let y = step / 2; y < height; y += step) {
    for (let x = step / 2; x < width; x += step) {
      const jx = Math.min(width - 1, Math.round(x + (Math.random() - 0.5) * step * 0.6));
      const jy = Math.min(height - 1, Math.round(y + (Math.random() - 0.5) * step * 0.6));
      const i = (jy * width + jx) * 4;
      if (pixels[i + 3] < 150) continue;
      // Sixteen levels a channel: few enough colours to draw in batches.
      const key = (pixels[i] >> 4) << 8 | (pixels[i + 1] >> 4) << 4 | pixels[i + 2] >> 4;
      let bucket = buckets.get(key);
      if (bucket === undefined) {
        bucket = colors.length;
        buckets.set(key, bucket);
        colors.push(`rgb(${pixels[i]}, ${pixels[i + 1]}, ${pixels[i + 2]})`);
      }
      motes.push({ x: jx, y: jy, bucket });
    }
  }
  return { motes, colors, step };
}

export function runWarp(canvas: HTMLCanvasElement, onDone: () => void) {
  const context = canvas.getContext("2d")!;
  const width = innerWidth, height = innerHeight;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = width * dpr; canvas.height = height * dpr;
  context.scale(dpr, dpr);
  const animations: Animation[] = [];
  let frame = 0, finished = false;
  let light: HTMLElement | undefined;
  const finish = () => {
    if (finished) return;
    finished = true;
    // If the simple page never picks the light up, it must not stay behind.
    if (light) { const left = light; window.setTimeout(() => { if (!left.dataset.flying) left.remove(); }, 3000); }
    onDone();
  };

  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const fade = canvas.animate([{ backgroundColor: `rgba(${DEEP}, 0)` }, { backgroundColor: `rgb(${DEEP})` }], { duration: 300, fill: "forwards" });
    fade.onfinish = finish;
    return () => fade.cancel();
  }

  const cx = width / 2, cy = height / 2;
  const reach = Math.hypot(cx, cy);
  const images = islandImages();
  const { motes: dust, colors, step } = sampleIslands(images, width, height);
  const starBucket = colors.length;
  colors.push(`rgb(${PAPER})`);

  const motes: Mote[] = dust.map(({ x, y, bucket }) => {
    const radius = Math.hypot(x - cx, y - cy);
    // The far side of each island comes loose first, unevenly.
    const delay = 0.12 + (1 - Math.min(1, radius / reach)) * 0.38 + Math.random() * 0.22;
    return { x, y, px: x, py: y, radius, angle: Math.atan2(y - cy, x - cx), delay, weight: 0.7 + Math.random() * 0.6, spin: 0, star: false, gone: false, bucket };
  });
  const starCount = Math.round(Math.min(420, (width * height) / 3200));
  for (let n = 0; n < starCount; n++) {
    const radius = reach * (0.3 + Math.random() * 0.9), angle = Math.random() * Math.PI * 2;
    const x = cx + Math.cos(angle) * radius, y = cy + Math.sin(angle) * radius;
    motes.push({ x, y, px: x, py: y, radius, angle, delay: 0, weight: 0.4 + Math.random() * 1.1, spin: (Math.random() - 0.5) * 0.3, star: true, gone: false, bucket: starBucket });
  }
  const total = dust.length || 1;
  let absorbed = 0;

  // The pictures hand over to their dust, and the rest of the scene is pulled
  // after it: copy and header first, the sky last.
  const ease = "cubic-bezier(0.5, 0, 0.9, 0.4)";
  // The art (islands, their labels) hands over to its dust in place.
  const art = document.querySelectorAll<HTMLElement>('[data-island-scene][data-active="true"] [data-scene-art], [data-next-scene], [data-scene-nav]');
  art.forEach((element) => animations.push(element.animate([{ opacity: 1 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }], { duration: WARP_DURATION * 0.24, fill: "forwards" })));
  document.querySelectorAll<HTMLElement>(".site-nav").forEach((element) => animations.push(element.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: "forwards" })));
  document.querySelectorAll<HTMLElement>('[data-island-scene][data-active="true"] [data-scene-copy], [data-island-control]').forEach((element) => {
    const rect = element.getBoundingClientRect();
    const dx = cx - (rect.left + rect.width / 2), dy = cy - (rect.top + rect.height / 2);
    animations.push(element.animate([
      { transform: "none", filter: "none", opacity: 1 },
      { transform: `translate(${dx * 0.9}px, ${dy * 0.9}px) scale(0.05) rotate(-30deg)`, filter: "blur(6px)", opacity: 0 },
    ], { duration: WARP_DURATION * 0.55, delay: WARP_DURATION * 0.08, easing: ease, fill: "both" }));
  });
  const stage = document.querySelector<HTMLElement>("[data-island-stage]");
  if (stage) {
    stage.style.transformOrigin = "50% 50%";
    animations.push(stage.animate([
      { transform: "none", filter: "none", opacity: 1 },
      { transform: "scale(0.96)", filter: "brightness(0.9)", opacity: 1, offset: 0.35 },
      { transform: "scale(0.2) rotate(-30deg)", filter: "brightness(0.4) blur(4px)", opacity: 0 },
    ], { duration: WARP_DURATION * 0.8, easing: ease, fill: "forwards" }));
  }

  const paths = colors.map(() => new Path2D());
  const start = performance.now();
  let last = start;
  const draw = (now: number) => {
    const elapsed = (now - start) / 1000;
    const t = Math.min(1, elapsed * 1000 / WARP_DURATION);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    context.clearRect(0, 0, width, height);

    const dark = Math.min(1, Math.max(0, (t - 0.2) / 0.6));
    const veil = context.createRadialGradient(cx, cy, 0, cx, cy, reach);
    veil.addColorStop(0, `rgba(${DEEP}, ${dark * 0.5})`);
    veil.addColorStop(1, `rgba(${DEEP}, ${Math.min(1, dark * 1.4)})`);
    context.fillStyle = veil;
    context.fillRect(0, 0, width, height);

    for (let i = 0; i < paths.length; i++) paths[i] = new Path2D();
    for (const mote of motes) {
      if (mote.gone) continue;
      const age = elapsed - mote.delay * WARP_DURATION / 1000;
      if (age > 0) {
        // One shared field: a pull that keeps accelerating, and a swirl that
        // tightens near the centre, so dust and stars spiral in together.
        const pull = mote.star ? 0.06 + Math.pow(t, 2.2) * 3 : 0.03 + age * age * 2.6;
        mote.radius -= pull * reach * (0.6 + mote.weight * 0.4) * dt;
        mote.angle += (mote.spin + 0.55 / (mote.radius / reach + 0.07) * Math.min(1, t * 2.5)) * dt;
        if (mote.radius < 3) {
          if (mote.star && t < 0.68) {
            mote.radius = reach * (0.95 + Math.random() * 0.3);
            mote.x = mote.px = cx + Math.cos(mote.angle) * mote.radius;
            mote.y = mote.py = cy + Math.sin(mote.angle) * mote.radius;
            continue;
          }
          mote.gone = true;
          if (!mote.star) absorbed++;
          continue;
        }
        mote.px = mote.x; mote.py = mote.y;
        mote.x = cx + Math.cos(mote.angle) * mote.radius;
        mote.y = cy + Math.sin(mote.angle) * mote.radius;
      }
      // A streak along the way it is actually moving, longer the faster it goes.
      const trail = mote.star ? 2 + t * 5 : 1.5 + Math.max(0, age) * 4;
      const path = paths[mote.bucket];
      path.moveTo(mote.x + (mote.px - mote.x) * trail, mote.y + (mote.py - mote.y) * trail);
      path.lineTo(mote.x + 0.01, mote.y);
    }
    context.lineCap = "round";
    for (let i = 0; i < paths.length; i++) {
      const star = i === starBucket;
      context.strokeStyle = colors[i];
      context.globalAlpha = star ? Math.min(1, 0.3 + t * 0.9) : 1;
      context.lineWidth = star ? 1 + t * 0.8 : Math.max(1, step * 1.15 * (1 - Math.min(0.75, t * 1.1)));
      context.stroke(paths[i]);
    }
    context.globalAlpha = 1;

    // Everything that falls in feeds the light at the centre.
    const fed = absorbed / total;
    const flash = t > 0.74 ? Math.sin(Math.min(1, (t - 0.74) / 0.2) * Math.PI) : 0;
    const glowAmount = Math.min(1, fed * 0.9 + flash);
    if (glowAmount > 0.01) {
      const size = 6 + (fed * 0.08 + flash * 0.26) * Math.min(width, height);
      const glow = context.createRadialGradient(cx, cy, 0, cx, cy, size);
      glow.addColorStop(0, `rgba(255, 255, 255, ${glowAmount})`);
      glow.addColorStop(0.2, `rgba(${PAPER}, ${glowAmount * 0.6})`);
      glow.addColorStop(1, `rgba(${PAPER}, 0)`);
      context.fillStyle = glow;
      context.fillRect(cx - size, cy - size, size * 2, size * 2);
    }
    if (t > 0.9) {
      context.fillStyle = `rgba(${DEEP}, ${(t - 0.9) / 0.1})`;
      context.fillRect(0, 0, width, height);
    }
    // One point survives the dark: the light itself, which the simple page
    // picks up from here and carries to the name (SimpleParts.tsx, Arrival).
    if (t > 0.6) {
      light ??= carriedLight({ x: cx, y: cy }, 2.6);
      light.style.opacity = String(Math.min(1, (t - 0.6) / 0.15));
    }

    if (t < 1) frame = requestAnimationFrame(draw);
    else finish();
  };
  frame = requestAnimationFrame(draw);

  return () => {
    cancelAnimationFrame(frame);
    animations.forEach((animation) => animation.cancel());
    if (stage) stage.style.transformOrigin = "";
    // Stopped part way: nothing to hand over.
    if (!finished) light?.remove();
  };
}

// The way back: the light the islands fell into lets them out again, as a
// release rather than the collapse played backwards. The homepage starts
// hidden (app/globals.css, :root[data-arrival="unwarp"]). The light holds for
// a beat, drawing the stars in, then bursts: a shockwave sweeps out across the
// screen, lifting the dark as it goes and carrying the islands' own pixels out
// to where they belong. Each island flashes solid the moment the wave has
// brought all of it, and the stars drop out of hyperspace: long streaks that
// snap back to points.
// The burst is the same length as the collapse, so in and out run at one speed.
export const UNWARP_DURATION = WARP_DURATION;
// The beat before the burst.
export const UNWARP_HOLD = 360;
// The share of the burst the shockwave takes to cross the whole screen.
const RING = 0.5;

export function islandsReady(timeout = 900) {
  return new Promise<void>((resolve) => {
    const started = performance.now();
    const check = () => {
      if (islandImages().length || performance.now() - started > timeout) resolve();
      else requestAnimationFrame(check);
    };
    check();
  });
}

// The wave's radius, as a share of the farthest corner, at a point in the
// burst (0-1): fast out of the light, slowing as it reaches the edges.
const ringAt = (t: number) => 1 - Math.pow(1 - Math.min(1, t / RING), 3);
// When (0-1 through the burst) the wave reaches a share of that distance.
const ringReaches = (share: number) => RING * (1 - Math.cbrt(1 - Math.min(1, share)));

export function runUnwarp(canvas: HTMLCanvasElement, origin: { x: number; y: number }, onDone: () => void) {
  const context = canvas.getContext("2d")!;
  const width = innerWidth, height = innerHeight;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = width * dpr; canvas.height = height * dpr;
  context.scale(dpr, dpr);
  let frame = 0, finished = false;
  const finish = () => { if (!finished) { finished = true; onDone(); } };

  const cx = origin.x, cy = origin.y;
  const reach = Math.max(Math.hypot(cx, cy), Math.hypot(width - cx, cy), Math.hypot(cx, height - cy), Math.hypot(width - cx, height - cy));
  const images = islandImages();
  const { motes: dust, colors, step } = sampleIslands(images, width, height);
  const starBucket = colors.length;
  colors.push(`rgb(${PAPER})`);

  // Each island stays hidden until the wave has passed its far edge, then
  // flashes solid.
  const snaps = images.map((image) => {
    const box = paintedRect(image);
    const far = Math.max(...[[box.left, box.top], [box.right, box.top], [box.left, box.bottom], [box.right, box.bottom]]
      .map(([x, y]) => Math.hypot(x - cx, y - cy)));
    const at = UNWARP_HOLD + ringReaches(far / reach) * UNWARP_DURATION;
    const base = getComputedStyle(image).filter;
    const own = base === "none" ? "" : `${base} `;
    return image.animate([
      { opacity: 0, filter: `${own}brightness(2.6)` },
      { opacity: 1, filter: `${own}brightness(2.6)`, offset: 0.12 },
      { opacity: 1, filter: base === "none" ? "brightness(1)" : base },
    ], { duration: 520, delay: at, easing: "ease-out", fill: "backwards" });
  });

  // The dust rides the wave out: each grain leaves the light, unwinds, and
  // lands as the wave reaches its place.
  type Grain = { R: number; theta: number; turn: number; lands: number; bucket: number; px: number; py: number };
  const grains: Grain[] = dust.map(({ x, y, bucket }) => {
    const R = Math.hypot(x - cx, y - cy);
    return { R, theta: Math.atan2(y - cy, x - cx), turn: 1.6 * (1 - 0.5 * Math.min(1, R / reach)), lands: ringReaches(R / reach), bucket, px: cx, py: cy };
  });
  // Stars: drawn in during the hold, then out of hyperspace to points all
  // over the sky.
  type Star = { a: number; r0: number; hx: number; hy: number; R: number; delay: number; span: number; px: number; py: number };
  const starCount = Math.round(Math.min(260, (width * height) / 5000));
  const stars: Star[] = Array.from({ length: starCount }, () => {
    const hx = Math.random() * width, hy = Math.random() * height;
    return { a: Math.atan2(hy - cy, hx - cx), r0: reach * (0.25 + Math.random() * 0.8), hx, hy, R: Math.hypot(hx - cx, hy - cy), delay: Math.random() * 0.08, span: 0.32 + Math.random() * 0.2, px: cx, py: cy };
  });

  const paths = colors.map(() => new Path2D());
  const start = performance.now();
  const draw = (now: number) => {
    const elapsed = now - start;
    context.clearRect(0, 0, width, height);
    context.lineCap = "round";

    if (elapsed < UNWARP_HOLD) {
      // The hold: the light gathers itself and the stars lean in toward it.
      const h = elapsed / UNWARP_HOLD;
      context.fillStyle = `rgb(${DEEP})`;
      context.fillRect(0, 0, width, height);
      const pull = new Path2D();
      for (const star of stars) {
        const r = star.r0 * (1 - 0.14 * h * h);
        const tail = 6 + 30 * h * h;
        pull.moveTo(cx + Math.cos(star.a) * (r + tail), cy + Math.sin(star.a) * (r + tail));
        pull.lineTo(cx + Math.cos(star.a) * r, cy + Math.sin(star.a) * r);
      }
      context.strokeStyle = `rgba(${PAPER}, ${0.15 + 0.45 * h})`;
      context.lineWidth = 1;
      context.stroke(pull);
      const size = 8 + h * h * 0.09 * Math.min(width, height);
      const glow = context.createRadialGradient(cx, cy, 0, cx, cy, size);
      glow.addColorStop(0, `rgba(255, 255, 255, ${0.4 + 0.6 * h})`);
      glow.addColorStop(0.25, `rgba(${PAPER}, ${0.35 * h})`);
      glow.addColorStop(1, `rgba(${PAPER}, 0)`);
      context.fillStyle = glow;
      context.fillRect(cx - size, cy - size, size * 2, size * 2);
      frame = requestAnimationFrame(draw);
      return;
    }

    const t = Math.min(1, (elapsed - UNWARP_HOLD) / UNWARP_DURATION);
    const ring = ringAt(t) * reach;

    // The dark lifts behind the wave: clear inside it, still night beyond.
    if (t < RING) {
      const dark = context.createRadialGradient(cx, cy, Math.max(0, ring - 70), cx, cy, ring + 1);
      dark.addColorStop(0, `rgba(${DEEP}, 0)`);
      dark.addColorStop(1, `rgb(${DEEP})`);
      context.fillStyle = dark;
      context.fillRect(0, 0, width, height);
    }

    for (let i = 0; i < paths.length; i++) paths[i] = new Path2D();
    for (const grain of grains) {
      // Gone a moment after landing: its island has snapped solid under it.
      if (t > grain.lands + 0.1) continue;
      const radius = Math.min(grain.R, ring * 0.985);
      const q = grain.R ? radius / grain.R : 1;
      const angle = grain.theta - grain.turn * Math.pow(1 - q, 1.5);
      const x = cx + Math.cos(angle) * radius, y = cy + Math.sin(angle) * radius;
      const trail = q < 1 ? 2 : 0;
      const path = paths[grain.bucket];
      path.moveTo(x + (grain.px - x) * trail, y + (grain.py - y) * trail);
      path.lineTo(x + 0.01, y);
      grain.px = x; grain.py = y;
    }
    const starPath = paths[starBucket];
    for (const star of stars) {
      const p = Math.min(1, Math.max(0, (t - star.delay) / star.span));
      if (p <= 0) continue;
      // Fast out of the light, braking hard: a long streak that shrinks to a point.
      const ease = 1 - Math.pow(1 - p, 4);
      const r = star.R * ease;
      const streak = Math.min(star.R * 0.7, 280) * Math.pow(1 - ease, 1.2);
      const x = cx + Math.cos(star.a) * r, y = cy + Math.sin(star.a) * r;
      starPath.moveTo(x - Math.cos(star.a) * streak, y - Math.sin(star.a) * streak);
      starPath.lineTo(x + 0.01, y);
    }
    for (let i = 0; i < paths.length; i++) {
      const star = i === starBucket;
      context.strokeStyle = colors[i];
      // The landed stars hand over to the sky's own as the overlay goes.
      context.globalAlpha = star ? Math.max(0, Math.min(1, (0.85 - t) / 0.25)) : 1;
      context.lineWidth = star ? 1.4 : Math.max(1, step * 1.1);
      context.stroke(paths[i]);
    }
    context.globalAlpha = 1;

    // The shockwave itself: a bright edge, thinning and fading as it widens.
    if (t < RING) {
      const w = 1 - t / RING;
      context.strokeStyle = `rgba(${PAPER}, ${0.75 * Math.pow(w, 0.8)})`;
      context.lineWidth = 1.5 + 9 * w;
      context.beginPath();
      context.arc(cx, cy, Math.max(1, ring), 0, Math.PI * 2);
      context.stroke();
    }
    // The flash of the burst.
    const flash = Math.max(0, 1 - t / 0.16);
    if (flash > 0.01) {
      const size = 10 + (1 - flash) * 0.4 * Math.min(width, height);
      const bloom = context.createRadialGradient(cx, cy, 0, cx, cy, size);
      bloom.addColorStop(0, `rgba(255, 255, 255, ${flash})`);
      bloom.addColorStop(0.25, `rgba(${PAPER}, ${flash * 0.55})`);
      bloom.addColorStop(1, `rgba(${PAPER}, 0)`);
      context.fillStyle = bloom;
      context.fillRect(cx - size, cy - size, size * 2, size * 2);
    }

    if (t < 1) frame = requestAnimationFrame(draw);
    else finish();
  };
  frame = requestAnimationFrame(draw);
  return () => { cancelAnimationFrame(frame); snaps.forEach((animation) => animation.cancel()); };
}
