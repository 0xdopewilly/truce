"use client";
import { useEffect } from "react";
import { followShots, goShot } from "@/lib/stage/store";
import { SHOTS, sampleTrack, type Shot, type ShotName } from "@/lib/stage/shots";

/**
 * Turns the page's [data-shot] sections into a camera track: as a section's middle crosses the middle of the
 * viewport, the stadium arrives at that section's shot. Between sections the camera blends.
 */
export default function ShotTrack({ leave = "hero" }: { leave?: ShotName }) {
  useEffect(() => {
    let keys: { at: number; shot: Shot }[] = [{ at: 0, shot: SHOTS.hero }];
    const measure = () => {
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      keys = [...document.querySelectorAll<HTMLElement>("[data-shot]")]
        .map((el) => {
          const r = el.getBoundingClientRect();
          const top = r.top + window.scrollY;
          const anchor = el.dataset.anchor === "top" ? top : top + r.height / 2 - window.innerHeight / 2;
          return { at: Math.min(1, Math.max(0, anchor / max)), shot: SHOTS[el.dataset.shot as ShotName] ?? SHOTS.hero };
        })
        .sort((a, b) => a.at - b.at);
      if (!keys.length) keys = [{ at: 0, shot: SHOTS.hero }];
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(document.body);
    followShots(() => {
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      return sampleTrack(keys, window.scrollY / max);
    });
    return () => { ro.disconnect(); goShot(leave); };
  }, [leave]);
  return null;
}
