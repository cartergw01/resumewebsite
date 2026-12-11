// The collapse from the islands into the simple page. The islands are read
// pixel by pixel into coloured dust; that dust and the stars fall into one
// vortex at the centre of the screen, and everything that falls in feeds the
// light there, which flares once and goes out.

const DEEP = "3, 6, 17"; // --cw-deep
const PAPER = "255, 247, 234"; // --cw-paper
export const WARP_DURATION = 1900;
// The light's trip between the centre and the full stop, the same both ways.
export const FLIGHT_DURATION = 900;
// On the way back the light leaves the instant it's clicked, fast at first,
// and the islands start pouring out once it has all but arrived.
export const RETURN_EASING = "cubic-bezier(0.25, 0.7, 0.35, 1)";
export const RETURN_ARRIVES = 0.8;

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
    // The light is gone (its page tidied it away): so is its tail.
    if (!light.isConnected) { tail.remove(); return; }
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  const stop = () => { cancelAnimationFrame(frame); tail.remove(); };
  // Kept on the light, so whichever page it ends up on can stop it.
  (light as HTMLElement & { stopTrail?: () => void }).stopTrail = stop;
  return stop;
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

// The way back: the light the islands fell into lets them out again. The
// homepage starts hidden (app/globals.css, :root[data-arrival="unwarp"]);
// the islands' own pixels stream out of the point along an unwinding spiral
// and settle where they belong, the stars shoot outward past the edges, the
// dark lifts, and the real scene fades in under its dust.
// The same length as the collapse, so in and out run at one speed.
export const UNWARP_DURATION = WARP_DURATION;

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
  const { motes: dust, colors, step } = sampleIslands(islandImages(), width, height);
  const starBucket = colors.length;
  colors.push(`rgb(${PAPER})`);

  type Out = { R: number; theta: number; turn: number; delay: number; span: number; star: boolean; bucket: number; px: number; py: number; born: boolean };
  const motes: Out[] = dust.map(({ x, y, bucket }) => {
    const R = Math.hypot(x - cx, y - cy), theta = Math.atan2(y - cy, x - cx);
    // Near the light first, the far side of each island last: the collapse
    // played backwards.
    return { R, theta, turn: 2.4 * (1 - 0.5 * Math.min(1, R / reach)), delay: 0.06 + Math.min(1, R / reach) * 0.3 + Math.random() * 0.1, span: 0.5, star: false, bucket, px: cx, py: cy, born: false };
  });
  const starCount = Math.round(Math.min(320, (width * height) / 4200));
  for (let n = 0; n < starCount; n++) {
    motes.push({ R: reach * (1.05 + Math.random() * 0.3), theta: Math.random() * Math.PI * 2, turn: 0.6 + Math.random() * 0.5, delay: Math.random() * 0.3, span: 0.42 + Math.random() * 0.2, star: true, bucket: starBucket, px: cx, py: cy, born: false });
  }

  const paths = colors.map(() => new Path2D());
  const start = performance.now();
  const draw = (now: number) => {
    const t = Math.min(1, (now - start) / UNWARP_DURATION);
    context.clearRect(0, 0, width, height);
    // The dark the simple page left lifts off the sky.
    const dark = Math.max(0, 1 - t / 0.55);
    if (dark > 0) { context.fillStyle = `rgba(${DEEP}, ${dark})`; context.fillRect(0, 0, width, height); }

    for (let i = 0; i < paths.length; i++) paths[i] = new Path2D();
    for (const mote of motes) {
      const p = Math.min(1, Math.max(0, (t - mote.delay) / mote.span));
      if (p <= 0) continue;
      if (mote.star && p >= 1) continue;
      // Fast out of the light, settling into place.
      const ease = 1 - Math.pow(1 - p, 3);
      const radius = mote.R * ease;
      const angle = mote.theta - mote.turn * Math.pow(1 - ease, 1.5);
      const x = cx + Math.cos(angle) * radius, y = cy + Math.sin(angle) * radius;
      if (!mote.born) { mote.born = true; mote.px = x; mote.py = y; }
      const trail = mote.star ? 2.5 : 1.6 * (1 - ease);
      const path = paths[mote.bucket];
      path.moveTo(x + (mote.px - x) * trail, y + (mote.py - y) * trail);
      path.lineTo(x + 0.01, y);
      mote.px = x; mote.py = y;
    }
    context.lineCap = "round";
    for (let i = 0; i < paths.length; i++) {
      const star = i === starBucket;
      context.strokeStyle = colors[i];
      context.globalAlpha = star ? Math.max(0, 0.9 - t * 0.9) : 1;
      context.lineWidth = star ? 1.4 : Math.max(1, step * 1.15 * Math.min(1, 0.35 + t));
      context.stroke(paths[i]);
    }
    context.globalAlpha = 1;

    // The light pours it all out: bright at first, back to a small point.
    const glow = Math.max(0, 1 - t / 0.5);
    if (glow > 0.01) {
      const size = 6 + glow * 0.22 * Math.min(width, height);
      const bloom = context.createRadialGradient(cx, cy, 0, cx, cy, size);
      bloom.addColorStop(0, `rgba(255, 255, 255, ${glow})`);
      bloom.addColorStop(0.2, `rgba(${PAPER}, ${glow * 0.6})`);
      bloom.addColorStop(1, `rgba(${PAPER}, 0)`);
      context.fillStyle = bloom;
      context.fillRect(cx - size, cy - size, size * 2, size * 2);
    }
    if (t < 1) frame = requestAnimationFrame(draw);
    else finish();
  };
  frame = requestAnimationFrame(draw);
  return () => cancelAnimationFrame(frame);
}
