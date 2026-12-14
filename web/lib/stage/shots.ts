// Camera "shots" for the stadium. Every page and every scroll beat is one of these; the stage eases between them
// with damping, so a route change or a scroll reads as a single continuous camera move.

export type V3 = [number, number, number];

export type Shot = {
  cam: V3;
  look: V3;
  fov: number;
  /** where the spotlight lands on the crowd, its radius and its strength */
  beam: [x: number, z: number, r: number, k: number];
  /** how much the beam reveals the winners it touches (0..1) */
  reveal: number;
  /** winners lit everywhere (0..1) */
  win: number;
  /** entries that weren't drawn fade back down (0..1) */
  lose: number;
  /** "your" light: 0 off, 1 on and breathing */
  you: number;
  /** the foil ticket in front of the camera (0..1) */
  ticket: number;
  /** overall house brightness */
  house: number;
};

// "your" light sits on the floor, a little left of the stage axis, so the camera can find it
export const YOU: V3 = [9.5, 1.35, 13];

const base: Shot = {
  cam: [6, 13, -24], look: [6, 9, 40], fov: 54,
  beam: [16, 40, 10, 1], reveal: 1, win: 0, lose: 0, you: 0, ticket: 0, house: 1,
};

export const SHOTS = {
  hero: base,
  // dive into the crowd and find your light
  enter: { ...base, cam: [5.5, 5.2, 3.5], look: [YOU[0] + 0.6, 2.2, YOU[2] + 6], fov: 46, beam: [22, 34, 8, 0.55], reveal: 0.2, you: 1, house: 0.85 },
  // high, wide: the whole bowl while the beam hunts
  draw: { ...base, cam: [6, 46, -34], look: [6, 0, 22], fov: 50, beam: [-6, 26, 9, 1.15], reveal: 1, win: 0.2, you: 0.6, house: 0.9 },
  drawB: { ...base, cam: [-10, 42, -30], look: [6, 0, 22], fov: 50, beam: [18, 12, 9, 1.15], reveal: 1, win: 0.5, you: 0.6, house: 0.9 },
  // back down to you: your light went vermillion and the ticket rises out of it
  win: { ...base, cam: [6.2, 4.4, 5.2], look: [YOU[0] + 0.3, 3.2, YOU[2] + 4], fov: 44, beam: [YOU[0], YOU[2], 6, 0.9], reveal: 1, win: 0.8, you: 1, ticket: 1, house: 0.55 },
  // everyone else: their lights go home
  lose: { ...base, cam: [26, 20, -18], look: [4, 4, 26], fov: 50, beam: [16, 40, 10, 0.5], reveal: 0.3, win: 0.35, lose: 0, you: 0, house: 1 },
  // quiet establishing shot for content-heavy sections
  calm: { ...base, cam: [-4, 30, -40], look: [8, 6, 30], fov: 48, beam: [10, 30, 10, 0.45], reveal: 0.5, win: 0.3, house: 0.55 },
  // ballot page: closer, lower, beam waiting
  ballot: { ...base, cam: [-2, 9, -14], look: [10, 5, 36], fov: 50, beam: [20, 36, 9, 0.8], reveal: 0.4, house: 0.85 },
  locked: { ...base, cam: [5.5, 5.2, 3.5], look: [YOU[0] + 0.6, 2.2, YOU[2] + 6], fov: 46, beam: [22, 34, 8, 0.4], reveal: 0, you: 1, house: 0.7 },
  ticket: { ...base, cam: [6.2, 4.4, 5.2], look: [YOU[0] + 0.3, 3.2, YOU[2] + 4], fov: 44, beam: [YOU[0], YOU[2], 6, 0.9], reveal: 1, win: 1, you: 1, ticket: 1, house: 0.55 },
  // nav menu open: tilt up to the roof, house lights down
  menu: { ...base, cam: [6, 8, -20], look: [6, 30, 40], fov: 60, beam: [16, 40, 10, 0.35], reveal: 0.3, house: 0.35 },
} satisfies Record<string, Shot>;

export type ShotName = keyof typeof SHOTS;

/** blend two shots (t 0..1) */
export function mixShot(a: Shot, b: Shot, t: number): Shot {
  const l = (x: number, y: number) => x + (y - x) * t;
  const l3 = (x: V3, y: V3): V3 => [l(x[0], y[0]), l(x[1], y[1]), l(x[2], y[2])];
  return {
    cam: l3(a.cam, b.cam), look: l3(a.look, b.look), fov: l(a.fov, b.fov),
    beam: [l(a.beam[0], b.beam[0]), l(a.beam[1], b.beam[1]), l(a.beam[2], b.beam[2]), l(a.beam[3], b.beam[3])],
    reveal: l(a.reveal, b.reveal), win: l(a.win, b.win), lose: l(a.lose, b.lose), you: l(a.you, b.you),
    ticket: l(a.ticket, b.ticket), house: l(a.house, b.house),
  };
}

/** sample a keyframe track at progress p (0..1); keys must be sorted by `at` */
export function sampleTrack(track: { at: number; shot: Shot }[], p: number): Shot {
  if (p <= track[0].at) return track[0].shot;
  for (let i = 1; i < track.length; i++) {
    const a = track[i - 1], b = track[i];
    if (p <= b.at) {
      const t = (p - a.at) / (b.at - a.at || 1);
      const e = t * t * (3 - 2 * t); // smoothstep between beats
      return mixShot(a.shot, b.shot, e);
    }
  }
  return track[track.length - 1].shot;
}
