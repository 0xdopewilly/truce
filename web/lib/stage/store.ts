import type { Stage } from "./engine";
import { SHOTS, type Shot, type ShotName } from "./shots";

// One stage for the whole app. Pages ask for shots; the stage may not exist yet on first paint, so the last
// request is kept and applied when it mounts.
let stage: Stage | null = null;
type Req = { kind: "go"; shot: Shot; rate?: number } | { kind: "follow"; fn: () => Shot; rate?: number };
let pending: Req | null = { kind: "go", shot: SHOTS.hero };
const listeners = new Set<(s: Stage | null) => void>();

export function attachStage(s: Stage | null) {
  stage = s;
  if (s && pending) {
    if (pending.kind === "go") s.go(pending.shot, pending.rate); else s.follow(pending.fn, pending.rate);
  }
  listeners.forEach((l) => l(s));
}
export function getStage() { return stage; }
export function onStage(fn: (s: Stage | null) => void) { listeners.add(fn); fn(stage); return () => { listeners.delete(fn); }; }

export function goShot(name: ShotName | Shot, rate?: number) {
  const shot = typeof name === "string" ? SHOTS[name] : name;
  pending = { kind: "go", shot, rate };
  stage?.go(shot, rate);
}
export function followShots(fn: () => Shot, rate?: number) {
  pending = { kind: "follow", fn, rate };
  stage?.follow(fn, rate);
}

// the menu borrows the camera and gives it back
let saved: Req | null = null;
export function borrowShot(name: ShotName) {
  saved = pending;
  const shot = SHOTS[name];
  stage?.go(shot, 2.6);
}
export function returnShot() {
  const back = saved ?? pending;
  saved = null;
  if (!back || !stage) return;
  if (back.kind === "go") stage.go(back.shot, 2.6); else stage.follow(back.fn, back.rate);
}
export function pullBeam(p: { x: number; y: number } | null) { stage?.pullBeam(p); }
