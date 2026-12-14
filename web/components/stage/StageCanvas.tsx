"use client";
import { useEffect, useRef } from "react";
import { attachStage } from "@/lib/stage/store";

export default function StageCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    let disposed = false;
    let stage: import("@/lib/stage/engine").Stage | null = null;
    import("@/lib/stage/engine").then(({ Stage }) => {
      if (disposed) return;
      const lite = window.innerWidth < 760 || (navigator.hardwareConcurrency ?? 8) <= 4;
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      try {
        stage = new Stage(canvas, { lite, reducedMotion });
        attachStage(stage);
        requestAnimationFrame(() => canvas.classList.add("is-on"));
      } catch {
        canvas.classList.add("is-off"); // no WebGL: the page still works over the dark background
      }
    });
    return () => { disposed = true; attachStage(null); stage?.dispose(); };
  }, []);
  return <canvas ref={ref} className="stage-canvas" aria-hidden="true" />;
}
