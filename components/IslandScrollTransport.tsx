"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import GalaxyBackground from "./GalaxyBackground";
import JourneyStars from "./JourneyStars";
import { rememberIsland, rememberReturn } from "@/lib/island-location";
import { createCometNavigation } from "@/lib/comet-navigation";
import styles from "./IslandHome.module.css";
import type { FlightIsland, FlightWorld } from "@/lib/island-flight";
import flightAssets from "@/lib/island-flight-assets.json";
import cameras from "@/lib/island-cameras.json";
import { CITY_TIME_EVENT, currentCityTime } from "@/lib/city-time";
import { hardwareWebGL } from "@/lib/hardware-webgl";

// Stops without a title (the opening and closing views) have no tab.
type World = { id: string; title?: string };
const clamp = (value: number) => Math.min(1, Math.max(0, value));
const ease = (value: number) => value * value * (3 - 2 * value);
const phase = (value: number, start: number, end: number) => ease(clamp((value - start) / (end - start)));
// Skip unchanged inline styles without asking the browser for computed layout.
function scenePainter(node: HTMLElement) {
  const previous = new Map<string, string>();
  return (property: string, value: string) => {
    if (previous.get(property) === value) return;
    previous.set(property, value);
    node.style.setProperty(property, value);
  };
}
// Each island holds before the camera crosses to the next one.
const FINAL_HOLD = 0.5;
// The still-to-model dissolve at either end of a 3D flight never runs faster
// than this, and it has to be complete by FLIGHT_GENTLE_START into the
// crossing, or that crossing stays a 2D flight (no swap, no double image).
const FLIGHT_FADE_MS = 180;
const FLIGHT_GENTLE_START = 0.1;
const arrivalLights: Record<string, readonly (readonly [string, number, number])[]> = {
  work: [["city-windows", 0.76, 0.86], ["city-tower", 0.86, 0.96]],
  writing: [["reading-lamp", 0.77, 0.87]],
};

export default function IslandScrollTransport({ children, worlds }: { children: ReactNode; worlds: World[] }) {
  const lightId = useId();
  const trackRef = useRef<HTMLElement>(null);
  const [ready, setReady] = useState(false);
  const jumpRef = useRef<(index: number) => void>(() => {});

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    // The world hash owns restoration. Safari otherwise reapplies the old
    // pixel offset after our camera jump when returning from an overview link.
    const previousRestoration = history.scrollRestoration;
    history.scrollRestoration = "manual";
    const stage = track.querySelector<HTMLElement>("[data-island-stage]")!;
    const scenes = Array.from(track.querySelectorAll<HTMLElement>("[data-island-scene]"));
    const art = scenes.map((scene) => scene.querySelector<HTMLElement>("[data-scene-art]")!);
    const copy = scenes.map((scene) => scene.querySelector<HTMLElement>("[data-scene-copy]")!);
    const buttons = Array.from(track.querySelectorAll<HTMLButtonElement>("[data-scene-button]"));
    const buttonScene = buttons.map((button) => Number(button.dataset.sceneIndex));
    const tabFor = (index: number) => buttons[buttonScene.indexOf(index)];
    const dots = Array.from(track.querySelectorAll<HTMLElement>("[data-scene-dot]"));
    const sceneNav = track.querySelector<HTMLElement>("[data-scene-nav]")!;
    const galaxy = stage.querySelector<HTMLElement>("[data-galaxy-camera]")!;
    const middleStars = stage.querySelector<HTMLElement>('[data-depth-stars="middle"]')!;
    const nearStars = stage.querySelector<HTMLElement>('[data-depth-stars="near"]')!;
    const next = track.querySelector<HTMLButtonElement>("[data-next-scene]")!;
    const nextLabel = next.querySelector<HTMLElement>("[data-next-label]")!;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const touchScroll = window.matchMedia("(pointer: coarse)");
    const paintScene = scenes.map(scenePainter);
    const paintArt = art.map(scenePainter);
    // Arrival lighting is written as the real property (opacity or brightness)
    // on each element that shows it (data-reads="name:property:scale:offset"),
    // never as a CSS variable: Safari restyles on every variable write, and at
    // 60fps that cost whole frames. At rest the inline value is released so
    // hover, focus and discovered-cue styles apply as before.
    const readers = art.map(() => new Map<string, ((value: number) => void)[]>());
    const stale = art.map(() => true);
    const readerWatch = new MutationObserver(records => records.forEach(record => {
      const index = art.findIndex(node => node.contains(record.target));
      if (index >= 0) stale[index] = true;
    }));
    art.forEach(node => readerWatch.observe(node, { childList: true, subtree: true }));
    const paintRead = (index: number, name: string, value: number) => {
      if (stale[index]) {
        readers[index].clear();
        for (const node of art[index].querySelectorAll<HTMLElement>("[data-reads]")) {
          const [read, property, scale = "1", offset = "0", rest] = node.dataset.reads!.split(":");
          // Unknown until first written: the element may still carry a value.
          let previous: string | null = null;
          const list = readers[index].get(read) ?? [];
          list.push(value => {
            const seen = rest && scenes[index].dataset.cueSeen === "true" ? 0 : 1;
            const shown = Number(offset) + Number(scale) * value * seen;
            // Released at its resting value.
            const next = value === 1 ? "" : property === "filter" ? `brightness(${shown.toFixed(4)})` : shown.toFixed(4);
            if (next === previous) return;
            previous = next;
            if (next) node.style.setProperty(property, next); else node.style.removeProperty(property);
          });
          readers[index].set(read, list);
        }
        stale[index] = false;
      }
      readers[index].get(name)?.forEach(paint => paint(value));
    };
    const paintCopy = copy.map(scenePainter);
    const paintGalaxy = scenePainter(galaxy);
    const paintMiddleStars = scenePainter(middleStars);
    const paintNearStars = scenePainter(nearStars);
    const paintTrails = scenePainter(stage.querySelector<HTMLElement>("[data-depth-trails]")!);
    const comet = createCometNavigation(sceneNav, motion);
    // Real 3D flights between islands, once the pre-lit flight models load.
    const flightCanvas = stage.querySelector<HTMLCanvasElement>("[data-flight-canvas]")!;
    let flightWorld: FlightWorld | null = null;
    let flightShown = false;
    // The crossing being flown (or not) in 3D, and the dissolve's state.
    let flightEpisode: { from: number; forward: boolean; on: boolean; full?: boolean; aborted?: boolean } | null = null;
    let flightFade = 0, flightFrom = -1, flightT = 0;
    const flightIds = new Set(Object.keys(flightAssets));
    // An island still's on-screen box, from layout, ignoring the 2D camera's
    // transforms: the 3D flight starts and ends on exactly this framing.
    const stillRect = (index: number) => {
      const visual = scenes[index].querySelector<HTMLElement>("[data-island-visual]");
      if (!visual) return null;
      let x = 0, y = 0, node: HTMLElement | null = visual;
      while (node && node !== stage) { x += node.offsetLeft; y += node.offsetTop; node = node.offsetParent as HTMLElement | null; }
      if (node !== stage) return null;
      const base = stage.getBoundingClientRect();
      return new DOMRect(base.left + x, base.top + y, visual.offsetWidth, visual.offsetHeight);
    };
    const duration = scenes.length - 1 + FINAL_HOLD;
    // These anchors are shared by snapping, navigation and the progress rail.
    const stopProgress = (index: number) =>
      (index === 0 ? 0 : index === scenes.length - 1 ? duration : index + 0.11) / duration;
    const stops = worlds.map((_, index) => stopProgress(index));
    let frame = 0;
    let activeIndex = -1;
    let travel = 1;
    let start = 0;
    let measuredHeight = 0;
    let measuredWidth = 0;
    let measuredSceneHeight = 0;
    let measuredViewportWidth = 0;
    let measuredViewportHeight = 0;
    let starStops: number[] = [];
    let cameraProgress: number | null = null;
    let massPosition: number | null = null;
    let massVelocity = 0;
    // Browser pinch/pan changes scrollY too. Keep that separate from travel.
    const viewport = window.visualViewport;
    let zoomProgress: number | null = null;
    let pinching = false;
    let zoomRestoreFrame = 0;
    let previousFrame = 0;
    let entryPending = false;
    let entryRecovery = 0;
    // The opening view's Work island and the Work stop's island, read from
    // layout so each breakpoint's arrangement drives the first zoom. Phones
    // give the two scenes different art boxes, so match the islands
    // themselves: centres in stage pixels, and the overview's size relative
    // to the arriving island. Origins are in each art box's own pixels.
    let introFocus: { from: [number, number]; to: [number, number]; origin: [number, number]; arrival: [number, number]; size: number } | null = null;

    // Reuse the overview's decoded images for the first frame of travel.
    // Larger stills and live details load on intent, leaving the opening view
    // light. The first crossing is a 2D zoom while the 3D models arrive.
    // The rocket's exhaust rests while no island is engaged and nothing
    // travels. Mirrored onto <html> as one attribute: the CSS used to ask
    // html:has(.stage[...]), which re-styled the whole page on every change.
    const syncQuiet = () => {
      const quiet = stage.dataset.engaged !== "true" && stage.dataset.travelling !== "true";
      if (quiet !== (document.documentElement.dataset.islandsQuiet === "true")) {
        if (quiet) document.documentElement.dataset.islandsQuiet = "true";
        else delete document.documentElement.dataset.islandsQuiet;
      }
    };
    syncQuiet();
    // True while the one-time "this page moves" peek runs on touch screens.
    let peeking = false;
    let loadFlights = () => {};
    let flightsRequested = false;
    const prepare = () => { if (stage.dataset.warm !== "true") stage.dataset.warm = "true"; };
    const warm = () => {
      prepare();
      if (flightsRequested) return;
      flightsRequested = true;
      loadFlights();
    };
    const render = (now: number, direct = false) => {
      frame = 0;
      if (stage.dataset.entering) return;
      // Safari can clamp scrollY and draw a frame before delivering resize.
      // Re-measure first so that clamp cannot overwrite the saved camera pose.
      if (innerWidth !== measuredViewportWidth || innerHeight !== measuredViewportHeight) measure();
      const progress = zoomProgress ?? clamp((window.scrollY - start) / travel);
      if (progress > 0 && !peeking) warm();
      if (progress > .02 && !stage.dataset.explored && !peeking) {
        stage.dataset.explored = "true";
        // They have found the swipe: no more peeks this visit.
        try { sessionStorage.setItem("islands-peek", "1"); } catch { /* Private mode: the peek may repeat. */ }
      }
      // Soften wheel steps without delaying the scroll-position indicator.
      const elapsed = Math.max(0, Math.min(now - previousFrame, 64));
      const smoothing = 1 - Math.exp(-elapsed / 32);
      // Touch momentum and our navigation glide already supply smooth positions.
      // Follow them in this frame instead of adding a second easing layer.
      cameraProgress = cameraProgress === null || zoomProgress !== null || motion.matches || touchScroll.matches || direct
        ? progress
        : cameraProgress + (progress - cameraProgress) * smoothing;
      if (Math.abs(progress - cameraProgress) < 0.0001) cameraProgress = progress;
      previousFrame = now;
      const stop = Math.max(0, stops.findIndex((position) => position > progress) - 1);
      const segment = progress >= 1 ? stops.length - 2 : stop;
      const fraction = clamp((progress - stops[segment]) / (stops[segment + 1] - stops[segment]));
      // A thumb should see movement as soon as it drags in either direction.
      // Map touch travel between the actual snap anchors, with only a small
      // rest at either end. Desktop retains its longer cinematic holds.
      const position = touchScroll.matches ? segment + fraction : cameraProgress * duration;
      // The scroll and navigation stay attached to the finger. Only the art
      // has mass: a bounded spring banks it into travel. Critically damped, so
      // the pull never swings past zero and back.
      // Small time steps keep the response stable on slow and 120Hz phones.
      if (massPosition === null || motion.matches || zoomProgress !== null) {
        massPosition = position;
        massVelocity = 0;
      } else {
        massPosition = position - Math.max(-0.2, Math.min(0.2, position - massPosition));
        for (let remaining = elapsed / 1000; remaining > 0;) {
          const dt = Math.min(remaining, 1 / 120);
          massVelocity += ((position - massPosition) * 260 - massVelocity * 32) * dt;
          massPosition += massVelocity * dt;
          remaining -= dt;
        }
        if (Math.abs(position - massPosition) < 0.0001 && Math.abs(massVelocity) < 0.001) {
          massPosition = position;
          massVelocity = 0;
        }
      }
      const coasting = massPosition !== position;
      if (stage.dataset.coasting !== String(coasting)) stage.dataset.coasting = String(coasting);
      const weight = Math.max(-1, Math.min(1, (position - massPosition) / 0.14));
      const from = Math.min(scenes.length - 1, Math.floor(position));
      const hold = touchScroll.matches ? .035 : .34;
      const crossing = from < scenes.length - 1 ? clamp((position - from - hold) / (touchScroll.matches ? .93 : .54)) : 0;
      const mix = ease(crossing);
      const current = Math.min(scenes.length - 1, from + (mix >= 0.5 ? 1 : 0));
      const arc = from % 2 === 0 ? 1 : -1;
      const retreat = phase(crossing, 0, 0.3);
      const passage = phase(crossing, 0.18, 0.78);
      // The next island starts arriving while the last one is still in view,
      // so the camera never lingers on empty space between them.
      const approach = phase(crossing, 0.22, 0.83);
      const reveal = phase(crossing, 0.12, 0.36);
      const arrivalLight = phase(crossing, 0.82, 0.92);
      const arrivalCopy = phase(crossing, 0.9, 0.98);
      const arrivalCue = phase(crossing, 0.95, 1);
      const flight = Math.pow(Math.sin(Math.PI * clamp((crossing - 0.18) / 0.6)), 2);
      const travelling = String(!motion.matches && crossing > 0 && crossing < 1);
      if (stage.dataset.travelling !== travelling) { stage.dataset.travelling = travelling; syncQuiet(); }

      // The first crossing flies into the opening view's Work island rather
      // than across open space, so the two islands share one path.
      const zoom = from === 0 && !motion.matches ? phase(crossing, 0.05, 0.85) : 0;

      // Between two islands, the real camera flies when its models are ready;
      // the stills cross-dissolve into it and back out over the ends.
      // A quick scroll (one mouse-wheel notch) crossed those ends in a frame
      // or two, so the island blinked from still to model and back. Now the
      // dissolve never runs faster than FLIGHT_FADE_MS, and a crossing flies
      // in 3D only while it keeps pace: one that runs past the dissolve band
      // before the model is fully in stays a 2D flight, with no swap and no
      // double image. Landing, the model fades out on the still's framing.
      const inCrossing = !motion.matches && crossing > 0 && crossing < 1;
      if (!inCrossing) flightEpisode = null;
      else if (!flightEpisode || flightEpisode.from !== from) {
        const ready = Boolean(flightWorld && flightIds.has(worlds[from]?.id) && flightIds.has(worlds[from + 1]?.id));
        flightEpisode = { from, forward: crossing < .5, on: ready && Math.min(crossing, 1 - crossing) < FLIGHT_GENTLE_START };
      }
      if (flightEpisode?.on && flightFade >= .95) flightEpisode.full = true;
      if (flightEpisode?.on && !flightEpisode.full && (flightEpisode.forward ? crossing : 1 - crossing) > FLIGHT_GENTLE_START) {
        flightEpisode.on = false;
        flightEpisode.aborted = true;
      }
      if (flightEpisode?.on) flightFrom = from;
      if (inCrossing && from === flightFrom) flightT = crossing;
      else if (flightFade > 0 && !inCrossing) flightT = flightT >= .5 ? 1 : 0;
      const flightTarget = flightEpisode?.on ? Math.min(phase(crossing, 0, .1), 1 - phase(crossing, .9, 1)) : 0;
      // An abandoned dissolve clears three times as fast as one plays.
      const fadeStep = Math.min(elapsed || 16, 34) / FLIGHT_FADE_MS;
      flightFade = motion.matches || !flightWorld ? 0
        : flightTarget > flightFade ? Math.min(flightTarget, flightFade + fadeStep) : Math.max(flightTarget, flightFade - fadeStep * (flightEpisode?.aborted ? 3 : 1));
      // Eased, so a crossing that outruns its dissolve shows next to nothing.
      let flightMix = flightFade * flightFade * (3 - 2 * flightFade);
      if (flightMix && flightFrom >= 0) {
        const rect = stillRect(flightFrom);
        if (rect && flightWorld!.render(worlds[flightFrom].id, worlds[flightFrom + 1].id, flightT, rect)) { flightCanvas.style.opacity = flightMix.toFixed(3); flightShown = true; }
        else flightMix = flightFade = 0;
      }
      if (!flightMix && flightShown) { flightCanvas.style.opacity = "0"; flightWorld?.clear(); flightShown = false; }
      if (stage.dataset.flight !== (flightMix ? "3d" : "2d")) stage.dataset.flight = flightMix ? "3d" : "2d";
      const fading = flightFade !== flightTarget;

      scenes.forEach((scene, index) => {
        const outgoing = index === from;
        const visible = motion.matches ? index === current
          : outgoing ? crossing < 0.88 : index === from + 1 && crossing > 0.12;
        paintScene[index]("opacity", visible ? "1" : "0");
        paintScene[index]("visibility", visible ? "visible" : "hidden");
        if (!visible) return;
        // A reversible camera path: pull away before travelling, then approach
        // a solid, dim silhouette. Arrival finishes before light and copy return.
        const distance = 1 - approach;
        const x = outgoing ? -12 * retreat - 145 * passage : 55 * Math.pow(distance, 1.1);
        const y = outgoing ? -arc * (8 * retreat + 28 * Math.sin(passage * Math.PI / 2))
          : arc * (26 * distance + 10 * Math.sin(distance * Math.PI));
        // Islands stay large enough to read as places, never specks.
        const scale = outgoing ? 1 - 0.35 * retreat - 0.2 * passage : 0.45 + 0.55 * approach;
        const bank = outgoing ? -arc * 3 * passage : arc * 3 * distance;
        let transform = motion.matches ? "none"
          : `translate3d(${x}%, ${y}%, 0) rotate(${bank}deg) scale(${scale})`;
        let opacity = motion.matches || outgoing ? "1" : reveal.toFixed(4);
        let origin = "";
        if (from === 0 && !motion.matches && index <= 1 && introFocus) {
          const { from: [fx, fy], to: [tx, ty], size } = introFocus;
          if (index === 0) {
            origin = introFocus.origin.map((value) => `${value}px`).join(" ");
            transform = `translate3d(${(tx - fx) * zoom}px, ${(ty - fy) * zoom}px, 0) scale(${1 + (1 / size - 1) * zoom})`;
            opacity = (1 - phase(crossing, 0.62, 0.86)).toFixed(4);
          } else {
            origin = introFocus.arrival.map((value) => `${value}px`).join(" ");
            transform = `translate3d(${(fx - tx) * (1 - zoom)}px, ${(fy - ty) * (1 - zoom)}px, 0) scale(${size + (1 - size) * zoom})`;
            opacity = phase(crossing, 0.3, 0.6).toFixed(4);
          }
        }
        // Mid-flight only: the bank is gone by the time an island reaches a
        // stop, in either direction, so it lands still instead of arriving
        // tilted and rocking back level.
        const inFlight = phase(crossing, 0, 0.2) * (1 - phase(crossing, 0.6, 0.95));
        if (!motion.matches && !flightMix && weight && inFlight) {
          // Only reversing the scroll reverses the pull, not the next path's
          // alternating arc.
          const pull = weight * inFlight * (0.35 + 0.65 * phase(position, 0.6, 1));
          transform = `translate3d(${(pull * 18).toFixed(2)}px, ${(pull * 12).toFixed(2)}px, 0) rotate(${(-pull * 2.4).toFixed(3)}deg) ${transform}`;
        }
        paintArt[index]("transform", transform);
        if (flightMix && (index === flightFrom || index === flightFrom + 1)) opacity = (Number(opacity) * (1 - flightMix)).toFixed(4);
        paintArt[index]("opacity", opacity);
        paintArt[index]("transform-origin", origin);
        const copyOpacity = motion.matches ? 1 : outgoing
          ? 1 - phase(crossing, 0, 0.18) : arrivalCopy;
        paintCopy[index]("transform", motion.matches ? "none"
          : `translate3d(0, ${(outgoing ? -12 : 16) * (1 - copyOpacity)}px, 0)`);
        paintCopy[index]("opacity", copyOpacity.toFixed(4));
        paintRead(index, "cue-opacity", motion.matches ? 1 : outgoing ? 1 - phase(crossing, 0, 0.12) : arrivalCue);
        const arrivingLight = from === 0 ? 0.85 + 0.15 * arrivalLight : 0.34 + 0.16 * approach + 0.5 * arrivalLight;
        // Touch flights use transform and opacity; animating a full-island
        // brightness filter adds large offscreen rendering work every frame.
        // The small window/lamp overlays still supply the arrival lighting.
        paintRead(index, "island-light", motion.matches || touchScroll.matches ? 1 : outgoing ? 1 - (from === 0 ? 0 : 0.45) * retreat : arrivingLight);
        paintRead(index, "island-lights", motion.matches ? 1 : outgoing ? 1 - retreat : arrivalLight);
        // Distinct, reversible welcomes: city blocks first, then the tower;
        // the reading lamp precedes warm paper. The workshop screen stays lit:
        // fading it out and back in on arrival read as a flicker.
        for (const [name, first, last] of arrivalLights[worlds[index].id] ?? []) {
          paintRead(index, name, motion.matches ? 1 : outgoing ? 1 - retreat : phase(crossing, first, last));
        }
      });
      if (stage.dataset.cameraProgress !== String(cameraProgress)) stage.dataset.cameraProgress = String(cameraProgress);
      // Animate the three camera layers directly. Inherited variables on the
      // entire stage forced style recalculation through every hidden island.
      const path = from + passage, bend = arc * Math.sin(mix * Math.PI);
      const speed = motion.matches ? 0 : flight * (from === 0 ? .35 : 1);
      paintGalaxy("transform", motion.matches ? "none" : `translate3d(${path * -3.5}%, ${bend * -1.5}%, 0) scale(${1.04 - speed * .02})`);
      paintMiddleStars("transform", `translate3d(${path * -9}%, ${bend * -4}%, 0)`);
      paintMiddleStars("opacity", String(.24 + speed * .26));
      paintNearStars("transform", `translate3d(${path * -15}%, ${bend * -9}%, 0) rotate(${-arc * 10 * Math.cos(mix * Math.PI)}deg)`);
      paintNearStars("opacity", (speed * .65).toFixed(4));
      // The streaks fade in with speed: a plain opacity, not a CSS variable.
      paintTrails("opacity", speed.toFixed(4));
      // Follow the full scroll distance, including the holds between crossings.
      // Reduced motion still shows accurate progress without the animated trail.
      const starX = starStops[segment] + (starStops[segment + 1] - starStops[segment]) * fraction;
      comet.place(starX, now);
      comet.arrive(Math.abs(starX - starStops[current]) < 1 ? tabFor(current) : undefined);
      const boundary = progress < .001 ? "start" : progress > .999 ? "end" : "none";
      if (sceneNav.dataset.boundary !== boundary) sceneNav.dataset.boundary = boundary;

      if (current !== activeIndex) {
        const leavingChapters = current === 0 && sceneNav.contains(document.activeElement);
        track.dataset.scene = worlds[current].id;
        // Move focus out of a departing scene before marking it inert.
        if (activeIndex >= 0 && scenes[activeIndex].contains(document.activeElement)) {
          (tabFor(current) ?? next).focus({ preventScroll: true });
        }
        // Hidden opening chapters must never retain keyboard focus.
        if (leavingChapters) next.focus({ preventScroll: true });
        activeIndex = current;
        stage.dataset.engaged = "false";
        syncQuiet();
        scenes.forEach((scene, index) => {
          scene.inert = index !== current;
          scene.setAttribute("aria-hidden", String(index !== current));
          scene.dataset.active = String(index === current);
        });
        buttons.forEach((button, tab) => {
          const { title } = worlds[buttonScene[tab]];
          const selected = buttonScene[tab] === current;
          if (selected) button.setAttribute("aria-current", "step");
          else button.removeAttribute("aria-current");
          button.setAttribute("aria-label", `Show ${title} island`);
        });
        dots.forEach((dot, index) => { if (index === current) dot.dataset.current = "true"; else delete dot.dataset.current; });
        const upcoming = worlds[current + 1];
        // On touch screens the gesture is a swipe up, so the cue says so.
        const verb = touchScroll.matches ? "swipe up" : "scroll down";
        nextLabel.textContent = current === scenes.length - 1 ? "back to the start" : verb;
        // Each name starts with the words on the button (WCAG 2.5.3).
        const Verb = verb[0].toUpperCase() + verb.slice(1);
        next.setAttribute("aria-label", current === scenes.length - 1 ? "Back to the start"
          : upcoming.title ? `${Verb} to the ${upcoming.title} island` : `${Verb} to the end`);
        next.dataset.last = String(current === scenes.length - 1);
      }
      // Wait for a settled shot; passing a world mid-flight must not rewrite
      // a destination hash or interfere with browser history restoration.
      if (!entryPending && !glideFrame && cameraProgress === progress && (motion.matches || crossing === 0 || crossing === 1)) {
        rememberIsland(worlds[current].id);
      }
      if (cameraProgress !== progress || coasting || fading) schedule();
    };

    const schedule = () => {
      if (zoomProgress === null && !frame && !glideFrame) frame = window.requestAnimationFrame(render);
    };
    const measure = () => {
      measuredViewportWidth = innerWidth;
      measuredViewportHeight = innerHeight;
      const height = track.offsetHeight;
      const width = stage.offsetWidth;
      const sceneHeight = scenes[0].offsetHeight;
      const nextTravel = Math.max(1, height - stage.offsetHeight);
      // Toolbar movement changes the dynamic stage, not the stable artwork or
      // scroll distance. Avoid restarting momentum and remeasuring every layer.
      if (measuredHeight && measuredWidth === width && measuredSceneHeight === sceneHeight && Math.abs(nextTravel - travel) <= 1) {
        schedule();
        return;
      }
      const resized = measuredHeight > 0 && Math.abs(nextTravel - travel) > 1;
      // A shorter viewport can clamp scrollY before resize runs. Preserve the
      // last camera position instead of interpreting that clamp as travel.
      const progress = resized && cameraProgress !== null ? cameraProgress : clamp((window.scrollY - start) / travel);
      start = track.getBoundingClientRect().top + window.scrollY;
      travel = nextTravel;
      // Update native snap targets before restoring scroll. Otherwise the
      // browser snaps the new pixel position to an old marker during rotation.
      // A real viewport resize or phone rotation preserves the current shot.
      if (resized && zoomProgress === null) {
        massPosition = null;
        window.scrollTo({ top: Math.round(start + progress * travel), behavior: "instant" });
      }
      measuredHeight = height;
      measuredWidth = width;
      measuredSceneHeight = sceneHeight;
      const focus = art[0].querySelector<HTMLElement>('[data-overview-island="work"]');
      const arrival = art[1]?.querySelector<HTMLElement>("[data-island-visual]");
      if (focus && arrival && focus.offsetWidth && arrival.offsetWidth) {
        // Layout offsets ignore the transforms this camera paints. Both
        // islands are 3:2 stills contained and centred in their boxes.
        const place = (node: HTMLElement) => {
          let x = node.offsetWidth / 2, y = node.offsetHeight / 2;
          for (let parent: HTMLElement | null = node; parent && parent !== stage; parent = parent.offsetParent as HTMLElement | null) {
            x += parent.offsetLeft;
            y += parent.offsetTop;
          }
          return [x, y] as [number, number];
        };
        const width = (node: HTMLElement) => Math.min(node.offsetWidth, node.offsetHeight * 1.5);
        const [fromX, fromY] = place(focus), [toX, toY] = place(arrival);
        const [art0X, art0Y] = place(art[0]), [art1X, art1Y] = place(art[1]);
        introFocus = {
          from: [fromX, fromY],
          to: [toX, toY],
          origin: [fromX - art0X + art[0].offsetWidth / 2, fromY - art0Y + art[0].offsetHeight / 2],
          arrival: [toX - art1X + art[1].offsetWidth / 2, toY - art1Y + art[1].offsetHeight / 2],
          size: width(focus) / width(arrival),
        };
      }
      // Invisible endpoints keep the full-page progress mapping; each label
      // is centred above its own position on the shared curve.
      comet.measure();
      const centers = buttons.map((button) => {
        const star = button.querySelector<HTMLElement>("[data-scene-stop]")!;
        return button.offsetLeft + star.offsetLeft + star.offsetWidth / 2;
      });
      const [trackStart, trackEnd] = Array.from(sceneNav.querySelectorAll<HTMLElement>("[data-track-end]"))
        .map((end) => end.offsetLeft + end.offsetWidth / 2);
      starStops = worlds.map((_, index) => {
        const tab = buttonScene.indexOf(index);
        return tab >= 0 ? centers[tab] : index < buttonScene[0] ? trackStart : trackEnd;
      });
      schedule();
    };
    // Glides are driven here rather than by the browser's smooth scroll, so
    // every flight starts instantly and eases in over a consistent length.
    let glideFrame = 0;
    // Where the current glide is headed, so a swipe that interrupts it
    // counts from that island rather than from the one it is leaving.
    let glideTarget = 0;
    // Set once the gesture-settling state below exists. A glide asked for by
    // a tab, the scroll button, a key or a link must cancel any pending
    // settle: on touch screens a tap is also a touch, and its settle check
    // would otherwise pull the camera back to the island it just left.
    let cancelSettle = () => {};
    const stopGlide = () => { window.cancelAnimationFrame(glideFrame); glideFrame = 0; delete stage.dataset.navigating; };
    const jump = (index: number, instant = false) => {
      glideTarget = index;
      cancelSettle();
      entryPending = false;
      window.clearTimeout(entryRecovery);
      if (index > 0) warm();
      stopGlide();
      if (zoomProgress !== null) {
        // Explicit navigation still works when magnified; only panning is held.
        zoomProgress = stopProgress(index);
        render(performance.now(), true);
        return;
      }
      // Safari can retain a pending smooth scroll when a quick second tap
      // targets the current position. Cancel that flight before starting one.
      window.scrollTo({ top: window.scrollY, behavior: "instant" });
      if (instant || motion.matches) {
        massPosition = null;
        // Rounded: WebKit truncates a fractional scroll position, which would
        // leave the camera a pixel short of its stop.
        window.scrollTo({ top: Math.round(start + stopProgress(index) * travel), behavior: "instant" });
        schedule();
        return;
      }
      // Glide in progress units and re-aim every frame, so a resize or a
      // phone rotation mid-flight still lands exactly on the stop.
      const from = clamp((window.scrollY - start) / travel);
      const to = stopProgress(index);
      const distance = Math.abs(to - from) * duration;
      // Touch controls answer immediately and land in a fifth to a third of
      // a second. Desktop keeps the longer flight; neither queues destinations.
      const length = touchScroll.matches ? Math.min(340, 200 + distance * 70)
        : Math.min(900, 450 + distance * 180);
      const began = performance.now();
      stage.dataset.navigating = "true";
      const step = (now: number) => {
        // A frame's timestamp can precede the call that started the glide.
        const t = clamp((now - began) / length);
        // Touch starts moving on the first frame; desktop eases both ends.
        const eased = touchScroll.matches ? 1 - Math.pow(1 - t, 3)
          : t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        window.scrollTo({ top: Math.round(start + (from + (to - from) * eased) * travel), behavior: "instant" });
        glideFrame = t < 1 ? window.requestAnimationFrame(step) : 0;
        // Scroll, island camera and comet share this display frame. Waiting for
        // the scroll event here left the art a frame behind the navigation.
        cancelAnimationFrame(frame);
        render(now, true);
        if (t >= 1) { delete stage.dataset.navigating; window.dispatchEvent(new Event("scrollend")); }
      };
      glideFrame = window.requestAnimationFrame(step);
    };
    const onMotionChange = () => {
      // A new reduced-motion preference must also finish the scroll driver,
      // otherwise its pending frames can overwrite the visitor's next scroll.
      if (motion.matches) { stopGlide(); cameraProgress = null; }
      schedule();
    };
    // Scene controls travel; islands and headings enter a page. On phones,
    // tapping the label of the island you're already on, once it has
    // arrived, opens that island, exactly as tapping the island does.
    // Elsewhere scene controls only ever travel (a double click never enters).
    jumpRef.current = (index: number) => {
      const island = scenes[index].querySelector<HTMLAnchorElement>("a[data-island-link], [data-island-entry]");
      const phone = matchMedia("(max-width: 760px)").matches;
      if (phone && index === activeIndex && island && stage.dataset.travelling !== "true" && !glideFrame && Math.abs(place() - stopAt(index)) < .01) {
        island.click();
        return;
      }
      jump(index);
    };
    const advance = () => jump(activeIndex === scenes.length - 1 ? 0 : activeIndex + 1);
    const followHash = () => {
      const hash = window.location.hash.slice(1);
      if (!hash && cameraProgress === null) return;
      const index = !hash || hash === "constellation" ? 0 : worlds.findIndex((world) => world.id === hash);
      if (index >= 0) jump(index, true);
    };
    // A stop's heading enters its page exactly as its island does. This runs
    // on the window's capture phase, ahead of the rocket's generic link launch,
    // and re-dispatches the click on the island so both behave identically.
    const enterFromHeading = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest<HTMLAnchorElement>("a");
      const toWorld = link && new URL(link.href, location.href).origin === location.origin && worlds.some(world => link.pathname === `/${world.id}`);
      // Wherever a visitor leaves for a page, from an island, a heading or
      // the header, Back and "Back to islands" bring them to the same view:
      // the opening view if they left from it, otherwise the island's stop.
      const source = activeIndex >= 0 ? worlds[activeIndex].id : "intro";
      if (toWorld) rememberReturn(source);
      if (toWorld && stage.contains(link) && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
        // Hold the source's address while the entry plays, so settling
        // mid-journey never rewrites it.
        entryPending = true;
        window.clearTimeout(entryRecovery);
        entryRecovery = window.setTimeout(() => { entryPending = false; schedule(); }, 8_000);
        rememberIsland(source);
      }
      const heading = (event.target as Element | null)?.closest<HTMLAnchorElement>("[data-enter-island]");
      if (!heading || !stage.contains(heading) || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const island = Array.from(heading.closest("[data-island-scene]")?.querySelectorAll<HTMLAnchorElement>("a[data-island-link], [data-island-entry]") ?? [])
        .find(candidate => candidate.pathname === heading.pathname);
      if (!island) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      island.click();
    };
    const cancelEntry = () => {
      entryPending = false;
      window.clearTimeout(entryRecovery);
      if (activeIndex >= 0) rememberIsland(worlds[activeIndex].id);
      if (zoomProgress !== null) render(performance.now(), true);
      else schedule();
    };
    const engage = (event: Event) => {
      const pointer = event as PointerEvent;
      if (pointer.type.startsWith("pointer") && pointer.pointerType !== "mouse") return;
      const target = event.type === "pointerout" || event.type === "focusout" ? (event as FocusEvent).relatedTarget : event.target;
      const engaged = target instanceof Element && Boolean(target.closest('[data-island-scene][data-active="true"] [data-island-link]'));
      if (stage.dataset.engaged !== String(engaged)) { stage.dataset.engaged = String(engaged); syncQuiet(); }
      if (engaged && activeIndex >= 0) scenes[activeIndex].dataset.cueSeen = "true";
    };

    measure();
    followHash();
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    observer.observe(stage);
    observer.observe(sceneNav);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", measure);
    window.addEventListener("pageshow", measure);
    window.addEventListener("hashchange", followHash);
    window.addEventListener("popstate", followHash);
    motion.addEventListener("change", onMotionChange);
    next.addEventListener("click", advance);
    window.addEventListener("click", enterFromHeading, true);
    stage.addEventListener("island-entry-cancel", cancelEntry);
    // The flight models load only on capable devices, once travel begins.
    const flightAbort = new AbortController();
    let flightTimer = 0;
    const capable = () => {
      const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean; effectiveType?: string } };
      // Desktop only: phones keep the light 2D flight and skip ~4MB of models.
      if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return false;
      if (motion.matches || nav.connection?.saveData) return false;
      if (nav.deviceMemory && nav.deviceMemory < 4) return false;
      if (nav.connection?.effectiveType && !/4g/.test(nav.connection.effectiveType)) return false;
      return hardwareWebGL();
    };
    // Building the flight world is one long main-thread task (renderer,
    // model parsing). It must never land on an entry, a glide or a gesture:
    // wait for the camera to rest, and give up if the visitor is leaving.
    const atRest = () => !stage.dataset.travelling || stage.dataset.travelling === "false";
    const settled = () => atRest() && !stage.dataset.scrolling && !stage.dataset.navigating && !stage.dataset.entering;
    // Even the capability check stays off the gesture: probing WebGL opens a
    // GPU context, which can block the main thread for half a second.
    loadFlights = () => { flightTimer = window.setTimeout(function attempt() {
      const begin = () => {
        if (flightAbort.signal.aborted || stage.dataset.entering) return;
        if (!settled()) { flightTimer = window.setTimeout(attempt, 600); return; }
        if (capable()) start();
      };
      const start = () => void import("@/lib/island-flight").then(async ({ createFlightWorld }) => {
        const islands = Object.entries(flightAssets).map(([id, asset]) => {
          const view = cameras[id as keyof typeof cameras];
          return { id, src: asset.src, daySrc: "daySrc" in asset ? asset.daySrc as string : undefined, camera: view.camera, crop: view.crop, traffic: "traffic" in view ? view.traffic as FlightIsland["traffic"] : undefined,
            clock: "clock" in view ? view.clock as FlightIsland["clock"] : undefined };
        });
        const world = await createFlightWorld(flightCanvas, islands, flightAbort.signal);
        if (flightAbort.signal.aborted) { world.dispose(); return; }
        world.setTime(currentCityTime());
        flightWorld = world;
        stage.dataset.flightReady = "true";
      }).catch(() => { flightWorld = null; });
      if ("requestIdleCallback" in window) window.requestIdleCallback(begin, { timeout: 4000 }); else begin();
    }, 300); };
    // A hash link or restored position may already have warmed the stage.
    if (stage.dataset.warm === "true") loadFlights();
    const retime = () => flightWorld?.setTime(currentCityTime());
    window.addEventListener(CITY_TIME_EVENT, retime);
    ["pointerover", "pointerout", "focusin", "focusout"].forEach(type => stage.addEventListener(type, engage));
    // After the arrival cue is discovered, a mouse prompt follows the rocket;
    // the whole island stays the target and keyboard focus keeps its cue.
    const tip = stage.querySelector<HTMLElement>("[data-island-tip]")!;
    const tipText = tip.querySelector<HTMLElement>("[data-tip-text]")!;
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
    const hideTip = () => { if (tip.dataset.visible) delete tip.dataset.visible; };
    const moveTip = (event: PointerEvent) => {
      const target = event.pointerType === "mouse" && finePointer.matches && !stage.dataset.entering && stage.dataset.travelling !== "true"
        ? (event.target as Element | null)?.closest<HTMLElement>('[data-island-scene][data-active="true"] [data-tip]')
        : null;
      if (!target) return hideTip();
      if (tipText.textContent !== target.dataset.tip) tipText.textContent = target.dataset.tip ?? "";
      // The bird's label stays beside its perch, wrapping into the available sky.
      if (target.dataset.tipSide === "e") {
        const box = target.getBoundingClientRect();
        const x = box.right + 14;
        tip.dataset.side = "e";
        tip.style.setProperty("--tip-room", `${Math.max(0, innerWidth - x - 10)}px`);
        const left = Math.min(x, innerWidth - tipText.offsetWidth - 10);
        const above = left < x - 1;
        tip.dataset.edge = above ? "above" : "";
        tip.style.transform = `translate3d(${left}px, ${above ? box.top - 10 : box.top + box.height / 2}px, 0)`;
        tip.dataset.visible = "true";
        return;
      }
      // Anchor the annotation's star just off the rocket's right shoulder.
      // Open toward the island's own corner, flipping away from a screen edge.
      let side = target.dataset.tipSide ?? "ne";
      if (side.endsWith("e") && event.clientX > innerWidth - 300) side = `${side[0]}w`;
      else if (side.endsWith("w") && event.clientX < 300) side = `${side[0]}e`;
      if (side.startsWith("n") && event.clientY < 120) side = `s${side[1]}`;
      else if (side.startsWith("s") && event.clientY > innerHeight - 140) side = `n${side[1]}`;
      if (tip.dataset.side !== side) tip.dataset.side = side;
      const dx = side.endsWith("e") ? 26 : -26;
      const dy = side.startsWith("n") ? -14 : 18;
      tip.style.transform = `translate3d(${event.clientX + dx}px, ${event.clientY + dy}px, 0)`;
      tip.dataset.visible = "true";
    };
    stage.addEventListener("pointermove", moveTip);
    stage.addEventListener("pointerleave", hideTip);
    window.addEventListener("scroll", hideTip, { passive: true });
    const intents = ["wheel", "touchstart", "keydown"] as const;
    intents.forEach(type => window.addEventListener(type, warm, { passive: true, once: true }));
    sceneNav.addEventListener("focusin", warm);
    sceneNav.addEventListener("pointerenter", warm);
    // When a scroll gesture comes to rest mid-flight, glide on to the next
    // stop in the direction you were going, so the page never stops between
    // islands. A tiny accidental nudge returns to where you were. Only real
    // gestures settle; links, tabs, and hash jumps are left alone.
    // No gesture yet: page timers start at zero, so 0 would read as "just now".
    let intentAt = Number.NEGATIVE_INFINITY;
    const nativeScrollEnd = "onscrollend" in window;
    // On touch screens the finger drives the camera itself (onTouchMove
    // below): the page does not scroll natively over the islands. Native
    // scroll-snap left every hop to the browser's own deceleration, which
    // kept coasting for 400-500ms after the finger lifted. Off while zoomed,
    // so a magnified page still pans natively.
    const swipeOn = () => zoomProgress === null && touchScroll.matches;
    const syncSwipe = () => {
      if (swipeOn()) document.documentElement.dataset.islandSwipe = "true";
      else delete document.documentElement.dataset.islandSwipe;
    };
    syncSwipe();
    touchScroll.addEventListener("change", syncSwipe);
    // The position dots show while the page moves, and a moment after.
    let dotsTimer = 0;
    const showDots = () => {
      if (stage.dataset.dots !== "true") stage.dataset.dots = "true";
      window.clearTimeout(dotsTimer);
      dotsTimer = window.setTimeout(() => { delete stage.dataset.dots; }, 1400);
    };
    let touching = false;
    let settling = false;
    let settleTimer = 0;
    cancelSettle = () => { window.clearTimeout(settleTimer); intentAt = Number.NEGATIVE_INFINITY; };
    let settleRelease = 0;
    let scrollIdleTimer = 0;
    let direction = 1;
    let lastScrollY = window.scrollY;
    const place = () => (zoomProgress ?? clamp((window.scrollY - start) / travel)) * duration;
    const stopAt = (index: number) => stopProgress(index) * duration;
    const nearestStop = () => {
      const here = place();
      return scenes.reduce((best, _, index) => Math.abs(stopAt(index) - here) < Math.abs(stopAt(best) - here) ? index : best, 0);
    };
    const glideTo = (index: number) => {
      // The gesture is spent once its glide begins.
      intentAt = Number.NEGATIVE_INFINITY;
      settling = true;
      window.clearTimeout(settleRelease);
      settleRelease = window.setTimeout(() => { settling = false; }, 1000);
      jump(index);
    };
    const settle = () => {
      if (zoomProgress !== null || touching || stage.dataset.entering || document.querySelector("dialog[open]")) return;
      const here = place();
      const nearest = nearestStop();
      if (Math.abs(stopAt(nearest) - here) < 0.04) {
        if (Math.abs(stopAt(nearest) - here) > 0.002) glideTo(nearest);
        return;
      }
      const ahead = direction > 0
        ? scenes.findIndex((_, index) => stopAt(index) > here)
        : scenes.map((_, index) => index).reverse().find((index) => stopAt(index) < here) ?? 0;
      glideTo(ahead < 0 ? scenes.length - 1 : ahead);
    };
    const onGestureScroll = () => {
      if (zoomProgress !== null) return;
      if (!peeking) showDots();
      // Even a hold is still part of a scroll gesture. Keep optional model
      // decoding out of it, then let it resume once momentum is quiet.
      if (stage.dataset.scrolling !== "true") stage.dataset.scrolling = "true";
      window.clearTimeout(scrollIdleTimer);
      scrollIdleTimer = window.setTimeout(() => { delete stage.dataset.scrolling; }, 180);
      // The glide's own steps are not gestures and never set direction.
      if (glideFrame) { lastScrollY = window.scrollY; return; }
      if (window.scrollY !== lastScrollY) direction = window.scrollY > lastScrollY ? 1 : -1;
      lastScrollY = window.scrollY;
      if (settling || performance.now() - intentAt > 1200) return;
      // A gesture's own momentum keeps it alive, however long the fling
      // coasts. Never settle while the page is still moving: interrupting
      // native momentum with a scripted glide is what makes a phone feel laggy.
      intentAt = performance.now();
      window.clearTimeout(settleTimer);
      // Browsers with a real scrollend settle when the gesture (and any
      // native wheel animation or momentum) has truly finished; others wait
      // for the scroll to go quiet.
      if (nativeScrollEnd) return;
      settleTimer = window.setTimeout(settle, 150);
    };
    // A new wheel or touch takes over from any glide in progress.
    const dialogInput = (event?: Event) => !!document.querySelector("dialog[open]") || (event?.target instanceof Element && !!event.target.closest("dialog"));
    const markIntent = (event?: Event) => {
      if (dialogInput(event)) { cancelSettle(); return; }
      if (zoomProgress !== null) return;
      intentAt = performance.now(); settling = false; stopGlide();
      if (!stage.dataset.entering && document.documentElement.dataset.rocketTransition === "idle") {
        entryPending = false; window.clearTimeout(entryRecovery);
      }
    };
    const syncZoom = () => {
      cancelAnimationFrame(zoomRestoreFrame);
      zoomRestoreFrame = 0;
      if (pinching || (viewport?.scale ?? 1) > 1.01) {
        if (zoomProgress !== null) return;
        // If zoom interrupts a crossing, reveal its current island completely
        // instead of holding the dim, off-centre frame between two islands.
        zoomProgress = stopProgress(activeIndex >= 0 ? activeIndex : nearestStop());
        cancelSettle();
        stopGlide();
        cancelAnimationFrame(frame);
        frame = 0;
        settling = false;
        clearTimeout(settleRelease);
        clearTimeout(scrollIdleTimer);
        delete stage.dataset.scrolling;
        stage.dataset.zoomed = "true";
        syncSwipe();
        render(performance.now(), true);
      } else if (zoomProgress !== null) {
        // Wait for the browser's final viewport update, then restore the shot
        // before re-enabling swipes. No scroll writes while fingers pinch.
        zoomRestoreFrame = requestAnimationFrame(() => {
          zoomRestoreFrame = 0;
          if (pinching || (viewport?.scale ?? 1) > 1.01 || zoomProgress === null) return;
          measure();
          window.scrollTo({ top: Math.round(start + zoomProgress * travel), behavior: "instant" });
          cameraProgress = zoomProgress;
          lastScrollY = window.scrollY;
          zoomProgress = null;
          delete stage.dataset.zoomed;
          cancelSettle();
          syncSwipe();
          schedule();
        });
      }
    };
    // Swipes, in stop space: 0 is the opening view, 1 Work, and so on, the
    // same segment-plus-fraction position the touch camera renders.
    const stopSpace = () => {
      const progress = clamp((window.scrollY - start) / travel);
      const next = stops.findIndex((position) => position > progress);
      const segment = next < 0 ? stops.length - 2 : Math.max(0, next - 1);
      return segment + clamp((progress - stops[segment]) / (stops[segment + 1] - stops[segment]));
    };
    const showStopSpace = (value: number) => {
      const segment = Math.min(stops.length - 2, Math.max(0, Math.floor(value)));
      const progress = stops[segment] + (stops[segment + 1] - stops[segment]) * clamp(value - segment);
      window.scrollTo({ top: Math.round(start + progress * travel), behavior: "instant" });
      schedule();
    };
    // Half a screen of drag carries the camera one island, under the thumb
    // the whole way. Letting go after a tenth of the way (or any quick flick)
    // finishes the hop in a quarter second; less springs back. One island
    // per swipe. A swipe that interrupts a glide counts from where it was
    // headed, so quick repeated swipes keep going.
    const SWIPE_SPAN = .5, SWIPE_SLOP = 6, SWIPE_COMMIT = .1, SWIPE_FLING = .25;
    let swipe: { x: number; y: number; from: number; origin: number; chain: boolean; claimed: boolean; moved: boolean; pull: number; trail: [number, number][] } | null = null;
    const onTouchMove = (event: TouchEvent) => {
      if (!swipe) return;
      if (event.touches.length !== 1 || !swipeOn() || stage.dataset.entering) { swipe = null; return; }
      const y = event.touches[0].clientY;
      const dy = y - swipe.y;
      if (!swipe.claimed && swipe.chain) {
        // From an island's pull chain, pulling down and swaying sideways are
        // the chain's; only a clear push up the screen pages on. A push up
        // never toggles the light (the chain only arms on a downward pull).
        const dx = event.touches[0].clientX - swipe.x;
        if (dy > 0 || Math.abs(dx) > Math.abs(dy)) { swipe = null; return; }
        if (-dy <= SWIPE_SLOP) return;
      }
      if (!swipe.claimed) {
        // Pull-to-refresh above the opening view and the rubber band past the
        // closing one stay the browser's.
        const last = scenes.length - 1;
        if ((dy > 0 && swipe.from < .001) || (dy < 0 && swipe.from > last - .001)) { swipe = null; return; }
        swipe.claimed = true;
      }
      if (event.cancelable) event.preventDefault();
      swipe.trail.push([event.timeStamp, y]);
      while (swipe.trail.length > 2 && event.timeStamp - swipe.trail[0][0] > 100) swipe.trail.shift();
      if (!swipe.moved && Math.abs(dy) <= SWIPE_SLOP) return;
      swipe.moved = true;
      // Forward (up the screen) is positive, in islands.
      swipe.pull = -(dy - Math.sign(dy) * SWIPE_SLOP) / (SWIPE_SPAN * window.innerHeight);
      const last = scenes.length - 1;
      showStopSpace(Math.min(swipe.origin + 1, last, Math.max(swipe.origin - 1, 0, swipe.from + swipe.pull)));
    };
    const releaseSwipe = (gesture: NonNullable<typeof swipe>, at: number) => {
      const [t0, y0] = gesture.trail[0];
      const [t1, y1] = gesture.trail[gesture.trail.length - 1];
      // Forward is up the screen. A finger held still before lifting has no fling.
      const velocity = t1 > t0 && at - t1 < 100 ? (y0 - y1) / (t1 - t0) : 0;
      // Judged by the finger's own travel, not the camera's offset from the
      // stop: a swipe that catches a glide short of its island still counts.
      const { pull } = gesture;
      const step = Math.abs(velocity) > SWIPE_FLING
        ? (Math.sign(velocity) !== Math.sign(pull) ? 0 : Math.sign(velocity))
        : Math.abs(pull) > SWIPE_COMMIT ? Math.sign(pull) : 0;
      glideTo(Math.min(scenes.length - 1, Math.max(0, gesture.origin + step)));
    };
    const onTouchStart = (event: TouchEvent) => {
      if (dialogInput(event)) { swipe = null; cancelSettle(); return; }
      touching = true;
      if (event.touches.length > 1) pinching = true;
      syncZoom();
      const heading = glideFrame ? glideTarget : -1;
      markIntent();
      const y = event.touches[0]?.clientY;
      if (event.touches.length !== 1 || typeof y !== "number" || !swipeOn() || stage.dataset.entering) { swipe = null; return; }
      // A finger on an island's pull chain may be pulling it: onTouchMove
      // waits to see which way it goes before paging.
      const chain = event.target instanceof Element && Boolean(event.target.closest("[data-island-control]"));
      const from = stopSpace();
      swipe = { x: event.touches[0].clientX, y, from, origin: heading >= 0 ? heading : Math.round(from), chain, claimed: false, moved: false, pull: 0, trail: [[event.timeStamp, y]] };
    };
    const onTouchEnd = (event: TouchEvent) => {
      touching = event.touches.length > 0;
      if (dialogInput(event)) { swipe = null; cancelSettle(); return; }
      if (zoomProgress !== null || pinching) {
        // Keep the gesture owned by zoom even if one finger lifts first.
        if (!touching) pinching = false;
        syncZoom();
        return;
      }
      if (touching) return;
      const gesture = swipe;
      swipe = null;
      if (gesture?.moved) {
        window.clearTimeout(settleTimer);
        releaseSwipe(gesture, event.timeStamp);
        return;
      }
      markIntent();
      // A tap or a drag released at rest produces no scrollend. Check once it
      // is clear; any momentum that follows cancels this and settles at its end.
      window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(settle, 150);
    };
    // Each glide step ends a tiny native scroll; only the glide's own finish
    // (or a gesture's real end) releases the settle lock.
    const onScrollEnd = () => {
      if (zoomProgress !== null) return;
      if (glideFrame) return;
      window.clearTimeout(settleRelease);
      settling = false;
      if (nativeScrollEnd && !touching && performance.now() - intentAt < 1200) {
        window.clearTimeout(settleTimer);
        settle();
      }
    };
    // Keys move exactly one stop at a time.
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { entryPending = false; window.clearTimeout(entryRecovery); schedule(); }
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || stage.dataset.entering || zoomProgress !== null) return;
      const target0 = event.target as Element | null;
      if (target0?.closest("input, textarea, select, [contenteditable], dialog")) return;
      // Space still presses a focused button or link.
      if (event.key === " " && target0?.closest("button, a")) return;
      const current = nearestStop();
      const forward = event.key === "ArrowDown" || event.key === "PageDown" || (event.key === " " && !event.shiftKey);
      const backward = event.key === "ArrowUp" || event.key === "PageUp" || (event.key === " " && event.shiftKey);
      const target = forward ? Math.min(current + 1, scenes.length - 1)
        : backward ? Math.max(current - 1, 0)
        : event.key === "Home" ? 0 : event.key === "End" ? scenes.length - 1 : -1;
      if (target < 0) return;
      event.preventDefault();
      glideTo(target);
    };
    viewport?.addEventListener("resize", syncZoom);
    syncZoom();
    window.addEventListener("wheel", markIntent, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", onTouchEnd, { passive: true });
    window.addEventListener("scroll", onGestureScroll, { passive: true });
    window.addEventListener("scrollend", onScrollEnd);
    window.addEventListener("keydown", onKey);
    // Phones: while the opening view sits idle, drift the camera a little
    // toward Work and settle back, so the page shows that it moves. Many
    // visitors never guess they can swipe, so it starts soon and repeats a
    // few times. A touch only pauses it (tapping the name is not swiping);
    // it stops for the visit once they have actually moved the page.
    const PEEK_FIRST = 1800, PEEK_AGAIN = 4200, PEEK_MAX = 3;
    let peekTimer = 0;
    let peekFrame = 0;
    let peeks = 0;
    const peekSeen = () => { try { return sessionStorage.getItem("islands-peek") === "1"; } catch { return false; } };
    const peekDone = () => peeks >= PEEK_MAX || !!stage.dataset.explored || peekSeen();
    const schedulePeek = (delay: number) => {
      window.clearTimeout(peekTimer);
      if (touchScroll.matches && !motion.matches && !peekDone()) peekTimer = window.setTimeout(peek, delay);
    };
    const stopPeek = () => {
      window.clearTimeout(peekTimer);
      if (peekFrame) { cancelAnimationFrame(peekFrame); peekFrame = 0; }
      if (peeking) { peeking = false; delete stage.dataset.peeking; }
    };
    const onPeekIntent = () => {
      stopPeek();
      schedulePeek(PEEK_AGAIN);
    };
    function peek() {
      if (peekDone()) return;
      // Not now (zoomed, flying in, mid-glide or away from the top): try later.
      if (zoomProgress !== null || activeIndex !== 0 || stage.dataset.entering || glideFrame || window.scrollY - start > 2) { schedulePeek(PEEK_AGAIN); return; }
      peeks += 1;
      // Far enough that Work starts to come forward, well short of a stop.
      const depth = travel * (0.46 / duration);
      const out = 750, hold = 220, back = 850, began = performance.now();
      peeking = true;
      stage.dataset.peeking = "true";
      const step = (now: number) => {
        const t = now - began;
        const k = t < out ? 1 - Math.pow(1 - t / out, 3)
          : t < out + hold ? 1
          : t < out + hold + back ? 1 - ease((t - out - hold) / back) : 0;
        window.scrollTo({ top: start + depth * k, behavior: "instant" });
        if (t < out + hold + back) peekFrame = requestAnimationFrame(step);
        else { peekFrame = 0; peeking = false; delete stage.dataset.peeking; schedulePeek(PEEK_AGAIN); }
      };
      peekFrame = requestAnimationFrame(step);
    }
    const peekIntents = ["touchstart", "wheel", "keydown", "pointerdown"] as const;
    peekIntents.forEach(type => window.addEventListener(type, onPeekIntent, { passive: true, capture: true }));
    schedulePeek(PEEK_FIRST);
    // Phones: the first time each island comes to rest, it swells gently
    // (tap-hint in IslandHome.module.css) to show it can be tapped. Once that
    // has played through, the island only floats for the rest of the visit.
    const hintKey = (scene: HTMLElement) => `islands-hint-${scene.id}`;
    scenes.forEach(scene => {
      try { if (sessionStorage.getItem(hintKey(scene)) === "1") scene.dataset.hinted = "true"; } catch { /* Storage blocked: the hint may repeat. */ }
    });
    const onHintEnd = (event: AnimationEvent) => {
      // CSS Modules prefix the keyframes' name, so match on its stem.
      const scene = event.animationName.includes("tap-hint") ? (event.target as HTMLElement).closest<HTMLElement>("[data-island-scene]") : null;
      if (!scene) return;
      scene.dataset.hinted = "true";
      try { sessionStorage.setItem(hintKey(scene), "1"); } catch { /* Private mode: the hint may repeat. */ }
    };
    stage.addEventListener("animationend", onHintEnd);
    setReady(true);

    return () => {
      stopPeek();
      viewport?.removeEventListener("resize", syncZoom);
      cancelAnimationFrame(zoomRestoreFrame);
      delete stage.dataset.zoomed;
      peekIntents.forEach(type => window.removeEventListener(type, onPeekIntent, { capture: true }));
      delete document.documentElement.dataset.islandsQuiet;
      delete document.documentElement.dataset.islandSwipe;
      touchScroll.removeEventListener("change", syncSwipe);
      window.removeEventListener("touchmove", onTouchMove);
      window.clearTimeout(dotsTimer);
      history.scrollRestoration = previousRestoration;
      window.removeEventListener("wheel", markIntent);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchEnd);
      window.removeEventListener("scroll", onGestureScroll);
      window.removeEventListener("scrollend", onScrollEnd);
      window.removeEventListener("keydown", onKey);
      window.clearTimeout(settleTimer);
      window.clearTimeout(settleRelease);
      window.clearTimeout(scrollIdleTimer);
      delete stage.dataset.scrolling;
      stopGlide();
      intents.forEach(type => window.removeEventListener(type, warm));
      sceneNav.removeEventListener("focusin", warm);
      sceneNav.removeEventListener("pointerenter", warm);
      stage.removeEventListener("animationend", onHintEnd);
      observer.disconnect();
      readerWatch.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", measure);
      window.removeEventListener("pageshow", measure);
      window.clearTimeout(flightTimer);
      flightAbort.abort();
      flightWorld?.dispose();
      window.removeEventListener(CITY_TIME_EVENT, retime);
      window.removeEventListener("hashchange", followHash);
      window.removeEventListener("popstate", followHash);
      motion.removeEventListener("change", onMotionChange);
      next.removeEventListener("click", advance);
      window.removeEventListener("click", enterFromHeading, true);
      stage.removeEventListener("island-entry-cancel", cancelEntry);
      ["pointerover", "pointerout", "focusin", "focusout"].forEach(type => stage.removeEventListener(type, engage));
      stage.removeEventListener("pointermove", moveTip);
      stage.removeEventListener("pointerleave", hideTip);
      window.removeEventListener("scroll", hideTip);
      window.cancelAnimationFrame(frame);
      comet.dispose();
      window.clearTimeout(entryRecovery);
      jumpRef.current = () => {};
    };
  }, [worlds]);

  return (
    <main ref={trackRef} id="islands" tabIndex={-1} className={styles.track} data-scene={worlds[0].id} aria-label="Three islands: work, writing, and projects">
      <div className={styles.stage} data-island-stage data-travelling="false" data-engaged="false" data-warm="false">
        <GalaxyBackground />
        <JourneyStars />
        <div className={styles.vignette} aria-hidden="true" />
        <canvas className={styles.flightCanvas} data-flight-canvas aria-hidden="true" />
        <span className={styles.islandTip} data-island-tip aria-hidden="true">
          <span className={styles.tipStar} />
          <span className={styles.tipLeader} />
          <span className={styles.tipText} data-tip-text />
        </span>
        {children}
        <div className={styles.controls}>
          <button type="button" className={styles.scrollHint} disabled={!ready} data-next-scene aria-label={`Scroll down to the ${worlds[1].title} island`}>
            <span className={styles.scrollArrow} aria-hidden="true"><svg viewBox="0 0 20 28" fill="none"><path d="M10 3v20m-6-6 6 6 6-6" /></svg></span>
            <span data-next-label>scroll down</span>
            <span className={styles.scrollArrow} aria-hidden="true"><svg viewBox="0 0 20 28" fill="none"><path d="M10 3v20m-6-6 6 6 6-6" /></svg></span>
          </button>
          <nav className={styles.chapters} aria-label="Island scenes" data-scene-nav>
            <svg className={styles.cometLight} data-comet-light viewBox="0 0 480 60" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <linearGradient id={`${lightId}-path`} x1="0" x2="1">
                  <stop offset="0" stopColor="#a8cfff" stopOpacity="0" />
                  <stop offset=".2" stopColor="#a8cfff" stopOpacity=".16" />
                  <stop offset=".5" stopColor="#d8e9ff" stopOpacity=".22" />
                  <stop offset=".8" stopColor="#a8cfff" stopOpacity=".16" />
                  <stop offset="1" stopColor="#a8cfff" stopOpacity="0" />
                </linearGradient>
                <linearGradient id={`${lightId}-tail`} data-comet-gradient gradientUnits="userSpaceOnUse" x1="0" x2="84">
                  <stop offset="0" stopColor="#719dce" stopOpacity="0" />
                  <stop offset=".3" stopColor="#91bbee" stopOpacity=".18" />
                  <stop offset=".72" stopColor="#bce2ff" stopOpacity=".75" />
                  <stop offset="1" stopColor="#fff5db" />
                </linearGradient>
              </defs>
              <path data-comet-path d="M0 46Q240 28 480 46" fill="none" stroke={`url(#${lightId}-path)`} strokeWidth=".8" />
              <g className={styles.cometWake}>
                <path data-comet-tail className={styles.cometBloom} fill={`url(#${lightId}-tail)`} />
                <path data-comet-tail fill={`url(#${lightId}-tail)`} />
              </g>
            </svg>
            <span className={styles.trackEnd} data-track-end="start" aria-hidden="true" />
            {worlds.map((world, index) => world.title ? (
              <button
                type="button"
                key={world.id}
                data-scene-button
                disabled={!ready}
                data-scene-index={index}
                aria-label={`Show ${world.title} island`}
                onClick={() => jumpRef.current(index)}
              >
                <span className={styles.chapterStar} data-scene-stop aria-hidden="true" />
                <span className={styles.chapterLabel}>{world.title}</span>
              </button>
            ) : null)}
            <span className={styles.trackEnd} data-track-end="end" aria-hidden="true" />
            <span className={styles.shootingStar} data-scene-comet aria-hidden="true">
              <span className={styles.cometHead} />
            </span>
          </nav>
        </div>
        {/* Phones: where you are among the stops, shown while the page moves. */}
        <div className={styles.dots} aria-hidden="true">
          {worlds.map((world) => <span key={world.id} data-scene-dot />)}
        </div>
      </div>
    </main>
  );
}
