"use client";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { GhostFibersProps } from "@/components/GhostFibers";

const GhostFibers = dynamic(() => import("@/components/GhostFibers"), {
  ssr: false,
});

// The canvas cannot read CSS variables, so these repeat the emerald 500, 200
// and 700 tokens from style.css.
const look: GhostFibersProps = {
  glowColor: "#50C878",
  lineColor: "#B9EBCC",
  secondaryColor: "#288749",
  fiberStyle: "dots",
  gradient: "depth",
  hoverEffect: "focus",
  twist: 1.2,
  depthOfField: 0.85,
  waves: 1,
  volume: 0.7,
  spread: 1,
  scale: 1,
  rotation: 18,
  perspective: 0.65,
  density: 1,
  thickness: 1,
  tips: 0,
  foldGlow: 1,
  flow: 0.4,
  rollSpeed: 0.15,
  focusDepth: 0,
  glow: 0.8,
  brightness: 1,
  vignette: 0.3,
  grain: 0.06,
  mouseStrength: 1,
  intro: true,
  lightMode: false,
};
const desktop: GhostFibersProps = {
  layers: 3,
  threads: 72,
  particles: 0.5,
  sparkle: 0.5,
  speed: 0.5,
  mouseInteraction: true,
  pulseOnClick: true,
};
const mobile: GhostFibersProps = {
  layers: 2,
  threads: 30,
  particles: 0.15,
  sparkle: 0.15,
  speed: 0.35,
  mouseInteraction: false,
  pulseOnClick: false,
};

const smallScreen = "(max-width: 767px), (pointer: coarse)";
function watchScreen(change: () => void) {
  const query = matchMedia(smallScreen);
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
}

function watchVisibility(change: () => void) {
  document.addEventListener("visibilitychange", change);
  return () => document.removeEventListener("visibilitychange", change);
}

let webgl: boolean | undefined;
function hasWebGL() {
  if (webgl === undefined) {
    const gl = document.createElement("canvas").getContext("webgl2");
    webgl = !!gl;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  }
  return webgl;
}

/** Times frames for a second or two, then stops. Skips gaps from a hidden tab. */
function sampleFrames(done: (median: number) => void) {
  const gaps: number[] = [];
  let last = 0;
  let total = 0;
  let frame = requestAnimationFrame(function tick(now) {
    if (last && now - last < 2000) {
      gaps.push(now - last);
      total += now - last;
    }
    last = now;
    if (gaps.length < 5 || (gaps.length < 60 && total < 2000))
      frame = requestAnimationFrame(tick);
    else done(gaps.sort((a, b) => a - b)[gaps.length >> 1]);
  });
  return () => cancelAnimationFrame(frame);
}

/** 0 is the full animation, 1 is lighter and 2 is a still frame. */
function useQuality() {
  const [level, set] = useState(0);
  useEffect(() => {
    if (level === 2) return;
    let stop = () => {};
    // Waits briefly for initial load before judging frame speed.
    const timer = setTimeout(() => {
      stop = sampleFrames((median) => {
        if (median > (level ? 50 : 24)) set(level + 1);
      });
    }, 1500);
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [level]);
  return level;
}

function Fibers() {
  const box = useRef<HTMLDivElement>(null);
  const [attempt, retry] = useState(0);
  const level = useQuality();
  const small = useSyncExternalStore(
    watchScreen,
    () => matchMedia(smallScreen).matches,
  );
  const hidden = useSyncExternalStore(
    watchVisibility,
    () => document.hidden,
    () => false,
  );
  // A driver reset blanks the canvas for good, so start again on a new one.
  useEffect(() => {
    const node = box.current;
    let timer: ReturnType<typeof setTimeout>;
    const lost = () => {
      timer = setTimeout(() => retry((n) => Math.min(n + 1, 3)), 1000);
    };
    node?.addEventListener("webglcontextlost", lost, true);
    return () => {
      clearTimeout(timer);
      node?.removeEventListener("webglcontextlost", lost, true);
    };
  }, []);
  if (!hasWebGL()) return <div className="ghost-still" />;
  const { layers, threads, particles, sparkle } = mobile;
  return (
    <div ref={box} className="ghost-canvas">
      <GhostFibers
        key={attempt}
        {...look}
        {...(small ? mobile : desktop)}
        {...(level ? { layers, threads, particles, sparkle } : {})}
        {...(level === 2 ? { mouseInteraction: false } : {})}
        paused={level === 2 || hidden}
        dpr={Math.min(devicePixelRatio, level ? 1 : 1.25)}
      />
    </div>
  );
}

const never = () => () => {};
/** The one animated background. Mount it in the root layout and nowhere else. */
export default function GlobalGhostFibers() {
  const client = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  return (
    <div className="ghost-background" aria-hidden>
      {client && <Fibers />}
    </div>
  );
}
