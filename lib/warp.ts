// Both directions follow the same spiral. At one end the particles are
// pixels of the islands. At the other they meet in the light by Carter's name.
const PAPER = "255, 247, 234";
const COLLAPSE_DURATION = 1440;
const EXPAND_DURATION = 1900;
const FLIGHT_DURATION = 680;
// Let the light come to rest in the centre before it opens into the islands.
export const RETURN_ARRIVAL = 760;
type Point = { x: number; y: number };

const clamp = (v: number) => Math.max(0, Math.min(1, v));
function smooth(v: number) {
  const p = clamp(v);
  return p * p * (3 - 2 * p);
}

// One element outside the page survives the route change in either direction.
export function carriedLight(at: Point, scale = 1) {
  const existing = document.querySelector<HTMLElement>("[data-carried-light]");
  if (existing) return existing;
  const light = document.createElement("div");
  light.dataset.carriedLight = "";
  light.setAttribute("aria-hidden", "true");
  Object.assign(light.style, {
    position: "fixed", top: "0", left: "0", zIndex: "1001", width: "6px", height: "6px",
    margin: "-3px 0 0 -3px", borderRadius: "50%", background: "#fff", pointerEvents: "none",
    boxShadow: `0 0 7px 2px rgba(${PAPER}, 0.95), 0 0 21px 7px rgba(255, 193, 107, 0.3)`,
    transform: `translate(${at.x}px, ${at.y}px) scale(${scale})`,
  });
  document.body.append(light);
  return light;
}

// Sample a bowed path once. The tail follows its tangent and stretches with
// speed, without measuring the moving element or forcing layout every frame.
export function flyLight(light: HTMLElement, stop: Point, direction: "to-name" | "to-world") {
  const returning = direction === "to-world";
  const duration = returning ? RETURN_ARRIVAL : FLIGHT_DURATION;
  light.getAnimations().forEach((animation) => animation.cancel());
  const trail = document.createElement("div");
  Object.assign(trail.style, {
    position: "absolute", left: "50%", top: "50%", marginTop: "-1.5px",
    width: "1px", height: "3px", transformOrigin: "left center",
    background: `linear-gradient(90deg, rgba(${PAPER}, .95), #ffcd8177 38%, #a9ccff00)`,
    clipPath: "polygon(0 0, 100% 50%, 0 100%)",
  });
  light.replaceChildren(trail);
  const cx = innerWidth / 2, cy = innerHeight / 2;
  const dx = stop.x - cx, dy = stop.y - cy;
  const frames: Keyframe[] = [], tail: Keyframe[] = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const u = returning ? 1 - smooth(t) : smooth(t);
    const bend = 0.8 * u * (1 - u);
    const x = cx + dx * u - dy * bend, y = cy + dy * u + dx * bend;
    const scale = 2.2 - 1.2 * u;
    frames.push({ transform: `translate(${x}px, ${y}px) scale(${scale})` });
    const slope = 0.8 * (1 - 2 * u);
    const vx = dx - dy * slope, vy = dy + dx * slope;
    // Keep angle continuous even if the tangent crosses the negative x axis.
    const angle = Math.atan2(dy, dx) + Math.atan(slope) + (returning ? 0 : Math.PI);
    const speed = Math.hypot(vx, vy) * 6 * t * (1 - t) / duration;
    const length = (returning ? Math.min(72, speed * 80) : Math.min(104, speed * 110)) * clamp(t * 9);
    tail.push({ transform: `rotate(${angle}rad) scaleX(${length / scale})`, opacity: clamp(length / 24) });
  }
  trail.animate(tail, { duration, fill: "both" });
  return light.animate(frames, { duration, fill: "both" });
}

// On desktop WebGL can hide both stills. Its source image still gives us
// the right pixels, including daytime Taipei and rooms with the lights off.
function islandImages() {
  const scene = document.querySelector('[data-island-scene][data-active="true"]');
  if (!scene) return [];
  const root = document.documentElement;
  const images: HTMLImageElement[] = [];
  for (const visual of scene.querySelectorAll<HTMLElement>("[data-island-visual]")) {
    const stills = Array.from(visual.querySelectorAll<HTMLImageElement>(":scope > img:not([data-book-lifted])"))
      .filter((image) => image.complete && image.naturalWidth);
    const current = stills.find(({ dataset }) =>
      (dataset.cityTime === "day" && root.dataset.cityTime === "day") ||
      (dataset.lightsOff && root.getAttribute(`data-${dataset.lightsOff}-lights`) === "off"));
    const image = current ?? stills.find(({ dataset }) => !dataset.cityTime && !dataset.lightsOff);
    if (!image) continue;
    const rect = image.getBoundingClientRect();
    if (rect.width > 8 && rect.height > 8 && rect.bottom > 0 && rect.top < innerHeight && rect.right > 0 && rect.left < innerWidth) images.push(image);
  }
  return images;
}

export function islandsReady(timeout = 800) {
  return new Promise<void>((resolve) => {
    const started = performance.now();
    const check = () => {
      if (islandImages().length || performance.now() - started > timeout) resolve();
      else requestAnimationFrame(check);
    };
    check();
  });
}

function paintedRect(image: HTMLImageElement) {
  const box = image.getBoundingClientRect();
  if (getComputedStyle(image).objectFit !== "contain") return box;
  const scale = Math.min(box.width / image.naturalWidth, box.height / image.naturalHeight);
  const width = image.naturalWidth * scale, height = image.naturalHeight * scale;
  return new DOMRect(box.left + (box.width - width) / 2, box.top + (box.height - height) / 2, width, height);
}

type Mote = { radius: number; angle: number; start: number; span: number; turn: number; bucket: number };

function sampleIslands(width: number, height: number) {
  const motes: Mote[] = [];
  const colors: string[] = [];
  const images = islandImages().map((image) => ({ image, rect: paintedRect(image) }));
  const area = images.reduce((sum, { rect }) => sum + rect.width * rect.height, 0);
  const budget = width < 760 ? 3200 : 7000;
  const step = Math.max(3, Math.sqrt(area * 0.5 / budget));
  const result = { motes, colors, step };
  if (!images.length) return result;

  // A small sampling surface keeps the initial readback cheap on Retina
  // screens. Two samples per grid cell leave room to jitter the particles.
  const canvas = document.createElement("canvas");
  const unit = step / 2;
  canvas.width = Math.ceil(width / unit);
  canvas.height = Math.ceil(height / unit);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return result;
  for (const { image, rect } of images) {
    context.filter = getComputedStyle(image).filter;
    context.drawImage(image, rect.left / unit, rect.top / unit, rect.width / unit, rect.height / unit);
  }
  let pixels: Uint8ClampedArray;
  try { pixels = context.getImageData(0, 0, canvas.width, canvas.height).data; } catch { return result; }
  const buckets = new Map<number, number>();
  const reach = Math.hypot(width, height) / 2;
  for (let y = 0; y < canvas.height - 1; y += 2) {
    for (let x = 0; x < canvas.width - 1; x += 2) {
      const sx = x + Math.floor(Math.random() * 2), sy = y + Math.floor(Math.random() * 2);
      const i = (sy * canvas.width + sx) * 4;
      if (pixels[i + 3] < 125) continue;
      const key = (pixels[i] >> 4) << 8 | (pixels[i + 1] >> 4) << 4 | pixels[i + 2] >> 4;
      let bucket = buckets.get(key);
      if (bucket === undefined) {
        bucket = colors.length;
        buckets.set(key, bucket);
        colors.push(`rgb(${pixels[i]}, ${pixels[i + 1]}, ${pixels[i + 2]})`);
      }
      const dx = (sx + 0.5) * unit - width / 2, dy = (sy + 0.5) * unit - height / 2;
      const radius = Math.hypot(dx, dy);
      // The outer edges peel away first and settle last on the return.
      const start = 0.04 + 0.17 * (1 - radius / reach) + Math.random() * 0.16;
      const end = 0.68 + 0.18 * Math.random() + radius / reach * 0.1;
      motes.push({ radius, angle: Math.atan2(dy, dx), start, span: end - start, turn: 2.4 + Math.random() * 0.65, bucket });
    }
  }
  return result;
}

// t always runs from intact islands (0) to the single point (1). Using
// elapsed time for both ends of a streak keeps the spiral identical at
// 30, 60 and 120Hz, even across a dropped frame.
function drawDust(
  context: CanvasRenderingContext2D, motes: Mote[], colors: string[], stars: number,
  step: number, t: number, expanding: boolean,
) {
  const fade = expanding ? smooth((t - 0.12) / 0.22) : smooth(t / 0.23);
  const opacity = fade * (1 - smooth((t - 0.78) / 0.18));
  if (!opacity) return;
  const paths = colors.map(() => new Path2D());
  // Shorter arcs and tails keep the returning islands distinct as they form.
  const turnScale = expanding ? 0.7 : 1;
  const trailScale = expanding ? 0.55 : 1;
  for (const mote of motes) {
    const star = mote.bucket >= stars;
    const p = (t - mote.start) / mote.span;
    if (p >= 1) continue;
    const path = paths[mote.bucket];
    // The orbit tightens and speeds up near the centre.
    const progress = Math.max(0, p) ** 2;
    const r = mote.radius * (1 - progress);
    const turn = mote.turn * turnScale;
    const angle = mote.angle + turn * progress * (0.55 + 0.45 * progress);
    const x = Math.cos(angle) * r, y = Math.sin(angle) * r;
    const trail = Math.max(0, p - (star ? 0.045 : 0.015) * trailScale) ** 2;
    const radius = mote.radius * (1 - trail);
    const theta = mote.angle + turn * trail * (0.55 + 0.45 * trail);
    path.moveTo(Math.cos(theta) * radius, Math.sin(theta) * radius);
    path.lineTo(x + 0.01, y);
  }
  context.lineCap = "round";
  for (let i = 0; i < paths.length; i++) {
    const star = i >= stars;
    context.strokeStyle = colors[i];
    context.globalAlpha = opacity * (star ? i === stars ? 0.78 : 0.42 : 1);
    context.lineWidth = star ? (i === stars ? 1.25 : 0.8) : Math.max(1, step * (1.2 - t * 1.45));
    context.stroke(paths[i]);
  }
  context.globalAlpha = 1;
}

// Warm starlight inside a cooler, much wider halo. Peak while the final
// streams are arriving, then contract to the radius of the travelling light.
function drawCore(context: CanvasRenderingContext2D, t: number, size: number) {
  const energy = smooth((t - 0.35) / 0.52) * (1 - smooth((t - 0.86) / 0.14));
  if (!energy) return;
  const radius = size * (0.08 + 0.22 * energy);
  const glow = context.createRadialGradient(0, 0, 0, 0, 0, radius);
  glow.addColorStop(0, "#fffef9");
  glow.addColorStop(0.05, "#ffefcdce");
  glow.addColorStop(0.18, "#ffc27c55");
  glow.addColorStop(0.54, "#917fff23");
  glow.addColorStop(1, "#528bff00");
  context.save();
  context.globalCompositeOperation = "lighter";
  context.globalAlpha = energy;
  context.fillStyle = glow;
  context.fillRect(-radius, -radius, radius * 2, radius * 2);
  context.scale(1.45, 0.065);
  context.globalAlpha = energy ** 3 * 0.8;
  context.fillRect(-radius, -radius, radius * 2, radius * 2);
  context.restore();
}

export function runWarp(canvas: HTMLCanvasElement, direction: "collapse" | "expand", onDone: () => void) {
  const expanding = direction === "expand";
  const duration = expanding ? EXPAND_DURATION : COLLAPSE_DURATION;
  const width = innerWidth, height = innerHeight;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = width * dpr; canvas.height = height * dpr;
  const context = canvas.getContext("2d");
  if (!context || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    onDone();
    return () => {};
  }
  const cx = width / 2, cy = height / 2;
  context.scale(dpr, dpr);
  context.translate(cx, cy);
  const { motes, colors, step } = sampleIslands(width, height);
  const stars = colors.length;
  colors.push(`rgb(${PAPER})`, "#b5d5ff");
  const count = Math.min(600, Math.round(width * height / 2000));
  const reach = Math.hypot(cx, cy);
  for (let i = 0; i < count; i++) {
    const start = -Math.random() * 0.12;
    motes.push({
      radius: reach * (0.25 + Math.random()), angle: Math.random() * Math.PI * 2,
      start, span: 0.64 + Math.random() * 0.35 - start, turn: 0.7 + Math.random() * 1.4,
      bucket: stars + (i % 3 ? 1 : 0),
    });
  }

  const animations: Animation[] = [];
  // On the return, resolve the artwork first, then bring in the title and navigation.
  const animate = (
    selector: string, collapseEnd: number, reveal: [number, number],
    frames: Keyframe[] = [{ opacity: 1 }, { opacity: 0 }],
  ) => {
    const [start, end] = expanding ? reveal : [0, collapseEnd];
    document.querySelectorAll(selector).forEach((element) => {
      animations.push(element.animate(frames, {
        duration: (end - start) * duration, delay: start * duration,
        direction: expanding ? "reverse" : "normal", fill: "both", easing: "ease-in-out",
      }));
    });
  };
  const active = '[data-island-scene][data-active="true"]';
  animate(".site-nav, [data-scene-nav], [data-next-scene]", 0.21, [0.83, 1]);
  animate(`${active} [data-scene-art]`, 0.32, [0.62, 0.86]);
  animate(`${active} [data-scene-copy]`, 0.47, [0.73, 0.96], [
    { opacity: 1, transform: "none" },
    expanding
      ? { opacity: 0, transform: "translateY(8px)" }
      : { opacity: 0, transform: "translateY(8px) scale(0.94)", filter: "blur(5px)" },
  ]);
  // Keep the sky edge to edge while it recedes. Scaling down the entire
  // stage exposed a rotating rectangle behind the particles.
  animate("[data-island-stage]", 0.74, [0.18, 0.75]);

  const light = carriedLight({ x: cx, y: cy }, 2.2);
  const start = performance.now();
  let frame = 0, finished = false;
  const draw = (now: number) => {
    const elapsed = clamp((now - start) / duration);
    const t = expanding ? 1 - elapsed : elapsed;
    context.clearRect(-cx, -cy, width, height);
    drawDust(context, motes, colors, stars, step, t, expanding);
    drawCore(context, t, Math.min(width, height));
    light.style.opacity = String(smooth((t - 0.38) / 0.34));
    if (elapsed < 1) frame = requestAnimationFrame(draw);
    else {
      finished = true;
      if (!expanding) {
        window.setTimeout(() => { if (!light.hasAttribute("data-flying")) light.remove(); }, 3000);
      }
      onDone();
    }
  };
  draw(start);
  return () => {
    cancelAnimationFrame(frame);
    animations.forEach((animation) => animation.cancel());
    if (!finished || expanding) light.remove();
  };
}
