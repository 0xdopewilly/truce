import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { SHOTS, YOU, type Shot } from "./shots";
import { buildTicket, type TicketInfo } from "./ticket";

const BEAM_TOP = new THREE.Vector3(-14, 60, 16);
const VERMILLION = new THREE.Color("#ff4a1c");

type Opts = { lite: boolean; reducedMotion: boolean };

/** A damped copy of a Shot that eases toward its target every frame. */
class Live {
  cam = new THREE.Vector3(...SHOTS.hero.cam);
  look = new THREE.Vector3(...SHOTS.hero.look);
  fov = SHOTS.hero.fov;
  beam = new THREE.Vector4(...SHOTS.hero.beam);
  v = { reveal: 1, win: 0, lose: 0, you: 0, ticket: 0, house: 0 }; // house starts dark: the lights come up on load
  step(t: Shot, dt: number, rate: number) {
    const k = 1 - Math.exp(-rate * dt);
    const k2 = 1 - Math.exp(-rate * 1.4 * dt);
    this.cam.lerp(new THREE.Vector3(...t.cam), k);
    this.look.lerp(new THREE.Vector3(...t.look), k);
    this.fov += (t.fov - this.fov) * k;
    this.beam.lerp(new THREE.Vector4(...t.beam), k2);
    for (const key of Object.keys(this.v) as (keyof Live["v"])[]) this.v[key] += (t[key] - this.v[key]) * k2;
  }
  snap(t: Shot) {
    this.cam.set(...t.cam); this.look.set(...t.look); this.fov = t.fov; this.beam.set(...t.beam);
    for (const key of Object.keys(this.v) as (keyof Live["v"])[]) this.v[key] = t[key];
  }
}

export class Stage {
  private r: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  /** the ticket renders in its own pass after bloom, so the glow of the crowd never fogs it */
  private tScene = new THREE.Scene();
  private tCam = new THREE.PerspectiveCamera(54, 1, 0.1, 100);
  private bloom: UnrealBloomPass;
  private crowd!: THREE.ShaderMaterial;
  private dust!: THREE.ShaderMaterial;
  private beamGroup = new THREE.Group();
  private beamMat!: THREE.ShaderMaterial;
  private you!: THREE.ShaderMaterial;
  private ripple!: THREE.ShaderMaterial;
  private ticket: Awaited<ReturnType<typeof buildTicket>> | null = null;
  private live = new Live();
  private target: Shot = SHOTS.hero;
  private trackFn: (() => Shot) | null = null;
  private rate = 2.2;
  private raf = 0;
  private last = performance.now();
  private t0 = performance.now();
  private pointer = new THREE.Vector2();
  private pointerLive = new THREE.Vector2();
  private running = false;
  private disposed = false;
  private opts: Opts;
  private ticketTilt = new THREE.Vector2();
  /** a UI element can pull the spotlight toward a point on screen (0..1, 0..1); null hands it back to the shot */
  private beamPull: THREE.Vector2 | null = null;
  private beamPullK = 0;
  private beamPullLive = new THREE.Vector2(0.5, 0.5);

  constructor(private canvas: HTMLCanvasElement, opts: Opts) {
    this.opts = opts;
    this.r = new THREE.WebGLRenderer({ canvas, antialias: !opts.lite, powerPreference: "high-performance", alpha: false });
    this.r.setPixelRatio(Math.min(window.devicePixelRatio, opts.lite ? 1 : 1.5));
    this.r.toneMapping = THREE.ACESFilmicToneMapping;
    this.r.toneMappingExposure = 1.0;
    this.r.outputColorSpace = THREE.SRGBColorSpace;
    this.scene.background = new THREE.Color("#060709");
    this.cam = new THREE.PerspectiveCamera(54, 1, 0.1, 2000);
    this.scene.add(this.cam);
    this.buildCrowd();
    this.buildTruss();
    this.buildBeam();
    this.buildYou();
    this.composer = new EffectComposer(this.r);
    this.composer.addPass(new RenderPass(this.scene, this.cam));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.5, 0.18);
    this.composer.addPass(this.bloom);
    const tp = new RenderPass(this.tScene, this.tCam);
    tp.clear = false; tp.clearDepth = true;
    this.composer.addPass(tp);
    this.composer.addPass(new OutputPass());
    this.tScene.add(this.tCam);
    this.resize();
    window.addEventListener("resize", this.resize);
    window.addEventListener("pointermove", this.onPointer, { passive: true });
    document.addEventListener("visibilitychange", this.onVis);
    buildTicket(this.r).then((t) => {
      if (this.disposed) { t.dispose(); return; }
      this.ticket = t;
      this.tCam.add(t.group);
    });
    this.start();
  }

  // ---------------------------------------------------------------- public API
  /** ease to a named shot (route changes, UI states) */
  go(shot: Shot, rate = 2.2) { this.trackFn = null; this.target = shot; this.rate = rate; }
  /** follow a scroll-driven track; fn is called every frame */
  follow(fn: () => Shot, rate = 3.2) { this.trackFn = fn; this.rate = rate; }
  /** jump without easing (first paint, reduced motion) */
  snap(shot: Shot) { this.trackFn = null; this.target = shot; this.live.snap(shot); }
  setTicket(info: Partial<TicketInfo>) { this.ticket?.redraw(info); }
  pullBeam(p: { x: number; y: number } | null) { this.beamPull = p ? new THREE.Vector2(p.x, p.y) : null; }
  /** where a world point lands on screen, for DOM elements that hang off the scene */
  project(p: THREE.Vector3Tuple) {
    const v = new THREE.Vector3(...p).project(this.cam);
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
  }
  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.resize);
    window.removeEventListener("pointermove", this.onPointer);
    document.removeEventListener("visibilitychange", this.onVis);
    this.ticket?.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose?.();
    });
    this.composer.dispose();
    this.r.dispose();
  }

  // ---------------------------------------------------------------- loop
  private start() { if (this.running) return; this.running = true; this.last = performance.now(); this.raf = requestAnimationFrame(this.frame); }
  private stop() { this.running = false; cancelAnimationFrame(this.raf); }
  private onVis = () => (document.hidden ? this.stop() : this.start());
  private onPointer = (e: PointerEvent) => {
    this.pointer.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
  };
  private resize = () => {
    const w = window.innerWidth, h = window.innerHeight;
    this.r.setSize(w, h, false);
    this.composer.setSize(w, h);
    const pr = this.r.getPixelRatio();
    this.bloom.setSize((w * pr) / 2, (h * pr) / 2);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
    this.tCam.aspect = w / h;
    const scale = h * pr * 0.0105;
    this.crowd.uniforms.uScale.value = scale;
    this.dust.uniforms.uScale.value = scale;
    this.you.uniforms.uScale.value = scale;
    this.crowd.uniforms.uMax.value = 26 * pr;
  };

  private frame = (now: number) => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const time = (now - this.t0) / 1000;
    const target = this.trackFn ? this.trackFn() : this.target;
    if (this.opts.reducedMotion) this.live.snap(target); else this.live.step(target, dt, this.rate);
    const L = this.live;

    // camera, with a slow handheld drift and a little pointer parallax
    this.pointerLive.lerp(this.pointer, 1 - Math.exp(-3 * dt));
    const drift = this.opts.reducedMotion ? 0 : 1;
    this.cam.position.set(
      L.cam.x + (Math.sin(time * 0.11) * 0.7 + this.pointerLive.x * 0.9) * drift,
      L.cam.y + (Math.sin(time * 0.17) * 0.35 - this.pointerLive.y * 0.45) * drift,
      L.cam.z,
    );
    this.cam.lookAt(L.look);
    if (Math.abs(this.cam.fov - L.fov) > 0.01) { this.cam.fov = L.fov; this.cam.updateProjectionMatrix(); }

    // a hovered nav item can drag the spotlight: find where that screen point meets the floor and aim there
    this.beamPullK += ((this.beamPull ? 1 : 0) - this.beamPullK) * (1 - Math.exp(-5 * dt));
    if (this.beamPull) this.beamPullLive.lerp(this.beamPull, 1 - Math.exp(-6 * dt));
    if (this.beamPullK > 0.001) {
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(this.beamPullLive.x * 2 - 1, -(this.beamPullLive.y * 2 - 1)), this.cam);
      const hit = new THREE.Vector3();
      const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1);
      if (ray.ray.intersectPlane(floor, hit) && hit.distanceTo(this.cam.position) < 160) {
        hit.x = THREE.MathUtils.clamp(hit.x, -26, 38); hit.z = THREE.MathUtils.clamp(hit.z, -8, 60);
        L.beam.x += (hit.x - L.beam.x) * this.beamPullK;
        L.beam.y += (hit.z - L.beam.y) * this.beamPullK;
        L.beam.w += (1.25 - L.beam.w) * this.beamPullK;
      }
    }

    // crowd
    const u = this.crowd.uniforms;
    u.uTime.value = time;
    u.uBeam.value.copy(L.beam);
    u.uReveal.value = L.v.reveal;
    u.uWin.value = L.v.win;
    u.uLose.value = L.v.lose;
    u.uHouse.value = L.v.house;

    // beam: aim the cone from the rig at its target on the floor
    const bot = new THREE.Vector3(L.beam.x, 1, L.beam.y);
    const len = BEAM_TOP.distanceTo(bot);
    this.beamGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), bot.clone().sub(BEAM_TOP).normalize());
    this.beamGroup.scale.set(L.beam.z * 0.95, len, L.beam.z * 0.95);
    this.beamMat.uniforms.uK.value = L.beam.w;
    this.dust.uniforms.uTime.value = time;
    this.dust.uniforms.uK.value = L.beam.w;

    // your light
    const yu = this.you.uniforms;
    yu.uTime.value = time; yu.uYou.value = L.v.you; yu.uWin.value = L.v.win;
    this.ripple.uniforms.uTime.value = time; this.ripple.uniforms.uYou.value = L.v.you * (1 - L.v.win);

    // ticket rises out of your light toward the lens
    this.tCam.position.copy(this.cam.position); this.tCam.quaternion.copy(this.cam.quaternion);
    if (this.tCam.fov !== this.cam.fov || this.tCam.aspect !== this.cam.aspect) { this.tCam.fov = this.cam.fov; this.tCam.aspect = this.cam.aspect; }
    this.tCam.updateProjectionMatrix();
    if (this.ticket) {
      const k = L.v.ticket;
      this.ticketTilt.lerp(this.pointerLive, 1 - Math.exp(-4 * dt));
      this.ticket.update(k, time, this.ticketTilt, this.cam, new THREE.Vector3(...YOU));
    }

    this.composer.render(dt);
  };

  // ---------------------------------------------------------------- scene
  private buildCrowd() {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const lite = this.opts.lite;
    const pos: number[] = [], col: number[] = [], k: number[] = [], sz: number[] = [], ph: number[] = [], flags: number[] = [];
    const warm = new THREE.Color("#fff1dc"), cool = new THREE.Color("#cfe3ff");
    const add = (x: number, y: number, z: number, base: number, theta: number) => {
      const c = rnd() < 0.12 ? cool : warm;
      pos.push(x, y, z); col.push(c.r, c.g, c.b);
      k.push(base * (0.35 + rnd() * 0.65)); sz.push(1 + rnd() * 0.6); ph.push(rnd());
      flags.push(rnd() < 0.08 ? 1 : 0, theta);
    };
    // the bowl: oval tiers, open behind the stage, with aisles and a concourse ring
    const tiers = 40, skip = lite ? 0.55 : 0.16;
    for (let t = 0; t < tiers; t++) {
      const sc = 1 + t * 0.05, h = 1.6 + t * 0.55;
      const a = 32 * sc, b = 40 * sc, n = Math.floor(560 * sc);
      for (let i = 0; i < n; i++) {
        const th = (i / n) * Math.PI * 2;
        const x = Math.cos(th) * a + 6, z = Math.sin(th) * b + 18;
        const phi = Math.atan2(z - 18, x - 6);
        if (Math.abs(phi + Math.PI / 2) < 0.55) continue;
        if (rnd() < skip) continue;
        if (i % 46 < 2) continue;
        if (t % 13 === 12) continue;
        add(x + (rnd() - 0.5) * 0.3, h + (rnd() - 0.5) * 0.2, z + (rnd() - 0.5) * 0.3, (1 - t * 0.012) * (0.75 + 0.25 * Math.sin(th * 9 + t * 0.4)), th);
      }
    }
    // the floor
    const floorN = lite ? 6000 : 12000;
    for (let i = 0; i < floorN; i++) {
      const uu = rnd(), v = rnd() * Math.PI * 2, rr = Math.sqrt(uu);
      const x = Math.cos(v) * 30 * rr + 6, z = Math.sin(v) * 40 * rr + 18;
      if (z < -10) continue;
      if (Math.hypot(x - YOU[0], z - YOU[2]) < 0.9) continue; // keep a little room around you
      const fz = Math.min(1, Math.max(0.12, (z + 4) / 30));
      add(x, 0.9 + rnd() * 0.5, z, 0.5 * fz, -1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("aCol", new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute("aK", new THREE.Float32BufferAttribute(k, 1));
    g.setAttribute("aSz", new THREE.Float32BufferAttribute(sz, 1));
    g.setAttribute("aPh", new THREE.Float32BufferAttribute(ph, 1));
    g.setAttribute("aFlags", new THREE.Float32BufferAttribute(flags, 2));
    this.crowd = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: {
        uScale: { value: 10 }, uMax: { value: 30 }, uTime: { value: 0 },
        uBeam: { value: new THREE.Vector4(16, 40, 10, 1) },
        uReveal: { value: 1 }, uWin: { value: 0 }, uLose: { value: 0 }, uHouse: { value: 1 },
        uRed: { value: VERMILLION.clone() },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aCol; attribute float aK; attribute float aSz; attribute float aPh; attribute vec2 aFlags;
        uniform float uScale, uMax, uTime, uReveal, uWin, uLose, uHouse; uniform vec4 uBeam; uniform vec3 uRed;
        varying vec3 vC; varying float vA;
        void main(){
          vec3 p = position;
          float inBeam = max(0., 1. - length(p.xz - uBeam.xy) / uBeam.z);
          float b2 = inBeam * inBeam;
          float tw = 0.86 + 0.14 * sin(uTime * (0.8 + aPh) + aPh * 6.2831);
          // a slow Mexican wave travelling round the bowl: people stand, their lights lift
          float wave = 0.;
          if (aFlags.y >= 0.) {
            float c = mod(uTime * 0.32, 6.2831);
            float d = abs(aFlags.y - c); d = min(d, 6.2831 - d);
            wave = exp(-d * d / 0.018);
            p.y += wave * 0.45;
          }
          float isWin = aFlags.x;
          float reveal = clamp(uWin + b2 * uReveal * 2.2, 0., 1.) * isWin;
          float k = aK * tw * uHouse + b2 * 1.6 * uBeam.w + wave * 0.8 * uHouse;
          k *= mix(1., 0.22, uLose * (1. - isWin));
          k = mix(k, 2.3, reveal);
          vC = mix(aCol, uRed, reveal) * k;
          vec4 mv = modelViewMatrix * vec4(p, 1.);
          gl_Position = projectionMatrix * mv;
          float d = -mv.z;
          vA = clamp(1.2 - d / 220., 0.3, 1.) * smoothstep(1.2, 4.5, d);
          gl_PointSize = clamp(aSz * (1. + reveal * 0.6) * uScale * (30. / d), 1.6, uMax);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vC; varying float vA;
        void main(){ float r = length(gl_PointCoord - .5); float a = pow(smoothstep(.5, 0., r), 2.2) * vA; if (a < 0.003) discard; gl_FragColor = vec4(vC * a, a); }`,
    });
    this.scene.add(new THREE.Points(g, this.crowd));
  }

  private buildTruss() {
    const lp: number[] = [];
    for (let k = 0; k < 2; k++) {
      const a = 36 + k * 4, b = 50 + k * 4, y = 34 + k * 2;
      for (let i = 0; i < 180; i++) {
        const t0 = -0.2 * Math.PI + (i / 180) * 1.4 * Math.PI, t1 = -0.2 * Math.PI + ((i + 1) / 180) * 1.4 * Math.PI;
        const P = (t: number, aa: number, bb: number, yy: number) => [Math.cos(t + Math.PI / 2) * aa + 6, yy, Math.sin(t + Math.PI / 2) * bb + 18];
        lp.push(...P(t0, a, b, y), ...P(t1, a, b, y));
        if (i % 6 === 0 && k === 0) lp.push(...P(t0, a, b, y), ...P(t0, a + 4, b + 4, y + 2));
      }
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute("position", new THREE.Float32BufferAttribute(lp, 3));
    this.scene.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: "#2a2e36", transparent: true, opacity: 0.55 })));
  }

  private buildBeam() {
    this.beamGroup.position.copy(BEAM_TOP);
    const cone = new THREE.ConeGeometry(1, 1, 64, 1, true);
    cone.translate(0, -0.5, 0);
    this.beamMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uK: { value: 1 } },
      vertexShader: /* glsl */ `varying float vY; varying vec3 vN; varying vec3 vV;
        void main(){ vY = position.y; vec4 w = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-w.xyz); gl_Position = projectionMatrix * w; }`,
      fragmentShader: /* glsl */ `uniform float uK; varying float vY; varying vec3 vN; varying vec3 vV;
        void main(){ float t = clamp(-vY, 0., 1.); float rim = pow(abs(dot(vN, vV)), 1.6);
          float a = rim * (0.10 + 0.16 * t) * (1. - smoothstep(.92, 1., t)) * uK; gl_FragColor = vec4(vec3(1., .95, .86) * a, a); }`,
    });
    this.beamGroup.add(new THREE.Mesh(cone, this.beamMat));
    // dust drifting down the beam, in the beam's unit space
    let seed = 99;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const n = this.opts.lite ? 900 : 2200;
    const aT: number[] = [], aA: number[] = [], aR: number[] = [], aS: number[] = [];
    for (let i = 0; i < n; i++) { aT.push(rnd()); aA.push(rnd() * 6.2831); aR.push(Math.sqrt(rnd())); aS.push(0.35 + rnd() * 0.4); }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
    dg.setAttribute("aT", new THREE.Float32BufferAttribute(aT, 1));
    dg.setAttribute("aA", new THREE.Float32BufferAttribute(aA, 1));
    dg.setAttribute("aR", new THREE.Float32BufferAttribute(aR, 1));
    dg.setAttribute("aS", new THREE.Float32BufferAttribute(aS, 1));
    this.dust = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uScale: { value: 10 }, uTime: { value: 0 }, uK: { value: 1 } },
      vertexShader: /* glsl */ `attribute float aT, aA, aR, aS; uniform float uScale, uTime, uK; varying float vA;
        void main(){
          float t = pow(fract(aT + uTime * 0.006 * (0.5 + aR)), 0.8);
          float an = aA + uTime * 0.05;
          vec3 p = vec3(cos(an) * aR * t * 0.95, -t, sin(an) * aR * t * 0.95);
          vec4 mv = modelViewMatrix * vec4(p, 1.);
          gl_Position = projectionMatrix * mv;
          vA = (0.25 + 0.4 * aR) * uK * smoothstep(0., 0.08, t) * (1. - smoothstep(0.9, 1., t));
          gl_PointSize = max(aS * uScale * (30. / -mv.z), 1.2);
        }`,
      fragmentShader: /* glsl */ `varying float vA; void main(){ float r = length(gl_PointCoord - .5); float a = pow(smoothstep(.5, 0., r), 2.) * vA; gl_FragColor = vec4(vec3(1., .96, .9) * a, a); }`,
    });
    const dust = new THREE.Points(dg, this.dust);
    dust.frustumCulled = false;
    this.beamGroup.add(dust);
    this.scene.add(this.beamGroup);
  }

  private buildYou() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([YOU[0], YOU[1] + 0.15, YOU[2]], 3));
    this.you = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uScale: { value: 10 }, uTime: { value: 0 }, uYou: { value: 0 }, uWin: { value: 0 }, uRed: { value: VERMILLION.clone() } },
      vertexShader: /* glsl */ `uniform float uScale, uTime, uYou, uWin; varying float vK;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv;
          float breathe = 0.82 + 0.18 * sin(uTime * 2.2);
          vK = uYou * breathe;
          gl_PointSize = uYou * (3.2 + uWin * 1.4) * uScale * (30. / -mv.z) * breathe; }`,
      fragmentShader: /* glsl */ `uniform float uWin; uniform vec3 uRed; varying float vK;
        void main(){ float r = length(gl_PointCoord - .5); float core = pow(smoothstep(.5, 0., r), 3.); float halo = pow(smoothstep(.5, 0., r), 1.2) * .35;
          vec3 c = mix(vec3(1., .97, .9), uRed, uWin); float a = (core * 2.6 + halo) * vK; gl_FragColor = vec4(c * a, a); }`,
    });
    const pt = new THREE.Points(g, this.you);
    pt.frustumCulled = false;
    this.scene.add(pt);
    // lock ripples on the floor around your light
    const ring = new THREE.PlaneGeometry(1, 1);
    ring.rotateX(-Math.PI / 2);
    this.ripple = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uYou: { value: 0 } },
      vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: /* glsl */ `uniform float uTime, uYou; varying vec2 vUv;
        void main(){ float r = length(vUv - .5) * 2.; float a = 0.;
          for (int i = 0; i < 2; i++) { float ph = fract(uTime * 0.45 + float(i) * 0.5); float d = abs(r - ph); a += smoothstep(0.035, 0., d) * (1. - ph); }
          a *= uYou * 0.55; gl_FragColor = vec4(vec3(1., .96, .9) * a, a); }`,
    });
    const rp = new THREE.Mesh(ring, this.ripple);
    rp.position.set(YOU[0], 0.75, YOU[2]);
    rp.scale.setScalar(5);
    this.scene.add(rp);
  }
}
