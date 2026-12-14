import * as THREE from "three";

export type TicketInfo = {
  line: string;    // BALLOT 012 · LAGOS · SAT 19 DEC
  serial: string;  // Nº 004 812
  status: string;  // ENTRY LOCKED — NOT MOVED
  stub: string;    // ADMIT ONE
  seat: string;    // SEC C · ROW 14 · SEAT 07
};

const DEFAULT: TicketInfo = {
  line: "BALLOT 012  ·  LAGOS  ·  SAT 19 DEC",
  serial: "Nº 048 211",
  status: "DRAWN  —  PAID IN 0.8 S",
  stub: "ADMIT ONE",
  seat: "SEC C · ROW 14 · SEAT 07",
};

const W = 4.8, H = 2.0, PERF = 0.7, FX0 = 0.735, FX1 = 0.8;
const HOLO = ["#9ff3e6", "#b9a8ff", "#ffb3d1", "#ffe2a8", "#a8ffcf", "#9ad7ff", "#d7b3ff"];
const HOLO_EMIS = ["#5fe0d0", "#8f78ff", "#ff7fb0", "#ffcf7a", "#7fffb0", "#6ac4ff", "#c08bff"];

function smooth(t: number) { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); }

export async function buildTicket(renderer: THREE.WebGLRenderer) {
  await Promise.all([
    document.fonts.load('700 200px "Sporting"'),
    document.fonts.load('700 40px "ArrayN"'),
  ]).catch(() => {});
  const lite = window.innerWidth < 760;
  const TW = lite ? 1200 : 2048, TH = Math.round(TW / 2.4);
  const S = TW / 2400; // layout was drawn at 2400 wide

  const mk = () => { const c = document.createElement("canvas"); c.width = TW; c.height = TH; return c; };
  const cMap = mk(), cMetal = mk(), cRough = mk(), cIri = mk(), cThick = mk(), cEmis = mk();
  const tex = (c: HTMLCanvasElement, srgb = false) => {
    const t = new THREE.CanvasTexture(c); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  const tMap = tex(cMap, true), tMetal = tex(cMetal), tRough = tex(cRough), tIri = tex(cIri), tThick = tex(cThick), tEmis = tex(cEmis, true);

  let info = { ...DEFAULT };
  const word = (x: CanvasRenderingContext2D) => { x.font = `700 ${Math.round(300 * S)}px Sporting`; x.fillText("TRUCE", 96 * S, 640 * S); };

  function stripes(x: CanvasRenderingContext2D, colors: string[], alpha: number, gap: number) {
    const g = x.createLinearGradient(TW * FX0, 0, TW * FX1, TH);
    colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c));
    x.fillStyle = g; x.fillRect(TW * FX0, 0, TW * (FX1 - FX0), TH);
    x.save(); x.beginPath(); x.rect(TW * FX0, 0, TW * (FX1 - FX0), TH); x.clip();
    x.globalAlpha = alpha; x.strokeStyle = "#fff"; x.lineWidth = 2 * S * 1.4;
    for (let i = -40; i < 80; i++) { x.beginPath(); x.moveTo(TW * FX0 + i * gap * S, 0); x.lineTo(TW * FX0 + i * gap * S + 220 * S, TH); x.stroke(); }
    x.restore(); x.globalAlpha = 1;
  }

  function draw() {
    const x = cMap.getContext("2d")!;
    x.fillStyle = "#0d0d10"; x.fillRect(0, 0, TW, TH);
    // guilloche rosette
    x.strokeStyle = "rgba(160,160,172,0.16)"; x.lineWidth = 1.4 * S * 1.3;
    for (let k = 0; k < 64; k++) {
      x.beginPath();
      for (let i = 0; i <= 720; i++) {
        const t = (i / 720) * Math.PI * 2, R = 300 + 60 * Math.sin(7 * t + k * 0.1) + 22 * Math.cos(19 * t);
        const px = (1180 + Math.cos(t + k * 0.049) * R * 1.55) * S, py = (520 + Math.sin(t + k * 0.049) * R * 0.95) * S;
        if (i) x.lineTo(px, py); else x.moveTo(px, py);
      }
      x.stroke();
    }
    x.strokeStyle = "rgba(160,160,172,0.10)"; x.lineWidth = 1;
    for (let k = 0; k < 40; k++) {
      x.beginPath();
      for (let i = 0; i <= 200; i++) { const px = (i / 200) * TW * PERF, py = (70 + k * 22 + Math.sin((i / 200) * 26 + k * 0.5) * 9) * S; if (i) x.lineTo(px, py); else x.moveTo(px, py); }
      x.stroke();
    }
    x.fillStyle = "#0d0d10"; x.fillRect(90 * S, 330 * S, 1350 * S, 330 * S);
    x.fillStyle = "#ecebe6"; word(x);
    x.font = `700 ${Math.round(34 * S)}px ArrayN`; x.fillStyle = "#9b9aa3";
    x.fillText(info.line, 104 * S, 150 * S);
    x.fillText(info.status, 104 * S, 860 * S);
    x.fillStyle = "#ecebe6"; x.font = `700 ${Math.round(42 * S)}px ArrayN`; x.fillText(info.serial, 104 * S, 214 * S);
    x.fillStyle = "#060607";
    for (let y = 30 * S; y < TH; y += 36 * S) { x.beginPath(); x.arc(TW * PERF, y, 7 * S, 0, 6.283); x.fill(); }
    x.save(); x.translate(TW * 0.9, TH / 2); x.rotate(-Math.PI / 2); x.textAlign = "center";
    x.fillStyle = "#ecebe6"; x.font = `700 ${Math.round(46 * S)}px ArrayN`; x.fillText(info.stub, 0, 0);
    x.fillStyle = "#8e8d96"; x.font = `700 ${Math.round(28 * S)}px ArrayN`; x.fillText(info.seat, 0, 62 * S);
    x.restore();
    stripes(x, HOLO, 0.25, 14);
    x.fillStyle = "#0d0d10"; x.fillRect(TW * FX1, 0, 6 * S, TH);

    const m = cMetal.getContext("2d")!;
    m.fillStyle = "#000"; m.fillRect(0, 0, TW, TH); m.fillStyle = "#fff"; m.fillRect(TW * FX0, 0, TW * (FX1 - FX0), TH); m.fillStyle = "#6a6a6a"; word(m);
    const r = cRough.getContext("2d")!;
    r.fillStyle = "#4a4a4a"; r.fillRect(0, 0, TW, TH); r.fillStyle = "#1e1e1e"; r.fillRect(TW * FX0, 0, TW * (FX1 - FX0), TH);
    r.strokeStyle = "#333"; let s = 3;
    for (let i = 0; i < 260; i++) { s = (s * 16807) % 2147483647; const y = (s / 2147483647) * TH; r.beginPath(); r.moveTo(TW * FX0, y); r.lineTo(TW * FX1, y + 30 * S); r.stroke(); }
    const ir = cIri.getContext("2d")!;
    ir.fillStyle = "#000"; ir.fillRect(0, 0, TW, TH); ir.fillStyle = "#fff"; ir.fillRect(TW * FX0, 0, TW * (FX1 - FX0), TH); ir.globalAlpha = 0.55; word(ir); ir.globalAlpha = 1;
    const th = cThick.getContext("2d")!;
    const g = th.createLinearGradient(TW * FX0, 0, TW * FX1 + 600 * S, TH);
    for (let i = 0; i <= 12; i++) g.addColorStop(i / 12, i % 2 ? "#fff" : "#111");
    th.fillStyle = g; th.fillRect(0, 0, TW, TH);
    const e = cEmis.getContext("2d")!;
    e.fillStyle = "#000"; e.fillRect(0, 0, TW, TH); stripes(e, HOLO_EMIS, 0.35, 18);
    for (const t of [tMap, tMetal, tRough, tIri, tThick, tEmis]) t.needsUpdate = true;
  }
  draw();

  // ticket body with the two perforation notches
  const rr = 0.12, notch = 0.16, px = -W / 2 + W * PERF;
  const sh = new THREE.Shape();
  sh.moveTo(-W / 2 + rr, -H / 2); sh.lineTo(px - notch, -H / 2); sh.absarc(px, -H / 2, notch, Math.PI, 0, true); sh.lineTo(W / 2 - rr, -H / 2);
  sh.quadraticCurveTo(W / 2, -H / 2, W / 2, -H / 2 + rr); sh.lineTo(W / 2, H / 2 - rr); sh.quadraticCurveTo(W / 2, H / 2, W / 2 - rr, H / 2);
  sh.lineTo(px + notch, H / 2); sh.absarc(px, H / 2, notch, 0, Math.PI, true); sh.lineTo(-W / 2 + rr, H / 2); sh.quadraticCurveTo(-W / 2, H / 2, -W / 2, H / 2 - rr);
  sh.lineTo(-W / 2, -H / 2 + rr); sh.quadraticCurveTo(-W / 2, -H / 2, -W / 2 + rr, -H / 2);
  const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 3, curveSegments: 40 });
  geo.translate(0, 0, -0.0175);
  const p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + W / 2) / W, (p.getY(i) + H / 2) / H);

  // a dark studio of softboxes, only for the ticket's reflections
  const pm = new THREE.PMREMGenerator(renderer);
  const env = new THREE.Scene(); env.background = new THREE.Color("#020203");
  const box = (w: number, h: number, x: number, y: number, z: number, c: string, k: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m);
  };
  box(6, 2.2, 0, 7, 2, "#ffffff", 3.0); box(1.2, 8, -7, 1, 1, "#cfe0ff", 1.6); box(1.2, 6, 7, 0, 3, "#ffe2c8", 1.4); box(10, 0.6, 0, -2, -8, "#ffffff", 0.6);
  const envTex = pm.fromScene(env, 0.02).texture;
  env.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose(); });
  pm.dispose();

  const mat = new THREE.MeshPhysicalMaterial({
    map: tMap, metalnessMap: tMetal, roughnessMap: tRough, metalness: 1, roughness: 1, clearcoat: 1, clearcoatRoughness: 0.06,
    emissive: new THREE.Color("#ffffff"), emissiveMap: tEmis, emissiveIntensity: 0.5,
    iridescence: 1, iridescenceMap: tIri, iridescenceIOR: 1.9, iridescenceThicknessMap: tThick,
    envMap: envTex, envMapIntensity: 1.6, transparent: true,
  });
  mat.iridescenceThicknessMinimum = 120;
  mat.iridescenceThicknessMaximum = 1100;
  const mesh = new THREE.Mesh(geo, mat);
  const group = new THREE.Group();
  group.add(mesh);
  const rim = new THREE.PointLight("#bcd0ff", 10, 14); rim.position.set(-5, 2, 2);
  const warm = new THREE.PointLight("#ffd6b0", 22, 14); warm.position.set(4, 1, 4);
  const key = new THREE.DirectionalLight("#fff6ea", 1.6); key.position.set(-2, 4, 5); key.target = mesh;
  group.add(rim, warm, key);
  group.visible = false;

  const start = new THREE.Vector3(), rest = new THREE.Vector3();
  return {
    group,
    redraw(next: Partial<TicketInfo>) { info = { ...info, ...next }; draw(); },
    update(k: number, time: number, tilt: THREE.Vector2, cam: THREE.PerspectiveCamera, youWorld: THREE.Vector3) {
      group.visible = k > 0.003;
      if (!group.visible) return;
      const e = smooth(k);
      const narrow = cam.aspect < 1;
      rest.set(narrow ? 0 : 1.7, narrow ? 3.1 : 0.05, narrow ? -14.5 : -6.9);
      start.copy(youWorld); cam.worldToLocal(start);
      group.position.lerpVectors(start, rest, e);
      group.position.y += Math.sin(e * Math.PI) * 0.9 + Math.sin(time * 0.9) * 0.05 * e;
      group.scale.setScalar(0.05 + 0.95 * e);
      group.rotation.set(
        -0.38 + tilt.y * 0.16 + (1 - e) * -0.6,
        (narrow ? -0.12 : -0.34) + tilt.x * 0.22 + (1 - e) * Math.PI * 1.15,
        0.08 + Math.sin(time * 0.6) * 0.015,
      );
      mat.opacity = Math.min(1, e * 1.6);
    },
    dispose() {
      geo.dispose(); mat.dispose(); envTex.dispose();
      for (const t of [tMap, tMetal, tRough, tIri, tThick, tEmis]) t.dispose();
    },
  };
}
