"use client";

import { useEffect, useRef } from "react";
import { ISLAND_DIALOG_CHANGE } from "@/lib/use-island-dialog";
import { usePathname, useRouter } from "next/navigation";

// ─── Types ────────────────────────────────────────────────────────────────────

interface Particle {
  x: number; y: number;
  vx: number; vy: number;
  size: number;
  life: number; maxLife: number;
  r: number; g: number; b: number;
  sprite?: HTMLCanvasElement;
}
interface Streak {
  x: number; y: number;
  dx: number; dy: number;
  len: number;
  life: number; maxLife: number;
}
interface Shockwave {
  x: number; y: number;
  radius: number; maxRadius: number;
  life: number; maxLife: number;
  r: number; g: number; b: number;
  smooth?: boolean;
  intensity?: number;
}

type RocketTransitionPhase = "idle" | "launching" | "awaiting-route" | "arriving";

// ─── Constants ────────────────────────────────────────────────────────────────

const LERP_ANGLE       = 0.78;  // fast tilt response
const LERP_SCALE       = 0.68;  // fast hover scale
const VEL_SMOOTH       = 0.52;  // velocity smoothing (for tilt only, not position)
const MAX_TILT_DEG     = 10;
const PARTICLE_CAP     = 250;
const STREAK_SPEED     = 18;  // only at very fast flicks, not normal scrolling
const FRAME_MS         = 1000 / 60;
const MAX_FRAME_STEP   = 2.5;
const STREAK_INTERVAL_MS = 1000 / 30;
const MAX_STREAK_LENGTH = 180;
const ROCKET_PIVOT_X   = 9;
const ROCKET_PIVOT_Y   = 4;
const ROCKET_EXHAUST_Y = 29.5;
const ROCKET_ENGINE_HALF_WIDTH = 3.8;
const LAUNCH_DURATION  = 240;
const TOUCH_LAUNCH_DURATION = 220;
const LAUNCH_IGNITION_FRACTION = 0.30;
const WARP_IN_DURATION = 140;   // ms
const WARP_IN_SCALE_START = 0.84;
const LAUNCH_TRAVEL_EXTRA = 180;
// The rocket grows less on takeoff; the plume's width follows its scale.
const LAUNCH_SCALE_BOOST = 1.2;
const LAUNCH_BOOST_LENGTH = 320;
const LAUNCH_SHOCKWAVE_DELAY = 72;
const LAUNCH_SHOCKWAVE_LIFE = 30;
const LAUNCH_SHOCKWAVE_LIFE_LARGE = 40;
const LAUNCH_IGNITION_PARTICLES = 12;
// Long enough that the rocket fades back in at the cursor rather than popping.
const ROCKET_OPACITY_TRANSITION = "opacity 0.24s ease-out";
const ROUTE_COMMIT_TIMEOUT = 8_000;

type WorldAsset = {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  height: number;
  width: number;
};

const worldAssetCache = new Map<string, WorldAsset>();
const worldAssetLoads = new Map<string, Promise<void>>();

function absoluteAssetUrl(url: string) {
  return new URL(url, window.location.href).href;
}

function backgroundImageUrl(value: string) {
  const match = value.match(/url\((['"]?)(.*?)\1\)/);
  return match?.[2] ? absoluteAssetUrl(match[2]) : null;
}

function loadWorldAsset(url: string) {
  const absoluteUrl = absoluteAssetUrl(url);
  if (worldAssetCache.has(absoluteUrl)) return;
  if (worldAssetLoads.has(absoluteUrl)) return;

  const load = new Promise<void>((resolve) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(img, 0, 0);
        worldAssetCache.set(absoluteUrl, {
          canvas,
          ctx,
          height: img.naturalHeight,
          width: img.naturalWidth,
        });
      }
      resolve();
    };
    img.onerror = () => resolve();
    img.src = absoluteUrl;
  });

  worldAssetLoads.set(absoluteUrl, load);
}

function cssLength(value: string, basis: number, natural: number) {
  const trimmed = value.trim();
  if (!trimmed || trimmed === "auto") return natural;
  if (trimmed.endsWith("%")) return basis * (Number.parseFloat(trimmed) / 100);
  if (trimmed.endsWith("px")) return Number.parseFloat(trimmed);
  const numeric = Number.parseFloat(trimmed);
  return Number.isFinite(numeric) ? numeric : natural;
}

function isModifiedNavigationClick(e: MouseEvent) {
  return e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0;
}

function easeOutCubic(t: number) {
  return 1 - Math.pow(1 - t, 3);
}

function smootherStep(t: number) {
  const x = Math.max(0, Math.min(t, 1));
  return x * x * x * (x * (x * 6 - 15) + 10);
}

function launchEase(t: number) {
  return easeOutCubic(smootherStep(t));
}

function clamp01(t: number) {
  return Math.max(0, Math.min(t, 1));
}

function launchTakeoffProgress(t: number) {
  const takeoffT = clamp01((t - LAUNCH_IGNITION_FRACTION) / (1 - LAUNCH_IGNITION_FRACTION));
  // A real launch gathers thrust, then accelerates. The previous stacked
  // ease-outs covered almost the whole screen in the first half of the
  // animation, which made a nominally 290 ms transition read as ~145 ms.
  return Math.pow(takeoffT, 1.8);
}

function rocketExhaustPoint(
  originX: number,
  originY: number,
  angleDeg: number,
  scale: number,
  verticalOffset = 0,
) {
  const angleRad = angleDeg * (Math.PI / 180);
  const distance = (ROCKET_EXHAUST_Y - ROCKET_PIVOT_Y) * scale;
  return {
    x: originX - Math.sin(angleRad) * distance,
    y: originY + verticalOffset + Math.cos(angleRad) * distance,
  };
}

function frameLerpFactor(baseFactor: number, frameStep: number) {
  return 1 - Math.pow(1 - baseFactor, frameStep);
}

function internalRouteHref(link: HTMLAnchorElement) {
  const href = link.getAttribute("href") ?? "";
  if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) return null;
  if (link.hasAttribute("download")) return null;
  if (link.target && link.target !== "_self") return null;

  const url = new URL(href, window.location.href);
  if (url.origin !== window.location.origin) return null;

  const samePath = url.pathname === window.location.pathname;
  const sameSearch = url.search === window.location.search;
  if (samePath && sameSearch) return null;

  return `${url.pathname}${url.search}${url.hash}`;
}

function externalNavigationHref(link: HTMLAnchorElement) {
  const href = link.getAttribute("href") ?? "";
  if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) return null;
  if (link.hasAttribute("download")) return null;

  const url = new URL(href, window.location.href);
  return url.origin === window.location.origin ? null : url.href;
}

function newTabNavigationHref(link: HTMLAnchorElement) {
  const href = link.getAttribute("href") ?? "";
  if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) return null;
  if (link.hasAttribute("download")) return null;
  if (!link.target || link.target === "_self") return null;

  const url = new URL(href, window.location.href);
  const samePath = url.pathname === window.location.pathname;
  const sameSearch = url.search === window.location.search;
  if (url.origin === window.location.origin && samePath && sameSearch) return null;

  return url.href;
}

function anchorFromEventTarget(e: MouseEvent) {
  for (const target of e.composedPath()) {
    if (target instanceof HTMLAnchorElement && target.matches("a[href]")) return target;
    if (target instanceof Element) {
      const link = target.closest("a[href]");
      if (link instanceof HTMLAnchorElement) return link;
    }
  }

  return null;
}

function isOpaqueWorldOrbClick(link: HTMLAnchorElement, clientX: number, clientY: number) {
  const visual = link.parentElement?.querySelector<HTMLElement>(".world-visual");
  if (!visual) return false;

  const style = window.getComputedStyle(visual);
  const assetUrl = backgroundImageUrl(style.backgroundImage);
  if (!assetUrl) return false;

  const asset = worldAssetCache.get(assetUrl);
  if (!asset) {
    loadWorldAsset(assetUrl);
    // If the alpha mask is still loading, prefer a reliable first tap over a
    // dead-feeling mobile hit target. Later taps use the precise pixel check.
    return true;
  }

  const visualRect = visual.getBoundingClientRect();
  const [rawSizeX = "auto", rawSizeY = "auto"] = style.backgroundSize.split(/\s+/);
  let renderedWidth = cssLength(rawSizeX, visualRect.width, asset.width);
  const renderedHeight = rawSizeY === "auto"
    ? renderedWidth * (asset.height / asset.width)
    : cssLength(rawSizeY, visualRect.height, asset.height);

  if (rawSizeX === "auto" && rawSizeY !== "auto") {
    renderedWidth = renderedHeight * (asset.width / asset.height);
  }

  const baselineShift = Number.parseFloat(style.getPropertyValue("--world-baseline-shift")) || 0;
  const renderedLeft = visualRect.left + (visualRect.width - renderedWidth) / 2;
  const renderedTop = visualRect.top + visualRect.height - renderedHeight + baselineShift;
  const imageX = ((clientX - renderedLeft) / renderedWidth) * asset.width;
  const imageY = ((clientY - renderedTop) / renderedHeight) * asset.height;

  if (imageX < 0 || imageY < 0 || imageX >= asset.width || imageY >= asset.height) {
    return false;
  }

  const alpha = asset.ctx.getImageData(Math.floor(imageX), Math.floor(imageY), 1, 1).data[3];
  return alpha > 24;
}

// Undoes the browser's popover box (see syncTopLayer); no effect otherwise.
const POPOVER_RESET = { margin: 0, padding: 0, border: 0, background: "none", overflow: "visible" } as const;

// Pages read with the ordinary pointer and ordinary links: no rocket follows
// the pointer, and clicking a link there doesn't launch one.
const plainCursorPage = (pathname: string) => pathname === "/writing" || pathname.startsWith("/writing/") || pathname === "/simple";

export function RocketCursor() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const posRef    = useRef<HTMLDivElement>(null);   // position — updated in pointer events (zero lag)
  const rocketRef = useRef<HTMLDivElement>(null);   // tilt / scale / effects — updated in rAF
  const router = useRouter();
  const pathname = usePathname();
  const committedPathRef = useRef(pathname);
  const routerRef = useRef(router);
  const routeCommitHandlerRef = useRef<((pathname: string) => void) | null>(null);
  const syncCursorRef = useRef<(() => void) | null>(null);
  routerRef.current = router;

  // `usePathname` updates only after Next has committed the destination route.
  // Keeping this signal separate from the long-lived animation effect lets the
  // arrival begin on the destination rather than racing `router.push`.
  useEffect(() => {
    committedPathRef.current = pathname;
    // Settle the cursor for the new page first, so an arrival onto a page
    // without the rocket doesn't warp one in.
    syncCursorRef.current?.();
    routeCommitHandlerRef.current?.(pathname);
  }, [pathname]);

  useEffect(() => {
    // Two modes share all the launch/warp/canvas machinery below:
    //   • cursor mode (desktop, laptop, trackpad iPad): a rocket follows the
    //     pointer and launches on nav click.
    //   • tap mode (phones, pure-touch tablets, narrow windows): no persistent
    //     rocket — a one-shot rocket launches from the tapped point on nav, so
    //     touch users get the same "shoot off into the next page" moment.
    const cursorQuery = window.matchMedia("(any-hover: hover) and (any-pointer: fine) and (min-width: 761px)");
    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let prefersReduced = reducedMotionQuery.matches;

    const canvas = canvasRef.current;
    const pos    = posRef.current;
    const rocket = rocketRef.current;
    if (!canvas || !pos || !rocket) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let transitionPhase: RocketTransitionPhase = "idle";
    let wakeAnimationLoop = () => {};
    let finishActiveLaunch = () => {};

    const setTransitionPhase = (phase: RocketTransitionPhase) => {
      transitionPhase = phase;
      pos.dataset.transitionPhase = phase;
      canvas.dataset.transitionPhase = phase;
      document.documentElement.dataset.rocketTransition = phase;
      document.dispatchEvent(new CustomEvent("rocket-transition-change", {
        detail: { phase, at: performance.now() },
      }));
    };
    setTransitionPhase("idle");

    // cursorEnabled drives the pointer-following rocket. In tap mode it stays
    // false (no persistent rocket); the one-shot launch still works via clicks.
    let activePointerType = "mouse";
    let cursorEnabled: boolean = !prefersReduced && cursorQuery.matches;

    // Join the top layer after the fullscreen element or modal, above every
    // z-index. Keep the native pointer if the browser can't lift the rocket.
    const syncTopLayer = () => {
      const covered = Boolean(document.fullscreenElement || document.querySelector("dialog:modal"));
      const lift = cursorEnabled && covered
        && typeof pos.showPopover === "function" && typeof canvas.showPopover === "function";
      document.body.classList.toggle("rocket-cursor-active", cursorEnabled && (!covered || lift));
      for (const layer of [canvas, pos]) {
        // A closed popover is display: none.
        layer.removeAttribute("popover");
        if (!lift) continue;
        layer.setAttribute("popover", "manual");
        layer.showPopover();
      }
    };

    const syncCursorCapability = () => {
      const wasCursorEnabled = cursorEnabled;
      cursorEnabled = !prefersReduced && cursorQuery.matches && activePointerType !== "touch"
        && !plainCursorPage(committedPathRef.current);
      if (!cursorEnabled && wasCursorEnabled) {
        // Disabled frames no longer decay motion. Don't freeze a flick at full speed.
        prevMouseX = mouseX;
        prevMouseY = mouseY;
        smoothVelX = 0;
        smoothVelY = 0;
        speed = 0;
      }
      if (!cursorEnabled && transitionPhase !== "launching") {
        rocket.style.opacity = "0";
        pos.style.transform = "translate3d(-200px,-200px,0)";
      }
      if (cursorEnabled && !wasCursorEnabled) wakeAnimationLoop();
      if (cursorEnabled !== wasCursorEnabled) syncTopLayer();
    };

    // Size the canvas backing store to its actual *rendered* CSS box times
    // devicePixelRatio, then scale the context so all drawing happens in CSS
    // pixels. Using window.innerWidth would include the scrollbar — but the
    // fixed canvas renders at the scrollbar-excluded width, so the backing
    // store would be squished horizontally and the flame would drift left of
    // the rocket (a DOM element positioned in CSS px). The drift grows toward
    // the right edge, which is exactly the reported "flame off to the left on
    // nav click" bug. A ResizeObserver (not just window 'resize') is required
    // because a scrollbar appearing after content loads shrinks the canvas
    // without firing a resize event. DPR scaling also keeps the flame sharp.
    let W = 0, H = 0;
    let canvasPixelWidth = 0;
    let canvasPixelHeight = 0;
    let effectsBounds: { left: number; top: number; right: number; bottom: number } | null = null;
    const sizeCanvas = () => {
      // Cap at 2× on pointer devices and 1.5× on touch devices. The SVG rocket
      // stays resolution-independent; the soft, full-screen canvas effects do
      // not benefit enough from 3× mobile fill-rate to justify the extra work.
      const dprCap = cursorQuery.matches ? 2 : 1.5;
      const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      const rect = canvas.getBoundingClientRect();
      W = rect.width || document.documentElement.clientWidth;
      H = rect.height || document.documentElement.clientHeight;
      const nextWidth = Math.round(W * dpr);
      const nextHeight = Math.round(H * dpr);
      if (canvasPixelWidth === nextWidth && canvasPixelHeight === nextHeight) return;

      canvasPixelWidth = nextWidth;
      canvasPixelHeight = nextHeight;
      canvas.width = nextWidth;
      canvas.height = nextHeight;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      effectsBounds = null;
    };
    sizeCanvas();

    const canvasResizeObserver = new ResizeObserver(() => sizeCanvas());
    canvasResizeObserver.observe(canvas);

    const onResize = () => {
      sizeCanvas();
      syncCursorCapability();
    };
    const onCursorCapabilityChange = () => {
      syncCursorCapability();
      sizeCanvas();
    };
    window.addEventListener("resize", onResize);
    cursorQuery.addEventListener("change", onCursorCapabilityChange);

    // ── State ─────────────────────────────────────────────────────────────────
    let mouseX = -200, mouseY = -200;
    let prevMouseX = -200, prevMouseY = -200;  // for frame-to-frame delta
    let cursorX = -200, cursorY = -200;
    let smoothVelX = 0, smoothVelY = 0;        // smoothed velocity (tilt only)
    let speed = 0;
    let angle = 0;
    let targetAngle = 0;
    let isHovering = false;
    let pointerInside = false;
    let hoverScale = 1;
    let lastHoverTarget: EventTarget | null = null;
    let animId: number;
    let lastFrameMs = 0;
    let lastStreakAt = 0;
    let launchParticleBudget = 0;

    syncCursorCapability();
    syncCursorRef.current = syncCursorCapability;

    // Exhaust position — updated every frame, read by click handler
    let exhaustX = -200, exhaustY = -200;
    let lastPointerPoint: { x: number; y: number; time: number } | null = null;

    // ── Launch state ──────────────────────────────────────────────────────────
    let launchStartMs = 0;
    let launchFromX = 0, launchFromY = 0;
    let launchAngleStart = 0;
    let launchScaleStart = 1;
    let launchDuration = LAUNCH_DURATION;  // per-launch: shorter on touch
    let launchCompletionFrameId = 0;
    let pendingArrivalPath: string | null = null;

    // Both modes wake the rAF loop only while motion or effects are active. A
    // settled desktop cursor can remain painted without clearing the full-screen
    // canvas 60 times per second.
    let running = false;
    let restoreOpacityTransitionId = 0;

    // ── Warp-in state ─────────────────────────────────────────────────────────
    let warpStartMs = 0;
    let warpBurstDone = false;

    // ── Jetpack state ─────────────────────────────────────────────────────────
    let jetpackOffsetY = 0;
    let jetpackVelY = 0;
    let jetpackFiringUntil = 0;

    const particles: Particle[]  = [];
    const streaks:   Streak[]    = [];
    const shockwaves: Shockwave[] = [];
    const timeoutIds = new Set<number>();
    const particleSprites = new Map<string, HTMLCanvasElement>();

    // Reuse a small palette of soft sprites instead of constructing a gradient
    // for every particle on every frame. Each particle resolves its sprite once.
    const particleSprite = (p: Particle) => {
      if (p.sprite) return p.sprite;
      const r = Math.min(255, Math.round(p.r / 16) * 16);
      const g = Math.min(255, Math.round(p.g / 16) * 16);
      const b = Math.min(255, Math.round(p.b / 16) * 16);
      const key = `${r}:${g}:${b}`;
      let sprite = particleSprites.get(key);
      if (!sprite) {
        sprite = document.createElement("canvas");
        sprite.width = sprite.height = 64;
        const spriteCtx = sprite.getContext("2d");
        if (!spriteCtx) return null;
        const glow = spriteCtx.createRadialGradient(32, 32, 0, 32, 32, 32);
        glow.addColorStop(0, `rgba(${Math.min(r + 10, 255)},${Math.min(g + 60, 255)},${Math.min(b + 20, 255)},1)`);
        glow.addColorStop(0.14, `rgba(${r},${g},${b},0.78)`);
        glow.addColorStop(0.38, `rgba(${r},${g},${b},0.20)`);
        glow.addColorStop(1, `rgba(${r},${g},${b},0)`);
        spriteCtx.fillStyle = glow;
        spriteCtx.fillRect(0, 0, 64, 64);
        particleSprites.set(key, sprite);
      }
      p.sprite = sprite;
      return sprite;
    };

    const schedule = (callback: () => void, delay: number) => {
      const timeoutId = window.setTimeout(() => {
        timeoutIds.delete(timeoutId);
        callback();
      }, delay);
      timeoutIds.add(timeoutId);
    };

    // Clear only the area painted last frame. Small cursor effects should not
    // invalidate a full Retina viewport. Pad for antialiased stroke edges.
    const markEffectsBounds = (left: number, top: number, right: number, bottom: number) => {
      left = Math.max(0, Math.floor(left - 2));
      top = Math.max(0, Math.floor(top - 2));
      right = Math.min(W, Math.ceil(right + 2));
      bottom = Math.min(H, Math.ceil(bottom + 2));
      if (right <= left || bottom <= top) return;
      effectsBounds = {
        left: Math.min(effectsBounds?.left ?? left, left),
        top: Math.min(effectsBounds?.top ?? top, top),
        right: Math.max(effectsBounds?.right ?? right, right),
        bottom: Math.max(effectsBounds?.bottom ?? bottom, bottom),
      };
    };

    const clearEffectsCanvas = () => {
      if (!effectsBounds) return;
      const { left, top, right, bottom } = effectsBounds;
      ctx.clearRect(left, top, right - left, bottom - top);
      effectsBounds = null;
    };

    const revealRocketNow = () => {
      cancelAnimationFrame(restoreOpacityTransitionId);
      rocket.style.transition = "none";
      rocket.style.opacity = "1";
      restoreOpacityTransitionId = requestAnimationFrame(() => {
        rocket.style.transition = ROCKET_OPACITY_TRANSITION;
      });
    };

    const startLaunch = ({
      href,
      isExternal = false,
      openInNewTab = false,
      originX,
      originY,
      showArrival = false,
    }: {
      href?: string;
      isExternal?: boolean;
      openInNewTab?: boolean;
      originX: number;
      originY: number;
      showArrival?: boolean;
    }) => {
      if (transitionPhase !== "idle" || prefersReduced) return false;

      // A new activation owns the transition layer. External links can leave
      // the current page in place, so discard any fading residue from the prior
      // launch before starting another instead of compounding draw work.
      warpBurstDone = false;
      pendingArrivalPath = null;
      particles.length = 0;
      shockwaves.length = 0;
      streaks.length = 0;
      clearEffectsCanvas();

      launchDuration = cursorEnabled ? LAUNCH_DURATION : TOUCH_LAUNCH_DURATION;
      const showArrivalEffect = showArrival && cursorEnabled;

      setTransitionPhase("launching");
      isHovering  = false;
      pos.dataset.hovering = "false";
      lastHoverTarget = null;
      launchStartMs    = performance.now();
      cursorX      = originX;
      cursorY      = originY;
      launchFromX  = originX;
      launchFromY  = originY;
      launchAngleStart = cursorEnabled ? angle : 0;
      launchScaleStart = cursorEnabled ? Math.max(1, Math.min(hoverScale, 1.28)) : 1;
      launchParticleBudget = 0;
      cancelAnimationFrame(launchCompletionFrameId);
      launchCompletionFrameId = 0;
      angle            = launchAngleStart;
      hoverScale       = launchScaleStart;

      // Place + reveal the rocket at the origin before rAF takes over. Snapping
      // here (not next frame) keeps the SVG rocket, canvas flame, and shockwave
      // aligned from frame zero.
      pos.style.transform = `translate3d(${originX}px,${originY}px,0)`;
      rocket.style.transform = `translate3d(${-ROCKET_PIVOT_X}px,${-ROCKET_PIVOT_Y}px,0) rotate(${launchAngleStart}deg) scale(${launchScaleStart})`;
      revealRocketNow();

      // The pointer loop may be asleep after settling; always wake it before a
      // launch so the first ignition frame is never missed.
      ensureRunning();

      // Derive every ignition effect from the transformed engine nozzle. This
      // keeps the flame and rings attached when a hovered rocket launches at
      // 1.28× scale or while it is still tilted from a pointer flick.
      const ignitionPoint = rocketExhaustPoint(
        launchFromX,
        launchFromY,
        launchAngleStart,
        launchScaleStart,
      );
      const sx = ignitionPoint.x;
      const sy = ignitionPoint.y;

      const ignitionParticleLimit = cursorEnabled ? LAUNCH_IGNITION_PARTICLES : 14;
      const ignitionCount = Math.min(ignitionParticleLimit, PARTICLE_CAP - particles.length);
      for (let i = 0; i < ignitionCount; i++) {
        const spread = (Math.random() - 0.5) * 1.5;
        const ignitionSpeed = 2.2 + Math.random() * 3.4;
        particles.push({
          x: sx + (Math.random() - 0.5) * 7,
          y: sy + (Math.random() - 0.5) * 4,
          vx: Math.sin(spread) * ignitionSpeed,
          vy: Math.cos(spread) * ignitionSpeed + 0.6,
          size: 0.6 + Math.random() * 1.6,
          life: 0,
          maxLife: 22 + Math.random() * 16,
          r: 255,
          g: 100 + Math.floor(Math.random() * 95),
          b: 5 + Math.floor(Math.random() * 28),
        });
      }

      // Phones get one compact ignition pulse. The desktop echoes look rich
      // behind a persistent cursor, but on a short tap transition they overlap
      // the destination and read as duplicate rings.
      shockwaves.push({
        x: sx,
        y: sy,
        radius: 0,
        maxRadius: cursorEnabled ? 86 : 72,
        life: 0,
        maxLife: cursorEnabled ? LAUNCH_SHOCKWAVE_LIFE : 24,
        r: 255,
        g: 175,
        b: 65,
        smooth: true,
        intensity: cursorEnabled ? 1.22 : 1.05,
      });
      if (cursorEnabled) {
        schedule(() => {
          shockwaves.push({ x: sx, y: sy, radius: 0, maxRadius: 150, life: 0, maxLife: LAUNCH_SHOCKWAVE_LIFE_LARGE, r: 255, g: 110, b: 22, smooth: true, intensity: 0.8 });
        }, LAUNCH_SHOCKWAVE_DELAY);
      }

      const finishLaunch = () => {
        if (transitionPhase !== "launching") return;
        cancelAnimationFrame(launchCompletionFrameId);
        launchCompletionFrameId = 0;
        finishActiveLaunch = () => {};
        const shouldAwaitArrival = showArrivalEffect && cursorEnabled && !prefersReduced;

        if (cursorEnabled) {
          // Clear launch-only motion before returning to the pointer. Keeping the
          // launch scale here causes a one-frame oversized flash at the page swap.
          cursorX    = mouseX;
          cursorY    = mouseY;
          prevMouseX = mouseX;
          prevMouseY = mouseY;
          smoothVelX = 0;
          smoothVelY = 0;
          angle = 0;
          targetAngle = 0;
          hoverScale = 1;
          jetpackOffsetY = 0;
          jetpackVelY = 0;
          pos.style.transform = `translate3d(${mouseX}px,${mouseY}px,0)`;
          rocket.style.transform = `translate3d(${-ROCKET_PIVOT_X}px,${-ROCKET_PIVOT_Y}px,0) rotate(0deg) scale(1)`;
          rocket.style.transition = shouldAwaitArrival ? "none" : ROCKET_OPACITY_TRANSITION;
          rocket.style.opacity = shouldAwaitArrival ? "0" : "1";
        } else {
          // Tap mode: no cursor to return to after the one-shot launch.
          rocket.style.opacity = "0";
          pos.style.transform = "translate3d(-200px,-200px,0)";
          cursorX = W / 2;
          cursorY = H * 0.32;

          // Route changes should land on a clean frame. Remove launch residue
          // immediately instead of letting it overlap the destination page.
          particles.length = 0;
          shockwaves.length = 0;
          streaks.length = 0;
          clearEffectsCanvas();
        }

        if (href) {
          if (isExternal) {
            setTransitionPhase("idle");
            if (openInNewTab) {
              // Passing `noopener` as a window feature makes standards-compliant
              // browsers return null even when they successfully opened a tab,
              // which triggered the fallback and navigated this page too. Open
              // the requested URL, then sever `opener` synchronously before the
              // new document can execute.
              const opened = window.open(href, "_blank");
              if (opened) opened.opener = null;
              if (!opened) window.location.assign(href);
            } else {
              window.location.assign(href);
            }
          } else {
            if (shouldAwaitArrival) {
              const targetPath = new URL(href, window.location.href).pathname;
              pendingArrivalPath = targetPath;
              setTransitionPhase("awaiting-route");
              schedule(() => {
                if (
                  transitionPhase !== "awaiting-route" ||
                  pendingArrivalPath !== targetPath
                ) return;

                // A failed/superseded route must never leave the cursor hidden
                // forever. Do not fake an arrival on the source page; restore
                // the idle cursor and let the next activation retry cleanly.
                pendingArrivalPath = null;
                setTransitionPhase("idle");
                if (cursorEnabled && pointerInside) revealRocketNow();
              }, ROUTE_COMMIT_TIMEOUT);
            } else {
              setTransitionPhase("idle");
            }

            // The route starts with the click, alongside the launch. If it
            // already committed, finish the rocket's arrival now; otherwise
            // the route effect will pick it up when the destination is ready.
            routeCommitHandlerRef.current?.(committedPathRef.current);
          }
        } else {
          setTransitionPhase("idle");
        }

        // Tap mode leaves no persistent cursor once the short launch finishes.
        // Internal navigation has already begun alongside the effect.
      };
      finishActiveLaunch = finishLaunch;

      if (href && !isExternal) {
        routerRef.current.push(href, { scroll: !new URL(href, window.location.href).hash });
      }

      return true;
    };

    // ── Pointer tracking ──────────────────────────────────────────────────────
    // Position is compositor-only and written inside the input event. Browsers
    // that expose `pointerrawupdate` get the newest hardware sample without
    // waiting for the coalesced pointermove cadence; pointermove remains the
    // universal fallback and owns the cheaper hover-state lookup.
    const onPointerPosition = (e: PointerEvent) => {
      if (e.isPrimary === false) return;
      if (e.pointerType === "touch") return;
      // A trackpad-equipped iPad can alternate between a finger and a mouse.
      // Capability alone must not leave a pointer behind after a touch gesture.
      if (activePointerType !== e.pointerType) {
        activePointerType = e.pointerType;
        syncCursorCapability();
      }
      if (!cursorEnabled) return;
      const coalesced = e.getCoalescedEvents?.() ?? [];
      const latest = coalesced.at(-1) ?? e;
      const wasOutside = !pointerInside || (transitionPhase === "idle" && rocket.style.opacity === "0");
      // pointerrawupdate and pointermove commonly carry the same hardware
      // sample. Keep the immediate position update, but do not write it twice.
      if (!wasOutside && mouseX === latest.clientX && mouseY === latest.clientY) return;
      pointerInside = true;
      mouseX = latest.clientX;
      mouseY = latest.clientY;
      if (wasOutside) {
        // Re-entering the viewport should not derive tilt from the old offscreen
        // sentinel. Start from the actual point for a snappy, stable first frame.
        cursorX = mouseX;
        cursorY = mouseY;
        prevMouseX = mouseX;
        prevMouseY = mouseY;
        smoothVelX = 0;
        smoothVelY = 0;
      }
      if (transitionPhase !== "launching") {
        pos.style.transform = `translate3d(${mouseX}px,${mouseY}px,0)`;
        if (transitionPhase === "idle" && wasOutside) revealRocketNow();
      }
      ensureRunning();
    };

    const onPointerMove = (e: PointerEvent) => {
      onPointerPosition(e);
      if (!cursorEnabled || e.isPrimary === false || e.pointerType === "touch") return;
      if (lastHoverTarget === e.target) return;
      lastHoverTarget = e.target;
      const target = e.target instanceof Element ? e.target.closest("a, button, [role='button'], [data-cursor-hover]") : null;
      // The workshop outlines the object itself. A cursor halo obscures small props.
      const nextHovering = Boolean(target && !target.closest("[data-island-objects][data-workshop]"));
      if (nextHovering !== isHovering) {
        isHovering = nextHovering;
        pos.dataset.hovering = String(nextHovering);
        ensureRunning();
      }
    };

    const onMouseLeave = () => {
      if (!cursorEnabled) return;
      pointerInside = false;
      isHovering = false;
      pos.dataset.hovering = "false";
      lastHoverTarget = null;
      if (transitionPhase !== "launching") {
        rocket.style.opacity = "0";
        smoothVelX = 0;
        smoothVelY = 0;
        speed = 0;
        angle = 0;
        targetAngle = 0;
        hoverScale = 1;
        jetpackOffsetY = 0;
        jetpackVelY = 0;
        rocket.style.transform =
          `translate3d(${-ROCKET_PIVOT_X}px,${-ROCKET_PIVOT_Y}px,0) rotate(0deg) scale(1)`;
        if (
          !particles.length &&
          !shockwaves.length &&
          !streaks.length &&
          transitionPhase !== "arriving"
        ) {
          clearEffectsCanvas();
        }
      }
    };

    // Inside an iframe the page stops getting pointer events and the system cursor
    // comes back, so the rocket leaves rather than freezing at the frame's edge.
    const onPointerOver = (e: PointerEvent) => {
      if (e.target instanceof HTMLIFrameElement) onMouseLeave();
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      if (e.isPrimary === false) return;
      if (activePointerType !== e.pointerType) {
        if (e.pointerType === "touch") onMouseLeave();
        activePointerType = e.pointerType;
        syncCursorCapability();
      }

      lastPointerPoint = {
        x: e.clientX,
        y: e.clientY,
        time: performance.now(),
      };
    };

    const launchOriginForClick = (e: MouseEvent, link: HTMLAnchorElement) => {
      const clickHasPointerCoordinates = e.detail > 0 || e.clientX !== 0 || e.clientY !== 0;
      if (clickHasPointerCoordinates) {
        return { originX: e.clientX, originY: e.clientY };
      }

      if (lastPointerPoint && performance.now() - lastPointerPoint.time < 700) {
        return { originX: lastPointerPoint.x, originY: lastPointerPoint.y };
      }

      const rect = link.getBoundingClientRect();
      return {
        originX: rect.left + rect.width / 2,
        originY: rect.top + rect.height / 2,
      };
    };

    // Pointer-follow + jetpack only matter when cursorEnabled is true, but the
    // media query can change when an iPad gains/loses a trackpad or a viewport
    // crosses the breakpoint. Keep listeners installed; the handlers are gated.
    const supportsRawPointer = "onpointerrawupdate" in window;
    document.addEventListener("pointermove", onPointerMove, { passive: true });
    if (supportsRawPointer) {
      document.addEventListener("pointerrawupdate", onPointerPosition as EventListener, { passive: true });
    }
    document.addEventListener("mouseleave", onMouseLeave, { passive: true });
    document.addEventListener("pointerover", onPointerOver, { passive: true });
    document.addEventListener("pointerdown", onPointerDown, { capture: true, passive: true });

    // ── Jetpack fire on click ─────────────────────────────────────────────────
    const onJetpackFire = (e: MouseEvent) => {
      if (!cursorEnabled) return;
      if (transitionPhase !== "idle") return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest("[data-rocket-launch-zone]")) return;

      // Skip jetpack on any navigating link — the launch animation handles those
      const link = target?.closest("a[href]") as HTMLAnchorElement | null;
      if (link) {
        const href = link.getAttribute("href") ?? "";
        if (href && !href.startsWith("#") && !href.startsWith("mailto:") && !href.startsWith("tel:")) return;
      }
      jetpackFiringUntil = performance.now() + 260;  // sustained burn
      // Burst of downward thrust particles from exhaust
      const burstCount = Math.min(PARTICLE_CAP - particles.length, 14);
      for (let i = 0; i < burstCount; i++) {
        particles.push({
          x:       exhaustX + (Math.random() - 0.5) * 6,
          y:       exhaustY + (Math.random() - 0.5) * 4,
          vx:      (Math.random() - 0.5) * 2.0,
          vy:      2.5 + Math.random() * 4.5,
          size:    1.0 + Math.random() * 2.8,
          life:    0,
          maxLife: 22 + Math.random() * 18,
          r:       255,
          g:       120 + Math.floor(Math.random() * 90),
          b:       10  + Math.floor(Math.random() * 20),
        });
      }
      ensureRunning();
    };

    document.addEventListener("mousedown", onJetpackFire);

    // ── Nav click → launch ────────────────────────────────────────────────────
    const onNavClick = (e: MouseEvent) => {
      // An island camera move owns the next route until its page has mounted.
      if (document.querySelector("[data-island-stage][data-entering]")) {
        if (isModifiedNavigationClick(e)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      if (prefersReduced) return;
      if (isModifiedNavigationClick(e)) return;
      // A plain page's links are ordinary links.
      if (plainCursorPage(committedPathRef.current)) return;

      const link = anchorFromEventTarget(e);
      if (!link) return;
      // Recovery links must work immediately, including while a decorative
      // click launch is still finishing. Let the browser follow them directly.
      if (link.hasAttribute("data-native-navigation") || link.closest("[data-direct-navigation]")) return;

      const newTabHref = newTabNavigationHref(link);
      const internalHref = newTabHref ? null : internalRouteHref(link);
      const externalHref = newTabHref ?? externalNavigationHref(link);
      if (!internalHref && !externalHref) return;

      // The active transition owns navigation. A repeat click must be consumed;
      // returning without preventDefault lets Next's link handler bypass the
      // launch and was the source of intermittent instant/double navigation.
      if (transitionPhase !== "idle") {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }

      // Launch the rocket alongside the island camera move. The island link
      // owns navigation, so this launch supplies only the visual effect and
      // lets the click continue to its handler without opening the route early.
      if ((link.hasAttribute("data-island-link") || link.hasAttribute("data-island-entry")) && internalHref) {
        const { originX, originY } = launchOriginForClick(e, link);
        startLaunch({ originX, originY });
        return;
      }

      if (link.classList.contains("world-orb-link") && !isOpaqueWorldOrbClick(link, e.clientX, e.clientY)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      // Launch origin: pointer clicks/taps use the exact activation point; keyboard
      // link activation falls back to the link center so every route transition
      // still gets the launch instead of a hidden 0,0 animation.
      const { originX, originY } = launchOriginForClick(e, link);

      e.preventDefault();
      e.stopPropagation();

      startLaunch({
        href: internalHref ?? externalHref ?? undefined,
        isExternal: Boolean(externalHref),
        openInNewTab: Boolean(newTabHref),
        originX,
        originY,
        showArrival: Boolean(internalHref),
      });
    };

    const onSubpageClick = (e: MouseEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (!target || !target.closest("[data-rocket-launch-zone]")) return;
      if (target.closest("input, textarea, select, [contenteditable='true']")) return;
      // Some pages are tapped constantly, so a burst on every tap would get in the way.
      if (!cursorEnabled && target.closest("[data-rocket-quiet-taps]")) return;

      const link = target.closest("a[href]") as HTMLAnchorElement | null;
      const href = link?.getAttribute("href") ?? "";
      if (href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) return;

      // Real navigation links are handled by onNavClick so the route-transition
      // effect stays consistent. This branch is only for decorative click bursts
      // inside subpage content.
      if (link) return;

      startLaunch({
        originX: e.clientX,
        originY: e.clientY,
      });
    };

    document.addEventListener("click", onNavClick, true);
    document.addEventListener("click", onSubpageClick);

    // ── Animation loop ────────────────────────────────────────────────────────
    const draw = (now: number) => {
      const frameStep = lastFrameMs === 0
        ? 1
        : Math.min(Math.max((now - lastFrameMs) / FRAME_MS, 0), MAX_FRAME_STEP);
      lastFrameMs = now;
      const isLaunching = transitionPhase === "launching";
      const isWarpingIn = transitionPhase === "arriving";
      const warpT = isWarpingIn
        ? Math.min(Math.max((now - warpStartMs) / WARP_IN_DURATION, 0), 1)
        : 1;

      // Normal pointer motion is DOM/compositor-only. Clear the high-DPI canvas
      // only after a frame that actually painted an effect; waking tilt/scale
      // must not erase millions of blank pixels on every pointer sample.
      clearEffectsCanvas();

      // ── Position + angle update ───────────────────────────────────────────
      if (isLaunching) {
        const rawT = clamp01((now - launchStartMs) / launchDuration);
        const ignitionT = clamp01(rawT / LAUNCH_IGNITION_FRACTION);
        const takeoffT = clamp01(
          (rawT - LAUNCH_IGNITION_FRACTION) / (1 - LAUNCH_IGNITION_FRACTION),
        );
        const riseEase = launchTakeoffProgress(rawT);
        const scaleEase = smootherStep(takeoffT);
        const straightenEase = smootherStep(takeoffT * 1.35);
        const ignitionLift = 4 * smootherStep(ignitionT);
        const ignitionCompression = Math.sin(ignitionT * Math.PI) * 0.035;

        cursorX    = launchFromX;
        cursorY    = launchFromY - ignitionLift
          - (launchFromY + LAUNCH_TRAVEL_EXTRA - ignitionLift) * riseEase;
        angle      = launchAngleStart * (1 - straightenEase);
        targetAngle = 0;
        hoverScale = launchScaleStart * (1 - ignitionCompression)
          + ((1 + LAUNCH_SCALE_BOOST) - launchScaleStart) * scaleEase;
        speed = 0;
        jetpackOffsetY = 0;
        jetpackVelY    = 0;

        if (rawT >= 1 && !launchCompletionFrameId) {
          // Finish from the frame loop so the final takeoff can paint before
          // the cursor returns or an external link opens. Internal links have
          // already started navigating and never wait behind this effect.
          launchCompletionFrameId = requestAnimationFrame(() => {
            launchCompletionFrameId = 0;
            finishActiveLaunch();
          });
        }
      } else if (cursorEnabled) {
        // Cursor follows mouse instantly — no position lag
        const normalizedStep = Math.max(frameStep, 0.01);
        const rawVelX = (mouseX - prevMouseX) / normalizedStep;
        const rawVelY = (mouseY - prevMouseY) / normalizedStep;
        prevMouseX = mouseX;
        prevMouseY = mouseY;
        cursorX = mouseX;
        cursorY = mouseY;

        // Jetpack: burn phase → powered ascent, then graceful glide back (no bounce)
        if (now < jetpackFiringUntil) {
          // Sustained thrust — accelerate upward, cap at terminal velocity
          jetpackVelY = Math.max(jetpackVelY - 1.2 * frameStep, -4.2);
          jetpackOffsetY += jetpackVelY * frameStep;
        } else {
          // Engines off — exponential decay straight back, no spring oscillation
          jetpackOffsetY *= Math.pow(0.88, frameStep);
          jetpackVelY = 0;
          if (Math.abs(jetpackOffsetY) < 0.12) jetpackOffsetY = 0;
        }

        // Smooth velocity separately — only used for tilt, not position
        const velocityBlend = frameLerpFactor(VEL_SMOOTH, frameStep);
        smoothVelX += (rawVelX - smoothVelX) * velocityBlend;
        smoothVelY += (rawVelY - smoothVelY) * velocityBlend;
        speed = Math.sqrt(smoothVelX * smoothVelX + smoothVelY * smoothVelY);

        if (speed > 0.25) {
          // Bank continuously with lateral movement. An atan2 heading jumped
          // between opposite limits around straight-down pointer motion.
          targetAngle = MAX_TILT_DEG * Math.tanh(smoothVelX / 8);
        } else {
          targetAngle *= Math.pow(0.80, frameStep);
        }
        angle += (targetAngle - angle) * frameLerpFactor(LERP_ANGLE, frameStep);
        hoverScale += ((isHovering ? 1.28 : 1) - hoverScale) * frameLerpFactor(LERP_SCALE, frameStep);
      }

      // ── Rocket element ────────────────────────────────────────────────────
      // pos outer wrapper: holds position only.
      //   • In pointer events (above): updated instantly when NOT launching.
      //   • Here in rAF: driven by animation when launching.
      // rocket inner div: tilt + scale + jetpack offset only — no position.
      const arrivalEase = isWarpingIn ? launchEase(warpT) : 1;
      const arrivalScale = isWarpingIn && cursorEnabled
        ? WARP_IN_SCALE_START + (1 - WARP_IN_SCALE_START) * arrivalEase
        : 1;
      const renderedScale = hoverScale * arrivalScale;
      if (isLaunching) {
        pos.style.transform = `translate3d(${cursorX}px,${cursorY}px,0)`;
      }
      rocket.style.transform =
        `translate3d(${-ROCKET_PIVOT_X}px,${-ROCKET_PIVOT_Y + jetpackOffsetY}px,0) rotate(${angle}deg) scale(${renderedScale})`;
      if (isWarpingIn && cursorEnabled) {
        rocket.style.opacity = String(smootherStep(Math.min(warpT * 1.35, 1)));
      }

      // ── Engine plume ──────────────────────────────────────────────────────
      // The plume remains screen-vertical, but its base is the transformed
      // nozzle—not the cursor hotspot—so SVG and canvas cannot separate while
      // the rocket straightens or scales during ignition.
      const renderedExhaust = rocketExhaustPoint(
        cursorX,
        cursorY,
        angle,
        renderedScale,
        jetpackOffsetY,
      );
      exhaustX = renderedExhaust.x;
      exhaustY = renderedExhaust.y;
      const pDirX = 0;
      const pDirY = 1;
      const perpX = 1;
      const perpY = 0;

      let launchBoost = 0;
      const launchT = isLaunching ? clamp01((now - launchStartMs) / launchDuration) : 0;
      const launchRamp = smootherStep(clamp01(launchT / 0.48));
      if (isLaunching) {
        launchBoost = launchRamp * LAUNCH_BOOST_LENGTH;
      }
      const plumeLen = 14 + Math.min(speed * 3.8, 52) + launchBoost;
      const tipX = exhaustX + pDirX * plumeLen;
      const tipY = exhaustY + pDirY * plumeLen;

      const flicker  = 0.88 + 0.12 * Math.sin(now * 0.0138);
      const flutter  = 0.90 + 0.10 * Math.sin(now * 0.009 + 1.7);
      const jetpackBurnT  = now < jetpackFiringUntil ? 1 - (jetpackFiringUntil - now) / 260 : 0;
      const jetpackBoost  = Math.min(jetpackBurnT * 1.4, 1);
      const plumeStr = isLaunching
        ? 0.50 + launchRamp * 0.55
        : 0.45 + Math.min(speed / 8, 1) * 0.55 + jetpackBoost * 0.45;

      const drawCone = (hw: number, r: number, g: number, b: number, baseOp: number, flic = flicker) => {
        const lx = exhaustX + perpX * hw;
        const ly = exhaustY + perpY * hw;
        const rx = exhaustX - perpX * hw;
        const ry = exhaustY - perpY * hw;
        const grad = ctx.createLinearGradient(exhaustX, exhaustY, tipX, tipY);
        grad.addColorStop(0,    `rgba(${r},${g},${b},${baseOp * plumeStr * flic})`);
        grad.addColorStop(0.35, `rgba(${r},${g},${b},${baseOp * 0.38 * plumeStr * flic})`);
        grad.addColorStop(1,    `rgba(${r},${g},${b},0)`);
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(tipX, tipY);
        ctx.lineTo(rx, ry);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();
        markEffectsBounds(Math.min(lx, rx, tipX), Math.min(ly, ry, tipY), Math.max(lx, rx, tipX), Math.max(ly, ry, tipY));
      };

      const canvasFlameActive = isLaunching;
      if (canvasFlameActive) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        // The plume starts inside the 7.6 px engine bell and grows only to its
        // rendered width. The previous boost cones reached 44 px wide while the
        // unscaled rocket was 18 px, making the exhaust look detached from the
        // vehicle instead of driven by its boosters.
        const engineHalfWidth = ROCKET_ENGINE_HALF_WIDTH * renderedScale;
        const plumeHalfWidth = engineHalfWidth * (0.6 + launchRamp * 0.1);
        // Launch boost is canvas-based because the rocket leaves the viewport.
        drawCone(plumeHalfWidth,        255,  45,   5, 0.21, flutter);
        drawCone(plumeHalfWidth * 0.50, 255, 135,  15, 0.61);
        drawCone(plumeHalfWidth * 0.24, 255, 240, 150, 0.95);

        const b2 = launchRamp * launchRamp;
        drawCone(plumeHalfWidth * 0.8 * b2,  255,  65,  8, 0.22 * b2, 1);
        drawCone(plumeHalfWidth * 0.45 * b2, 255, 160, 35, 0.38 * b2, 1);

        const flareRadius = plumeHalfWidth * (0.95 + launchRamp * 0.1);
        const bellGlow = ctx.createRadialGradient(exhaustX, exhaustY, 0, exhaustX, exhaustY, flareRadius);
        bellGlow.addColorStop(0,    `rgba(255, 250, 220, ${0.86 * plumeStr * flicker})`);
        bellGlow.addColorStop(0.28, `rgba(255, 175,  55, ${0.46 * plumeStr * flicker})`);
        bellGlow.addColorStop(0.58, `rgba(255,  80,  10, ${0.16 * launchRamp})`);
        bellGlow.addColorStop(1,     "rgba(255,  80,  10, 0)");
        ctx.beginPath();
        ctx.arc(exhaustX, exhaustY, flareRadius, 0, Math.PI * 2);
        ctx.fillStyle = bellGlow;
        ctx.fill();
        markEffectsBounds(exhaustX - flareRadius, exhaustY - flareRadius, exhaustX + flareRadius, exhaustY + flareRadius);

        ctx.restore();
      }

      // ── Exhaust particles (launch only) ───────────────────────────────────
      // During normal movement, particles from prior frames drift left/right
      // of the current cursor and create a misleading off-center glow blob.
      // Particles are only emitted during launch where the effect is intentional.
      const emitRate = isLaunching ? 3.8 + launchRamp * 4.2 : 0;
      launchParticleBudget = isLaunching ? launchParticleBudget + emitRate * frameStep : 0;
      const requestedParticles = Math.floor(launchParticleBudget);
      launchParticleBudget -= requestedParticles;
      const emitCount = Math.min(requestedParticles, PARTICLE_CAP - particles.length);
      if (emitCount > 0) {
        for (let i = 0; i < emitCount; i++) {
          const driftSpd = 0.9 + Math.random() * 1.4;
          particles.push({
            x:       tipX + (Math.random() - 0.5) * 8,
            y:       tipY + (Math.random() - 0.5) * 6,
            vx:      pDirX * driftSpd + (Math.random() - 0.5) * 0.24,
            vy:      pDirY * driftSpd + (Math.random() - 0.5) * 0.24,
            size:    0.5 + Math.random() * 1.8,
            life:    0,
            maxLife: 18 + Math.random() * 14,
            r:       255,
            g:       110 + Math.floor(Math.random() * 70),
            b:        10 + Math.floor(Math.random() * 30),
          });
        }
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx * frameStep;
        p.y += p.vy * frameStep;
        p.life += frameStep;
        if (p.life >= p.maxLife) { particles.splice(i, 1); continue; }

        const t  = p.life / p.maxLife;
        const op = Math.sin(t * Math.PI) * 0.52 * Math.min(p.size / 0.9, 1);
        if (op < 0.015) continue;

        const glowR = p.size * 3;
        if (p.x + glowR < 0 || p.x - glowR > W || p.y + glowR < 0 || p.y - glowR > H) continue;
        const sprite = particleSprite(p);
        if (!sprite) continue;
        ctx.globalAlpha = op;
        ctx.drawImage(sprite, p.x - glowR, p.y - glowR, glowR * 2, glowR * 2);
        ctx.globalAlpha = 1;
        markEffectsBounds(p.x - glowR, p.y - glowR, p.x + glowR, p.y + glowR);
      }

      // ── Warp streaks (high-speed motion blur) ─────────────────────────────
      if (cursorEnabled && !isLaunching && speed > STREAK_SPEED && now - lastStreakAt >= STREAK_INTERVAL_MS) {
        lastStreakAt = now;
        const count = 3;
        for (let s = 0; s < count; s++) {
          const scatter = (Math.random() - 0.5) * 5;
          streaks.push({
            x:   cursorX + scatter,
            y:   cursorY + scatter,
            dx:  -(smoothVelX / speed),
            dy:  -(smoothVelY / speed),
            // Large jumps (such as reconnecting a trackpad) must not create
            // viewport-sized trails that undo the bounded canvas redraws.
            len: Math.min(MAX_STREAK_LENGTH, speed * 2.5 + 10 + Math.random() * 12),
            life: 0,
            maxLife: 8 + Math.random() * 6,
          });
        }
      }

      for (let i = streaks.length - 1; i >= 0; i--) {
        const s = streaks[i];
        s.life += frameStep;
        if (s.life >= s.maxLife) { streaks.splice(i, 1); continue; }

        const t  = 1 - s.life / s.maxLife;
        const op = t * t * 0.48;
        if (op < 0.02) continue;

        const ex = s.x + s.dx * s.len;
        const ey = s.y + s.dy * s.len;
        const sg = ctx.createLinearGradient(s.x, s.y, ex, ey);
        sg.addColorStop(0, `rgba(210, 230, 255, ${op})`);
        sg.addColorStop(1,  "rgba(210, 230, 255, 0)");
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(ex, ey);
        ctx.strokeStyle = sg;
        ctx.lineWidth = 0.55 + t * 0.65;
        ctx.lineCap = "round";
        ctx.stroke();
        markEffectsBounds(Math.min(s.x, ex) - 1, Math.min(s.y, ey) - 1, Math.max(s.x, ex) + 1, Math.max(s.y, ey) + 1);
      }

      // ── Shockwaves ────────────────────────────────────────────────────────
      for (let i = shockwaves.length - 1; i >= 0; i--) {
        const sw = shockwaves[i];
        sw.life += frameStep;
        if (sw.life >= sw.maxLife) { shockwaves.splice(i, 1); continue; }

        const t = sw.life / sw.maxLife;
        const expansion = sw.smooth ? launchEase(t) : 1 - (1 - t) * (1 - t);
        sw.radius = sw.maxRadius * expansion;
        const intensity = sw.intensity ?? 1;
        const alpha = Math.min(0.9, (1 - t) * (1 - t) * (sw.smooth ? 0.64 * intensity : 0.72));

        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${sw.r}, ${sw.g}, ${sw.b}, ${alpha})`;
        ctx.lineWidth = (2.5 * (1 - t) + 0.5) * (sw.smooth ? intensity * 1.1 : 1);
        ctx.stroke();
        const boundsRadius = sw.radius + ctx.lineWidth / 2;
        markEffectsBounds(sw.x - boundsRadius, sw.y - boundsRadius, sw.x + boundsRadius, sw.y + boundsRadius);
        ctx.restore();
      }

      // ── Warp-in arrival burst ─────────────────────────────────────────────
      if (isWarpingIn) {
        if (warpT >= 1) {
          setTransitionPhase("idle");
          if (cursorEnabled) {
            rocket.style.opacity = "1";
            rocket.style.transition = ROCKET_OPACITY_TRANSITION;
          }
        } else if (!warpBurstDone) {
          warpBurstDone = true;
          // Ring of blue-white particles radiating outward. Kept to 18 (was
          // 32) — this burst lands on the same frame the destination page is
          // mounting (new canvases, images, layout), so the fewer gradient
          // fills this frame does, the less likely it is to stutter.
          const warpBurstCount = 14;
          for (let i = 0; i < warpBurstCount; i++) {
            const a = (i / warpBurstCount) * Math.PI * 2;
            const spd = 2.8 + Math.random() * 4.2;
            particles.push({
              x:       cursorX,
              y:       cursorY,
              vx:      Math.cos(a) * spd,
              vy:      Math.sin(a) * spd,
              size:    0.9 + Math.random() * 1.4,
              life:    0,
              maxLife: 18 + Math.random() * 14,
              r:       170 + Math.floor(Math.random() * 85),
              g:       200 + Math.floor(Math.random() * 55),
              b:       255,
            });
          }
          // Blue-white shockwaves — double ring for depth
          shockwaves.push({ x: cursorX, y: cursorY, radius: 0, maxRadius:  70, life: 0, maxLife: 16, r: 160, g: 200, b: 255 });
          shockwaves.push({ x: cursorX, y: cursorY, radius: 0, maxRadius: 115, life: 0, maxLife: 26, r: 140, g: 180, b: 255 });
        }
      }

      const targetScale = isHovering ? 1.28 : 1;
      const cursorStillSettling = cursorEnabled && pointerInside && (
        now < jetpackFiringUntil ||
        Math.abs(jetpackOffsetY) > 0.05 ||
        Math.abs(smoothVelX) > 0.03 ||
        Math.abs(smoothVelY) > 0.03 ||
        Math.abs(angle) > 0.02 ||
        Math.abs(targetAngle) > 0.02 ||
        Math.abs(hoverScale - targetScale) > 0.002
      );
      const hasActiveEffects = Boolean(
        isLaunching || isWarpingIn || particles.length || shockwaves.length || streaks.length
      );

      if (hasActiveEffects || cursorStillSettling) {
        animId = requestAnimationFrame(draw);
      } else {
        if (cursorEnabled && !pointerInside) clearEffectsCanvas();
        running = false;
        canvas.dataset.animationState = "idle";
      }
    };

    // Start (or restart) the loop if it isn't already running.
    const ensureRunning = () => {
      if (!running && !document.hidden) {
        running = true;
        canvas.dataset.animationState = "running";
        lastFrameMs = 0;
        animId = requestAnimationFrame(draw);
      }
    };
    wakeAnimationLoop = ensureRunning;

    const onRouteCommit = (committedPathname: string) => {
      if (
        transitionPhase !== "awaiting-route" ||
        !pendingArrivalPath ||
        committedPathname !== pendingArrivalPath
      ) return;

      pendingArrivalPath = null;
      if (!window.location.hash) window.scrollTo({ top: 0, left: 0, behavior: "auto" });

      if (prefersReduced || !cursorEnabled) {
        setTransitionPhase("idle");
        return;
      }

      // Warm launch residue belongs to the source page. The committed
      // destination gets a clean blue-white arrival at the latest pointer
      // position, keeping the page swap and return effect in lockstep.
      particles.length = 0;
      shockwaves.length = 0;
      streaks.length = 0;
      clearEffectsCanvas();
      cursorX = mouseX;
      cursorY = mouseY;
      pos.style.transform = `translate3d(${mouseX}px,${mouseY}px,0)`;
      rocket.style.transition = "none";
      rocket.style.opacity = "0";
      warpStartMs = performance.now();
      warpBurstDone = false;
      setTransitionPhase("arriving");
      ensureRunning();
    };
    routeCommitHandlerRef.current = onRouteCommit;

    const onReducedMotionChange = (event: MediaQueryListEvent) => {
      prefersReduced = event.matches;
      syncCursorCapability();
      sizeCanvas();
      if (!prefersReduced) return;

      if (transitionPhase === "launching") {
        finishActiveLaunch();
      } else if (transitionPhase === "arriving") {
        setTransitionPhase("idle");
      }

      particles.length = 0;
      shockwaves.length = 0;
      streaks.length = 0;
      clearEffectsCanvas();
      rocket.style.opacity = "0";
      pos.style.transform = "translate3d(-200px,-200px,0)";
    };
    reducedMotionQuery.addEventListener("change", onReducedMotionChange);

    const onVisibility = () => {
      if (document.hidden) {
        if (transitionPhase === "launching") finishActiveLaunch();
        cancelAnimationFrame(animId);
        running = false;
        canvas.dataset.animationState = "idle";
      } else if (
        (cursorEnabled && pointerInside) ||
        transitionPhase === "launching" ||
        transitionPhase === "arriving" ||
        particles.length ||
        shockwaves.length ||
        streaks.length
      ) {
        ensureRunning();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    // Cancelling an island entrance also releases its visual-only rocket
    // launch, so an immediate second click can start a fresh journey.
    const cancelIslandLaunch = () => { if (transitionPhase === "launching") finishActiveLaunch(); };
    document.addEventListener("island-entry-cancel", cancelIslandLaunch);
    document.addEventListener(ISLAND_DIALOG_CHANGE, syncTopLayer);
    document.addEventListener("fullscreenchange", syncTopLayer);
    syncTopLayer();

    return () => {
      cancelAnimationFrame(animId);
      cancelAnimationFrame(restoreOpacityTransitionId);
      cancelAnimationFrame(launchCompletionFrameId);
      timeoutIds.forEach((timeoutId) => window.clearTimeout(timeoutId));
      timeoutIds.clear();
      canvasResizeObserver.disconnect();
      document.body.classList.remove("rocket-cursor-active");
      if (document.documentElement.dataset.rocketTransition === transitionPhase) {
        delete document.documentElement.dataset.rocketTransition;
      }
      window.removeEventListener("resize",          onResize);
      cursorQuery.removeEventListener("change", onCursorCapabilityChange);
      reducedMotionQuery.removeEventListener("change", onReducedMotionChange);
      document.removeEventListener("pointermove",   onPointerMove);
      if (supportsRawPointer) {
        document.removeEventListener("pointerrawupdate", onPointerPosition as EventListener);
      }
      document.removeEventListener("mouseleave",    onMouseLeave);
      document.removeEventListener("pointerover",   onPointerOver);
      document.removeEventListener("pointerdown",   onPointerDown, true);
      document.removeEventListener("mousedown",     onJetpackFire);
      document.removeEventListener("click",         onNavClick, true);
      document.removeEventListener("click",         onSubpageClick);
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("island-entry-cancel", cancelIslandLaunch);
      document.removeEventListener(ISLAND_DIALOG_CHANGE, syncTopLayer);
      document.removeEventListener("fullscreenchange", syncTopLayer);
      if (routeCommitHandlerRef.current === onRouteCommit) {
        routeCommitHandlerRef.current = null;
      }
      if (syncCursorRef.current === syncCursorCapability) syncCursorRef.current = null;
    };
  }, []);

  return (
    <>
      {/* Trail + shockwave canvas — full-screen, non-interactive */}
      <canvas
        ref={canvasRef}
        data-testid="rocket-effects-canvas"
        data-animation-state="idle"
        data-transition-phase="idle"
        aria-hidden="true"
        style={{
          position: "fixed",
          inset: 0,
          width: "100%",
          height: "100%",
          zIndex: 9998,
          pointerEvents: "none",
          ...POPOVER_RESET,
        }}
      />

      {/* Outer: position only — updated in pointer events for zero lag */}
      <div
        ref={posRef}
        className="rocket-cursor"
        data-testid="rocket-cursor"
        data-hovering="false"
        data-transition-phase="idle"
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          right: "auto",
          bottom: "auto",
          zIndex: 9999,
          pointerEvents: "none",
          ...POPOVER_RESET,
          willChange: "transform",
          backfaceVisibility: "hidden",
          transform: "translate3d(-200px,-200px,0)",
        }}
      >
      <div className="rocket-hover-ring" aria-hidden="true" />
      {/* Inner: tilt / scale / jetpack — updated in rAF */}
      <div
        ref={rocketRef}
        data-testid="rocket-ship"
        style={{
          willChange: "transform",
          backfaceVisibility: "hidden",
          transformOrigin: `${ROCKET_PIVOT_X}px ${ROCKET_PIVOT_Y}px`,
          opacity: 0,
          transition: ROCKET_OPACITY_TRANSITION,
        }}
      >
        {/*
          SVG: 18 × 34 viewBox
          Nose tip: (9, 1)   ← actual pointer hotspot offset
          Layer order: fins → flame → engine → body → nosecone → details → cockpit
        */}
        <svg
          width="18"
          height="34"
          viewBox="0 0 18 34"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          {/* ── Fins ── drawn first so body sits on top */}
          <path d="M4.5 19.5 L0.5 28.5 L4.5 23 Z"   fill="#b8c8e2" />
          <path d="M13.5 19.5 L17.5 28.5 L13.5 23 Z" fill="#b8c8e2" />

          {/* ── Normal flame ── part of the SVG so it stays locked to the engine */}
          <g>
            <path
              d="M6.2 28.3 C5.9 30.7 7.25 32.65 9 33.75 C10.75 32.65 12.1 30.7 11.8 28.3 C10.35 29.05 7.65 29.05 6.2 28.3 Z"
              fill="#ff6f12"
              fillOpacity="0.9"
            />
            <path
              d="M7.45 28.7 C7.35 30.45 8.2 31.9 9 32.72 C9.8 31.9 10.65 30.45 10.55 28.7 C9.65 29.2 8.35 29.2 7.45 28.7 Z"
              fill="#ffd06a"
              fillOpacity="0.92"
            />
          </g>

          {/* ── Engine bell ── trapezoid below body */}
          <path d="M6.5 22 L5.2 29 L12.8 29 L11.5 22 Z" fill="#8da0be" />

          {/* ── Thruster exhaust glow ── very subtle warm orange */}
          <ellipse cx="9" cy="29.5" rx="4" ry="1.5" fill="rgba(255,130,50,0.18)" />

          {/* ── Main body ── */}
          <rect x="3.5" y="12.5" width="11" height="9.5" rx="1.2" fill="#ecf1ff" />

          {/* ── Nose-to-body transition (fills the gap) ── */}
          <rect x="4.2" y="10.5" width="9.6" height="3" fill="#ecf1ff" />

          {/* ── Nose cone ── */}
          <path d="M9 1 L13.8 11.5 L4.2 11.5 Z" fill="#f5f8ff" />

          {/* ── Nose left bevel highlight ── */}
          <path d="M9 1 L6.8 7.5 L8.4 11.5 L9 11.5 Z" fill="white" fillOpacity="0.2" />

          {/* ── Body left edge highlight ── */}
          <rect x="3.5" y="12.5" width="2.2" height="9.5" rx="0.6"
                fill="white" fillOpacity="0.13" />

          {/* ── Body right edge shadow ── */}
          <rect x="12.3" y="12.5" width="2.2" height="9.5" rx="0.6"
                fill="black" fillOpacity="0.07" />

          {/* ── Cockpit window ── dark navy oval */}
          <ellipse cx="9" cy="11" rx="2.7" ry="3.4"
                   fill="#0c1e50" fillOpacity="0.9" />

          {/* ── Cockpit lens gradient ── */}
          <ellipse cx="8.1" cy="10" rx="1.2" ry="1.5"
                   fill="#4878d8" fillOpacity="0.45" />

          {/* ── Cockpit specular ── tiny bright highlight */}
          <ellipse cx="7.55" cy="9.45" rx="0.48" ry="0.55"
                   fill="white" fillOpacity="0.38" />

          {/* ── Hull center line ── very subtle seam */}
          <line x1="9" y1="1.5" x2="9" y2="12" stroke="white" strokeOpacity="0.07" strokeWidth="0.5" />
        </svg>
      </div>
      </div>
    </>
  );
}
