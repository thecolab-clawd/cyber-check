// The miniature: a small building with a letterbox (email), a front door (website), a signpost
// (domain), foundations (software) and a noticeboard (news). It only acts out what it is told.
import type { Back } from "./lib/pictures.ts";
import {
  AmbientLight,   CanvasTexture, CircleGeometry, Color, ConeGeometry,
  CylinderGeometry, DirectionalLight, DoubleSide, ExtrudeGeometry, Group, HemisphereLight, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, NoToneMapping, Object3D, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PointLight, Scene, Shape, SphereGeometry,
  SRGBColorSpace, TorusGeometry, Vector3, WebGLRenderer, type Material,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type Station = "home" | "email" | "website" | "domain" | "software" | "news";
export type Mark = "pass" | "fix" | "unconfirmed";
export type LetterEnd = "in" | "junk" | "stopped" | "unsure";
export interface Layer { name: string; detail: string; tone: "ok" | "act" | "plain"; /** Support has ended, so it slips out of line. */ old?: boolean }

const C = {
  cream: "#F4F1EA", white: "#FFFFFF", paper: "#FCFAF5", sand: "#E9E3D6", ink: "#263341", slate: "#3B4E62", mid: "#7F93A5",
  blue: "#036DA0", sky: "#05A5F1", pale: "#CFEAFA", green: "#3B6B48", dark: "#1F2B38",
};

// ---------- small tween engine ----------
type Ease = (t: number) => number;
const inOut: Ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const out: Ease = (t) => 1 - (1 - t) ** 3;
const back: Ease = (t) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;
const bounce: Ease = (t) => {
  const n = 7.5625, d = 2.75;
  if (t < 1 / d) return n * t * t;
  if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
  if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
  return n * (t -= 2.625 / d) * t + 0.984375;
};

export function createDiorama(canvas: HTMLCanvasElement, opts: { reduced: boolean }) {
  let reduced = opts.reduced;
  let raf = 0, last = 0, visible = true, alive = true, dirty = 2, ratio = Math.min(devicePixelRatio || 1, 1.75), slow = 0, frames = 0;
  let ready = false;
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene();
  const camera = new PerspectiveCamera(24, 1, 1, 90);

  scene.add(new HemisphereLight("#fffaf0", "#b4c5d2", 1.95));
  const sun = new DirectionalLight("#fff1d8", 2.0);
  sun.position.set(-6, 11, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 5;
  sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -7, near: 2, far: 30 });
  scene.add(sun, new AmbientLight("#ffffff", 0.12));

  // Velvet finish: a soft pale edge where the surface turns away, like flocked vinyl.
  const velvet = (color: string, rim = 0.2, extra: object = {}) => {
    const m = new MeshStandardMaterial({ color, roughness: 1, metalness: 0, ...extra });
    m.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace(
        "#include <opaque_fragment>",
        `float rimAmount = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.6) * ${rim.toFixed(2)};
         outgoingLight = mix(outgoingLight, vec3(1.0), rimAmount);
         #include <opaque_fragment>`,
      );
    };
    m.customProgramCacheKey = () => `velvet${rim}`;
    return m;
  };
  const M = {
    paper: velvet(C.paper), white: velvet(C.white), sand: velvet(C.sand), slate: velvet(C.slate, 0.28), ink: velvet(C.ink, 0.25),
    blue: velvet(C.blue, 0.3), sky: velvet(C.sky, 0.25), pale: velvet(C.pale, 0.15), mid: velvet(C.mid, 0.3), green: velvet(C.green, 0.2),
    lawn: velvet("#C9DCE4", 0.08),
  };

  const box = (w: number, h: number, d: number, mat: Material, r = 0.08, seg = 2) => {
    const m = new Mesh(new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), mat);
    m.castShadow = m.receiveShadow = true;
    return m;
  };
  const ball = (r: number, mat: Material, sx = 1, sy = 1, sz = 1) => {
    const m = new Mesh(new SphereGeometry(r, r > 0.25 ? 28 : 18, r > 0.25 ? 18 : 12), mat);
    m.scale.set(sx, sy, sz);
    m.castShadow = m.receiveShadow = true;
    return m;
  };
  const rod = (r: number, h: number, mat: Material, r2 = r) => {
    const m = new Mesh(new CylinderGeometry(r2, r, h, 20), mat);
    m.castShadow = m.receiveShadow = true;
    return m;
  };
  const at = <T extends Object3D>(o: T, x: number, y: number, z: number): T => { o.position.set(x, y, z); return o; };
  const extrude = (shape: Shape, depth: number, mat: Material, bevel = 0.06) => {
    const g = new ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 16 });
    g.translate(0, 0, -depth / 2);
    const m = new Mesh(g, mat);
    m.castShadow = m.receiveShadow = true;
    return m;
  };

  // ---------- text on things ----------
  const SANS = "Inter, system-ui, sans-serif", SERIF = '"Playfair Display", Georgia, serif';
  function board(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
    const cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    const tex = new CanvasTexture(cv);
    tex.colorSpace = SRGBColorSpace;
    tex.anisotropy = 4;
    const g = cv.getContext("2d")!;
    const paint = (d = draw) => { g.clearRect(0, 0, w, h); d(g, w, h); tex.needsUpdate = true; wake(); };
    return { tex, paint };
  }
  function fitText(g: CanvasRenderingContext2D, text: string, max: number, size: number, min: number, font: (px: number) => string) {
    let t = text;
    for (let px = size; px >= min; px -= 2) { g.font = font(px); if (g.measureText(t).width <= max) return t; }
    // Cut the middle out of an address, because the ending is what tells people it's theirs.
    const tail = text.includes(".") && !text.includes(" ") ? text.slice(-Math.min(11, text.length >> 1)) : "";
    t = text.slice(0, text.length - tail.length);
    while (t.length > 3 && g.measureText(`${t}...${tail}`).width > max) t = t.slice(0, -1);
    return `${t}...${tail}`;
  }

  // ---------- the island ----------
  const world = new Group();
  scene.add(world);
  const slabShape = (w: number, d: number, r: number) => {
    const s = new Shape(), x = w / 2, y = d / 2;
    s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0, false);
    s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2, false);
    s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false);
    s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false);
    return s;
  };
  const flat = (w: number, d: number, r: number, h: number, mat: Material, bevel = 0.05) => {
    const m = extrude(slabShape(w, d, r), h, mat, bevel);
    m.rotation.x = -Math.PI / 2;
    return m;
  };
  world.add(at(flat(11.4, 7.6, 1.1, 0.42, M.paper, 0.12), 0, -0.33, 0));
  world.add(at(flat(10.9, 7.1, 0.95, 0.06, M.lawn, 0.03), 0, -0.02, 0));
  world.add(at(flat(4.6, 3.9, 0.35, 0.05, M.paper, 0.03), 0, 0.02, -0.55)); // the pad under the hall
  world.add(at(flat(1.25, 2.6, 0.12, 0.05, M.paper, 0.03), 0, 0.02, 2.35)); // path to the door
  for (let i = 0; i < 5; i++) world.add(at(flat(0.62, 0.42, 0.14, 0.04, M.paper, 0.02), -1.05 - i * 0.62, 0.03, 2.35 + Math.sin(i * 1.4) * 0.14));
  for (let i = 0; i < 5; i++) world.add(at(flat(0.62, 0.42, 0.14, 0.04, M.paper, 0.02), 1.05 + i * 0.62, 0.03, 2.35 + Math.cos(i * 1.4) * 0.12));
  // Soft shadow on the page below the island.
  const blob = board(256, 256, (g, w) => {
    const r = g.createRadialGradient(w / 2, w / 2, 10, w / 2, w / 2, w / 2);
    r.addColorStop(0, "rgba(38,51,65,.34)"); r.addColorStop(0.55, "rgba(38,51,65,.14)"); r.addColorStop(1, "rgba(38,51,65,0)");
    g.fillStyle = r; g.fillRect(0, 0, w, w);
  });
  const ground = at(new Mesh(new PlaneGeometry(16.5, 11.5), new MeshBasicMaterial({ map: blob.tex, transparent: true, depthWrite: false })), 0.4, -1.15, 0.5);
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const tree = (x: number, z: number, s: number, mat: Material, tall = false) => {
    const t = new Group();
    t.add(at(rod(0.07, 0.6, M.slate), 0, 0.3, 0));
    if (tall) {
      for (let i = 0; i < 3; i++) {
        const c = new Mesh(new ConeGeometry(0.52 - i * 0.12, 0.8, 28), mat);
        c.castShadow = c.receiveShadow = true;
        t.add(at(c, 0, 0.78 + i * 0.42, 0));
      }
    } else t.add(at(ball(0.5, mat), 0, 0.95, 0), at(ball(0.34, mat), 0.32, 0.72, 0.12), at(ball(0.3, mat), -0.3, 0.78, 0.1));
    t.scale.setScalar(s);
    world.add(at(t, x, 0, z));
    return t;
  };
  const trees = [tree(-4.5, -2.4, 1.15, M.mid, true), tree(-3.55, -2.75, 0.85, M.pale), tree(4.6, -2.7, 0.95, M.pale), tree(3.1, -2.9, 1.2, M.mid, true), tree(-4.75, -0.6, 0.7, M.pale)];
  for (const [x, z, s] of [[-2.55, 1.35, 0.2], [2.5, 1.35, 0.22], [-2.35, 1.6, 0.14], [2.3, 1.62, 0.15], [4.9, 0.1, 0.24], [-4.9, 2.6, 0.2]] as const) world.add(at(ball(s, M.mid, 1, 0.8, 1), x, s * 0.6, z));

  const clouds = [0, 1, 2].map((i) => {
    const c = new Group();
    c.add(ball(0.42, M.white), at(ball(0.32, M.white), 0.42, -0.06, 0), at(ball(0.3, M.white), -0.4, -0.08, 0.05), at(ball(0.22, M.white), 0.75, -0.12, 0));
    c.traverse((o) => { o.castShadow = false; o.receiveShadow = false; });
    c.scale.setScalar(0.9 - i * 0.16);
    world.add(at(c, [-4.4, 4.4, 1.6][i]!, [4.3, 4.7, 5.5][i]!, [-1.5, -1.2, -2.6][i]!));
    return c;
  });

  // ---------- the hall: website ----------
  const hall = new Group();
  world.add(at(hall, 0, 0.08, -0.55));
  const W = 3.5, H = 1.95, D = 2.7;
  hall.add(at(box(W, H, D, M.white, 0.1), 0, H / 2, 0));
  hall.add(at(box(W + 0.14, 0.2, D + 0.14, M.mid, 0.06), 0, 0.1, 0));
  const gable = new Shape();
  gable.moveTo(-W / 2 + 0.06, 0); gable.lineTo(W / 2 - 0.06, 0); gable.lineTo(0, 1.22); gable.closePath();
  hall.add(at(extrude(gable, D - 0.22, M.white, 0.03), 0, H - 0.05, 0));
  for (const side of [-1, 1]) {
    const roof = box(2.42, 0.17, D + 0.55, M.blue, 0.07);
    roof.position.set(side * 0.94, H + 0.56, 0);
    roof.rotation.z = -side * 0.612;
    hall.add(roof);
    for (let i = 0; i < 6; i++) {
      const rib = box(2.34, 0.05, 0.05, M.blue, 0.02, 1);
      rib.position.set(side * 0.995, H + 0.645, -1.4 + i * 0.56);
      rib.rotation.z = -side * 0.612;
      hall.add(rib);
    }
  }
  hall.add(at(box(0.3, 0.17, D + 0.62, M.blue, 0.08), 0, H + 1.23, 0));
  hall.add(at(box(0.42, 0.95, 0.42, M.paper, 0.06), 0.98, H + 0.92, -0.8), at(box(0.54, 0.14, 0.54, M.slate, 0.05), 0.98, H + 1.42, -0.8));

  const glow = () => new MeshStandardMaterial({ color: "#A9BCC9", roughness: 0.6, emissive: new Color("#FFB84D"), emissiveIntensity: 0 });
  const windows: MeshStandardMaterial[] = [];
  const pane = (w: number, h: number, x: number, y: number, z: number, turn = 0) => {
    const g = new Group(), glass = glow();
    windows.push(glass);
    const p = box(w, h, 0.05, glass, 0.03, 1);
    p.castShadow = false;
    g.add(box(w + 0.18, h + 0.18, 0.09, M.slate, 0.04), at(p, 0, 0, 0.04), at(box(0.05, h, 0.04, M.slate, 0.01, 1), 0, 0, 0.075),
      at(box(w, 0.05, 0.04, M.slate, 0.01, 1), 0, 0, 0.075), at(box(w + 0.32, 0.09, 0.2, M.paper, 0.03), 0, -h / 2 - 0.12, 0.06));
    g.rotation.y = turn;
    hall.add(at(g, x, y, z));
  };
  pane(0.6, 0.72, -1.14, 1.05, D / 2);
  pane(0.6, 0.72, 1.14, 1.05, D / 2);
  for (const z of [0.78, 0, -0.78]) pane(0.48, 0.72, W / 2, 1.05, z, Math.PI / 2);
  for (const z of [0.78, 0, -0.78]) pane(0.48, 0.72, -W / 2, 1.05, z, -Math.PI / 2);
  { // round window in the gable
    const glass = glow();
    windows.push(glass);
    const ring = new Mesh(new TorusGeometry(0.2, 0.05, 12, 32), M.slate);
    const disc = new Mesh(new CircleGeometry(0.2, 32), glass);
    hall.add(at(ring, 0, H + 0.62, D / 2 - 0.05), at(disc, 0, H + 0.62, D / 2 - 0.045));
  }
  const inside = new PointLight("#FFC05C", 0, 5, 1.6);
  hall.add(at(inside, 0, 0.8, D / 2 + 0.55));

  hall.add(at(box(1.18, 1.48, 0.12, M.slate, 0.05), 0, 0.72, D / 2));
  const dark = new MeshBasicMaterial({ color: "#16212C" });
  hall.add(at(new Mesh(new PlaneGeometry(0.92, 1.24), dark), 0, 0.66, D / 2 + 0.066));
  const leaf = (side: number) => {
    const hinge = new Group(), d = box(0.45, 1.24, 0.07, M.blue, 0.03);
    d.position.x = -side * 0.23;
    hinge.add(d, at(box(0.26, 0.4, 0.03, M.sky, 0.02, 1), -side * 0.23, 0.28, 0.035), at(box(0.26, 0.36, 0.03, M.sky, 0.02, 1), -side * 0.23, -0.26, 0.035), at(ball(0.035, M.white), -side * 0.4, 0, 0.07));
    hall.add(at(hinge, side * 0.46, 0.66, D / 2 + 0.1));
    return hinge;
  };
  const doors = [leaf(-1), leaf(1)] as const;
  const setDoors = (open: number) => { doors[0].rotation.y = -open * 1.75; doors[1].rotation.y = open * 1.75; };
  hall.add(at(box(1.5, 0.12, 0.42, M.paper, 0.04), 0, 0.04, D / 2 + 0.24));

  const padlock = new Group();
  {
    const shackle = new Mesh(new TorusGeometry(0.13, 0.035, 12, 24, Math.PI), M.mid);
    shackle.castShadow = true;
    padlock.add(box(0.38, 0.3, 0.13, M.sky, 0.06), at(shackle, 0, 0.14, 0), at(ball(0.04, M.ink), 0, 0.01, 0.065));
    padlock.visible = false;
    hall.add(at(padlock, 0, 0.72, D / 2 + 0.22));
  }

  const sign = board(1024, 192, () => {});
  let address = "";
  const paintSign = () => {
    sign.paint((g, w, h) => {
      g.fillStyle = C.slate; g.fillRect(0, 0, w, h);
      g.fillStyle = "#F4F1EA"; g.textAlign = "center"; g.textBaseline = "middle";
      const t = fitText(g, address || "your website", w - 90, 116, 54, (px) => `500 ${px}px ${SERIF}`);
      g.fillText(t, w / 2, h / 2 - 4);
    });
  };
  const signBoard = new Group();
  const signFace = new Mesh(new PlaneGeometry(2.4, 0.42), new MeshStandardMaterial({ map: sign.tex, roughness: 1 }));
  signBoard.add(box(2.56, 0.52, 0.12, M.slate, 0.07), at(signFace, 0, 0, 0.064));
  hall.add(at(signBoard, 0, H - 0.16, D / 2 + 0.1));

  // ---------- the site's own logo, on a plaque in the gable ----------
  const plaque = new Group();
  plaque.visible = false;
  hall.add(at(plaque, 0, H + 0.5, D / 2 + 0.04));

  // ---------- the site's front page, on a big board beside the hall ----------
  const hoarding = new Group(), BW = 3.3, BH = (BW * 10) / 16, BAR = 0.24;
  hoarding.visible = false;
  hoarding.rotation.y = 0.42;
  world.add(at(hoarding, -3.35, 0.02, -1.75));
  const page = board(1280, 896, () => {});
  {
    const face = new Mesh(new PlaneGeometry(BW, BH + BAR), new MeshBasicMaterial({ map: page.tex }));
    const y = 1.15 + (BH + BAR) / 2;
    hoarding.add(at(rod(0.07, 1.4, M.slate), -BW * 0.36, 0.7, -0.05), at(rod(0.07, 1.4, M.slate), BW * 0.36, 0.7, -0.05), at(box(BW + 0.16, BH + BAR + 0.16, 0.14, M.slate, 0.07), 0, y, 0), at(face, 0, y, 0.073));
  }

  // ---------- foundations: software ----------
  const layers = new Group();
  world.add(at(layers, 0, 0.08, -0.55));

  // ---------- letterbox: email ----------
  const letterbox = new Group();
  world.add(at(letterbox, -3.75, 0, 1.75));
  const LB = -0.2;
  letterbox.rotation.y = LB;
  /** A point this far in front of the letterbox's slot. */
  const infront = (d: number, y: number): [number, number, number] => [-3.75 + Math.sin(LB) * d, y, 1.75 + Math.cos(LB) * d];
  letterbox.add(at(rod(0.09, 1.05, M.slate), 0, 0.52, 0), at(rod(0.24, 0.08, M.paper), 0, 0.05, 0));
  const tub = new Shape();
  tub.moveTo(-0.42, 0); tub.lineTo(0.42, 0); tub.lineTo(0.42, 0.36); tub.absarc(0, 0.36, 0.42, 0, Math.PI, false); tub.closePath();
  const boxBody = new Group();
  boxBody.add(extrude(tub, 1.0, M.blue, 0.05));
  boxBody.add(at(box(0.62, 0.1, 0.05, M.ink, 0.03), 0, 0.42, 0.55), at(box(0.74, 0.05, 0.12, M.sky, 0.02), 0, 0.51, 0.57));
  const flag = new Group();
  flag.add(at(box(0.05, 0.44, 0.06, M.paper, 0.02), 0, 0.2, 0), at(box(0.06, 0.2, 0.2, M.sky, 0.04), 0, 0.42, 0));
  flag.rotation.x = Math.PI / 2;
  boxBody.add(at(flag, 0.5, 0.25, -0.1));
  letterbox.add(at(boxBody, 0, 1.05, 0));
  const basket = new Group();
  {
    const wall = new Mesh(new CylinderGeometry(0.36, 0.27, 0.48, 24, 1, true), velvet(C.mid, 0.2, { side: DoubleSide }));
    wall.castShadow = wall.receiveShadow = true;
    basket.add(at(wall, 0, 0.24, 0), at(rod(0.27, 0.03, M.slate), 0, 0.02, 0));
    const lip = new Mesh(new TorusGeometry(0.36, 0.03, 10, 32), M.slate);
    lip.rotation.x = Math.PI / 2;
    basket.add(at(lip, 0, 0.48, 0));
    basket.scale.setScalar(0.001);
    world.add(at(basket, -2.7, 0.02, 2.95));
  }
  const shieldMat = new MeshStandardMaterial({ color: C.sky, transparent: true, opacity: 0, roughness: 0.4, side: DoubleSide, depthWrite: false });
  const shieldShape = new Shape();
  shieldShape.moveTo(0, -0.95); shieldShape.bezierCurveTo(0.75, -0.55, 0.82, -0.1, 0.8, 0.62); shieldShape.bezierCurveTo(0.45, 0.62, 0.2, 0.72, 0, 0.92);
  shieldShape.bezierCurveTo(-0.2, 0.72, -0.45, 0.62, -0.8, 0.62); shieldShape.bezierCurveTo(-0.82, -0.1, -0.75, -0.55, 0, -0.95);
  const shield = extrude(shieldShape, 0.05, shieldMat, 0.03);
  shield.castShadow = false;
  shield.visible = false;
  shield.rotation.y = LB;
  world.add(at(shield, ...infront(1.2, 1.5)));

  const faceOf = (fake: boolean) => board(256, 176, (g, w, h) => {
    g.fillStyle = fake ? C.ink : "#fff"; g.fillRect(0, 0, w, h);
    g.strokeStyle = fake ? "#7F93A5" : "#B9C6D1"; g.lineWidth = 7;
    g.beginPath(); g.moveTo(6, 8); g.lineTo(w / 2, h * 0.56); g.lineTo(w - 6, 8); g.stroke();
    g.fillStyle = fake ? "#F4F1EA" : C.blue;
    g.beginPath(); g.arc(w / 2, h * 0.58, 30, 0, 7); g.fill();
    g.fillStyle = fake ? C.ink : "#fff"; g.font = `700 38px ${SANS}`; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(fake ? "?" : "\u2713", w / 2, h * 0.59);
  });
  const faces = [faceOf(false), faceOf(true)] as const;
  const envelope = (fake: boolean) => {
    const g = new Group();
    const front = new Mesh(new PlaneGeometry(0.66, 0.45), new MeshStandardMaterial({ map: faces[fake ? 1 : 0].tex, roughness: 1 }));
    const rear = front.clone();
    rear.rotation.y = Math.PI;
    g.add(box(0.7, 0.48, 0.06, fake ? M.ink : M.white, 0.025), at(front, 0, 0, 0.032), at(rear, 0, 0, -0.032));
    g.visible = false;
    world.add(g);
    return g;
  };
  const realLetter = envelope(false), fakeLetter = envelope(true);

  // ---------- signpost: domain ----------
  const post = new Group();
  world.add(at(post, 3.85, 0, 1.6));
  post.rotation.y = 0.3;
  post.add(at(rod(0.09, 2.55, M.slate), 0, 1.27, 0), at(ball(0.14, M.sky), 0, 2.6, 0), at(rod(0.26, 0.08, M.paper), 0, 0.05, 0));
  const plate = board(768, 176, () => {});
  const arrow = new Shape();
  arrow.moveTo(-0.95, -0.24); arrow.lineTo(0.78, -0.24); arrow.lineTo(1.04, 0); arrow.lineTo(0.78, 0.24); arrow.lineTo(-0.95, 0.24); arrow.closePath();
  const arm = new Group();
  const plateFace = new Mesh(new PlaneGeometry(1.7, 0.39), new MeshStandardMaterial({ map: plate.tex, transparent: true, roughness: 1 }));
  arm.add(extrude(arrow, 0.08, M.blue, 0.04), at(plateFace, -0.05, 0, 0.085));
  post.add(at(arm, 0.12, 2.1, 0.06));
  const arrow2 = extrude(arrow, 0.07, M.paper, 0.04);
  arrow2.scale.set(-0.62, 0.72, 1);
  post.add(at(arrow2, -0.18, 1.62, 0.05));
  const seal = new Group();
  {
    const s = new Shape();
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * Math.PI * 2, r = 0.29 + Math.cos(a * 12) * 0.022;
      if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(r, 0);
    }
    const tick = board(128, 128, (g) => {
      g.strokeStyle = "#fff"; g.lineWidth = 15; g.lineCap = g.lineJoin = "round";
      g.beginPath(); g.moveTo(34, 68); g.lineTo(56, 90); g.lineTo(96, 42); g.stroke();
    });
    tick.paint();
    seal.add(extrude(s, 0.06, M.green, 0.03), at(new Mesh(new PlaneGeometry(0.42, 0.42), new MeshBasicMaterial({ map: tick.tex, transparent: true })), 0, 0, 0.066));
    seal.visible = false;
    post.add(at(seal, 0.12, 1.2, 0.16));
  }
  const paintPlate = () => plate.paint((g, w, h) => {
    g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(fitText(g, address || "yourname.nz", w - 60, 92, 44, (px) => `600 ${px}px ${SANS}`), w / 2, h / 2);
  });

  // ---------- noticeboard: news ----------
  const notice = new Group();
  world.add(at(notice, 3.75, 0, -1.05));
  notice.rotation.y = 0.8;
  notice.add(at(rod(0.06, 1.6, M.slate), -0.72, 0.8, 0), at(rod(0.06, 1.6, M.slate), 0.72, 0.8, 0), at(box(1.75, 1.12, 0.1, M.mid, 0.05), 0, 1.2, 0), at(box(1.95, 0.12, 0.36, M.blue, 0.05), 0, 1.83, 0.03));
  const papers = [[-0.52, 1.36, 0.05], [0.02, 1.3, -0.04], [0.55, 1.38, 0.03], [-0.36, 0.92, -0.05], [0.28, 0.9, 0.05]].map(([x, y, r], i) => {
    const p = new Group();
    p.add(box(0.42, i > 2 ? 0.32 : 0.4, 0.02, i === 1 ? M.pale : M.white, 0.01, 1), at(ball(0.03, M.sky), 0, 0.14, 0.02));
    for (let l = 0; l < 3; l++) p.add(at(box(0.28 - l * 0.05, 0.022, 0.01, M.mid, 0.004, 1), -0.02 * l, 0.05 - l * 0.07, 0.013));
    p.rotation.z = r!;
    p.scale.setScalar(0.001);
    notice.add(at(p, x!, y!, 0.07));
    return p;
  });

  // ---------- lamps ----------
  const lampMats: MeshStandardMaterial[] = [];
  for (const x of [-1.5, 1.5]) {
    const l = new Group(), m = glow();
    m.color.set("#EFF3F5");
    lampMats.push(m);
    l.add(at(rod(0.045, 1.15, M.slate), 0, 0.57, 0), at(ball(0.15, m), 0, 1.25, 0), at(rod(0.12, 0.06, M.slate), 0, 0.05, 0));
    world.add(at(l, x, 0.02, 2.0));
  }

  // ---------- the inspector: a kea ----------
  const kea = new Group();
  const keaBody = new Group(), keaHead = new Group();
  const plume = velvet("#5B7B8F", 0.35), plume2 = velvet("#7D9CAD", 0.35);
  {
    const body = ball(0.27, plume, 0.92, 0.95, 1.3);
    body.rotation.x = -0.5;
    const chest = ball(0.21, plume2, 0.95, 1, 1);
    keaBody.add(at(body, 0, 0.36, 0), at(chest, 0, 0.36, 0.13));
    const tail = box(0.2, 0.05, 0.42, M.slate, 0.025);
    tail.rotation.x = 0.55;
    keaBody.add(at(tail, 0, 0.2, -0.42));
    keaHead.add(ball(0.185, plume2, 0.95, 0.95, 1.05));
    const beak = new Mesh(new ConeGeometry(0.075, 0.3, 16), M.ink);
    beak.castShadow = true;
    beak.rotation.x = 2.1;
    beak.scale.set(0.8, 1, 1);
    const tip = new Mesh(new ConeGeometry(0.034, 0.15, 12), M.ink);
    tip.rotation.x = 2.95;
    keaHead.add(at(beak, 0, -0.035, 0.235), at(tip, 0, -0.155, 0.345));
    for (const s of [-1, 1]) keaHead.add(at(ball(0.046, M.white), s * 0.125, 0.045, 0.115), at(ball(0.03, M.ink), s * 0.15, 0.05, 0.14));
    keaBody.add(at(keaHead, 0, 0.66, 0.2));
    for (const s of [-1, 1]) kea.add(at(rod(0.025, 0.16, M.ink), s * 0.09, 0.08, 0.02), at(box(0.07, 0.03, 0.15, M.ink, 0.012, 1), s * 0.09, 0.015, 0.05));
    // A small satchel strap in Colab blue, because an inspector needs a bag.
    const strap = new Mesh(new TorusGeometry(0.255, 0.022, 8, 36), M.blue);
    strap.rotation.set(1.15, 0.5, 0);
    keaBody.add(at(strap, 0, 0.42, 0.03), at(box(0.17, 0.14, 0.07, M.blue, 0.025), 0.25, 0.27, 0.02));
    kea.add(keaBody);
  }
  const wing = (s: number) => {
    const w = new Group();
    const a = ball(0.24, plume, 0.24, 0.75, 1.35);
    const under = ball(0.2, M.sky, 0.16, 0.66, 1.2);
    a.position.set(s * 0.02, -0.13, -0.08);
    under.position.set(-s * 0.02, -0.14, -0.08);
    w.add(a, under);
    keaBody.add(at(w, s * 0.235, 0.5, 0.0));
    return w;
  };
  const wings = [wing(-1), wing(1)] as const;
  world.add(kea);
  const PERCH: Record<Station, [number, number, number, number]> = {
    home: [0, 3.36, 0.55, 0.5], email: [-1.75, 0.06, 3.0, -1.2], website: [1.55, 0.06, 2.05, -0.9], domain: [2.75, 0.06, 2.35, 1.1], software: [2.55, 0.06, 1.35, -1.9], news: [4.5, 0.06, 0.35, 0.5],
  };
  kea.position.set(...(PERCH.home.slice(0, 3) as [number, number, number]));
  kea.rotation.y = PERCH.home[3];
  kea.scale.setScalar(1.12);

  // ---------- merge everything that never moves, so phones have far less to draw ----------
  const still = (root: Object3D, keep: Object3D[]) => {
    const byMat = new Map<Material, Mesh[]>();
    root.updateMatrixWorld(true);
    const walk = (o: Object3D) => {
      if (keep.includes(o)) return;
      if (o instanceof Mesh && !(o.material as MeshBasicMaterial).map && !(o.material as Material).transparent) {
        const key = o.material as Material;
        byMat.set(key, [...(byMat.get(key) ?? []), o]);
      }
      o.children.forEach(walk);
    };
    root.children.forEach(walk);
    const back = root.matrixWorld.clone().invert();
    for (const [mat, list] of byMat) {
      if (list.length < 2) continue;
      const parts = list.map((m) => {
        const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        g.deleteAttribute("uv");
        g.clearGroups();
        return g.applyMatrix4(back.clone().multiply(m.matrixWorld));
      });
      const merged = new Mesh(mergeGeometries(parts), mat);
      merged.castShadow = list.some((m) => m.castShadow);
      merged.receiveShadow = true;
      list.forEach((m) => { m.removeFromParent(); m.geometry.dispose(); });
      root.add(merged);
    }
  };
  still(hall, [doors[0], doors[1], padlock, plaque]);
  still(kea, [keaBody]); still(keaHead, []);
  still(hoarding, []);
  still(world, [hall, layers, hoarding, boxBody, basket, shield, realLetter, fakeLetter, seal, kea, ...clouds, ...trees, ...papers]);
  clouds.forEach((c) => still(c, [])); trees.forEach((t) => still(t, []));

  // ---------- the scan light ----------
  const curtainTex = board(16, 256, (g, w, h) => {
    const l = g.createLinearGradient(0, 0, 0, h);
    l.addColorStop(0, "rgba(5,165,241,0)"); l.addColorStop(0.25, "rgba(5,165,241,.30)"); l.addColorStop(1, "rgba(5,165,241,.55)");
    g.fillStyle = l; g.fillRect(0, 0, w, h);
  });
  const curtain = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: curtainTex.tex, transparent: true, side: DoubleSide, depthWrite: false, opacity: 0 }));
  curtain.visible = false;
  world.add(curtain);
  const ripple = new Mesh(new TorusGeometry(1, 0.03, 8, 64), new MeshBasicMaterial({ color: C.sky, transparent: true, opacity: 0, depthWrite: false }));
  ripple.rotation.x = -Math.PI / 2;
  world.add(ripple);

  // ---------- result tokens ----------
  const tokenTex = (Object.entries({ pass: [C.green, "\u2713"], fix: [C.blue, "!"], unconfirmed: ["#5A6776", "?"] }) as [Mark, [string, string]][]).reduce((o, [k, [bg, ch]]) => {
    const b = board(128, 128, (g) => {
      g.fillStyle = bg; g.fillRect(0, 0, 128, 128);
      g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 4; g.beginPath(); g.arc(64, 64, 52, 0, 7); g.stroke();
      g.fillStyle = "#fff"; g.font = `700 74px ${SANS}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(ch, 64, 69);
    });
    b.paint();
    o[k] = b.tex;
    return o;
  }, {} as Record<Mark, CanvasTexture>);
  const tokenEdge: Record<Mark, Material> = { pass: M.green, fix: M.blue, unconfirmed: M.mid };
  const tokenHome: Record<Station, [number, number, number]> = { home: [0, 5, 0], email: [-3.75, 2.75, 1.75], website: [0, 4.35, 0.6], domain: [3.85, 4.0, 1.6], software: [2.95, 3.1, 0.6], news: [3.75, 2.6, -1.05] };
  /** Where a place's single marker sits in the final view. */
  const label = (s: Station): [number, number, number] => s === "website" ? [1.05, 3.95 + hall.position.y, 0.6] : s === "software" ? [0.1, 0.55, 2.3] : s === "domain" ? [3.85, 3.3, 1.6] : tokenHome[s];
  const tokens = new Group();
  world.add(tokens);
  const placed: Partial<Record<Station, Group[]>> = {};
  const spin: Group[] = [];

  // ---------- animation plumbing ----------
  interface Tween { t: number; delay: number; dur: number; ease: Ease; step: (v: number) => void; done: () => void }
  let tweens: Tween[] = [];
  let hurry = false;
  const tween = (dur: number, step: (v: number) => void, ease: Ease = inOut, delay = 0) => new Promise<void>((done) => {
    if (reduced || hurry) { step(1); wake(); return done(); }
    tweens.push({ t: 0, delay, dur, ease, step, done });
    wake();
  });
  const wait = (s: number) => tween(s, () => {});
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const moveTo = (o: Object3D, to: [number, number, number], dur: number, lift = 0, ease = inOut) => {
    const a = o.position.clone();
    return tween(dur, (v) => o.position.set(lerp(a.x, to[0], v), lerp(a.y, to[1], v) + Math.sin(v * Math.PI) * lift, lerp(a.z, to[2], v)), ease);
  };

  // ---------- camera ----------
  const cam = { x: 0, y: 1.05, z: 0.1, yaw: 0.42, pitch: 0.42, span: 13.6 };
  type Cam = typeof cam;
  const SHOTS: Record<Station, Cam> = {
    home: { x: 0, y: 1.25, z: 0.1, yaw: 0.42, pitch: 0.42, span: 13.4 },
    email: { x: -3.35, y: 1.55, z: 1.9, yaw: -0.62, pitch: 0.24, span: 6.8 },
    website: { x: 0.2, y: 2.3, z: 0.4, yaw: 0.34, pitch: 0.22, span: 9.8 },
    domain: { x: 3.3, y: 2.05, z: 1.4, yaw: 0.78, pitch: 0.2, span: 7 },
    software: { x: 0, y: 3.3, z: -0.3, yaw: 0.36, pitch: 0.24, span: 12 },
    news: { x: 3.7, y: 2.25, z: -1.0, yaw: 1.24, pitch: 0.2, span: 7.4 },
  };
  const SIDES = ["left", "right", "top", "bottom"] as const;
  let view = { w: 1, h: 1, left: 0, right: 0, top: 0, bottom: 0 }, goal = { ...view };
  let pointerX = 0, pointerY = 0, swayX = 0, swayY = 0, clock = 0;
  function placeCamera() {
    const rw = Math.max(80, view.w - view.left - view.right), rh = Math.max(80, view.h - view.top - view.bottom);
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    // Fit the span across the free part of the canvas, or its height when that is tighter.
    const need = Math.max(cam.span / (rw / view.h), (cam.span * 0.66) / (rh / view.h));
    const dist = need / (2 * tan);
    const breathe = reduced ? 0 : Math.sin(clock * 0.22) * 0.035;
    const yaw = cam.yaw + swayX * 0.14 + breathe, pitch = cam.pitch + swayY * 0.05;
    camera.position.set(cam.x + Math.sin(yaw) * Math.cos(pitch) * dist, cam.y + Math.sin(pitch) * dist, cam.z + Math.cos(yaw) * Math.cos(pitch) * dist);
    camera.lookAt(cam.x, cam.y, cam.z);
    camera.aspect = view.w / view.h;
    camera.near = Math.max(1, dist - 14);
    camera.far = dist + 26;
    const dx = (view.right - view.left) / 2, dy = (view.bottom - view.top) / 2;
    camera.setViewOffset(view.w, view.h, dx, dy, view.w, view.h);
  }
  /** Close enough to read the logo and see the page. */
  const FRONT: Record<"page" | "logo", Cam> = { page: { x: -3.35, y: 2.3, z: -1.7, yaw: 0.06, pitch: 0.2, span: 4.9 }, logo: { x: 0, y: 2.35, z: 0.8, yaw: 0.2, pitch: 0.14, span: 5.4 } };
  const shoot = (s: Station | Cam, dur = 1.25) => {
    const a = { ...cam }, b = typeof s === "string" ? SHOTS[s] : s;
    return tween(dur, (v) => { for (const k of Object.keys(b) as (keyof Cam)[]) cam[k] = lerp(a[k], b[k], v); });
  };

  // ---------- frame loop ----------
  let flying = false, glance = 0, nextGlance = 1.5, headGoal = 0, tiltGoal = 0;
  function wake() { dirty = Math.max(dirty, 2); if (!raf && ready && alive && visible) raf = requestAnimationFrame(frame); }
  function frame(now: number) {
    raf = 0;
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000 || 0.016));
    const real = now - last;
    last = now;
    clock += dt;
    // Two passes, because finishing one tween can start the next.
    for (const w of [...tweens]) {
      if (w.delay > 0) { w.delay -= dt; continue; }
      w.t = Math.min(1, w.t + dt / w.dur);
      w.step(w.ease(w.t));
      if (w.t >= 1) { tweens = tweens.filter((x) => x !== w); w.done(); }
    }
    if (!reduced) {
      swayX += (pointerX - swayX) * 0.04;
      swayY += (pointerY - swayY) * 0.04;
      clouds.forEach((c, i) => { c.position.x += Math.sin(clock * 0.25 + i * 2) * 0.0016; c.position.y += Math.cos(clock * 0.4 + i) * 0.0009; });
      trees.forEach((t, i) => { t.rotation.z = Math.sin(clock * 0.9 + i) * 0.012; });
      if ((nextGlance -= dt) < 0) { nextGlance = 0.8 + Math.random() * 2.4; headGoal = (Math.random() - 0.5) * 1.7; tiltGoal = (Math.random() - 0.5) * 0.7; }
      glance += (headGoal - glance) * Math.min(1, dt * 11);
      keaHead.rotation.set(Math.sin(clock * 1.7) * 0.05, glance, keaHead.rotation.z + (tiltGoal - keaHead.rotation.z) * Math.min(1, dt * 11));
      const flap = flying ? 1.15 + Math.sin(clock * 34) * 0.85 : 0.06;
      wings[0].rotation.z += (-flap - wings[0].rotation.z) * 0.5;
      wings[1].rotation.z += (flap - wings[1].rotation.z) * 0.5;
      spin.forEach((g, i) => { g.position.y += Math.sin(clock * 1.6 + i * 0.7) * 0.0009; });
    }
    for (const k of SIDES) { const d = goal[k] - view[k]; view[k] = reduced || Math.abs(d) < 0.5 ? goal[k] : view[k] + d * Math.min(1, dt * 8); }
    placeCamera();
    tokens.traverse((o) => { if (o.userData.face) o.quaternion.copy(camera.quaternion); });
    renderer.render(scene, camera);
    // Lower the resolution, once or twice, if this device can't keep up.
    if (!reduced && real < 400 && ++frames > 20) {
      slow = slow * 0.94 + real * 0.06;
      if (slow > 30 && ratio > 0.8 && frames > 60) { ratio = Math.max(0.75, ratio * 0.78); frames = 0; slow = 16; size(); }
    }
    if (dirty > 0) dirty--;
    if (visible && alive && (!reduced || dirty > 0)) raf = requestAnimationFrame(frame);
  }
  function size() {
    renderer.setPixelRatio(ratio);
    renderer.setSize(view.w, view.h, false);
    wake();
  }

  // ---------- things it can do ----------
  const hop = async (s: Station) => {
    const [x, base, z, turn] = PERCH[s], y = base + (s === "home" ? hall.position.y - 0.08 : 0);
    if (Math.hypot(kea.position.x - x, kea.position.z - z) < 0.1 && Math.abs(kea.position.y - y) < 0.1) return;
    const from = kea.position.clone(), face = kea.rotation.y, heading = Math.atan2(x - from.x, z - from.z);
    flying = true;
    await tween(1.0, (v) => {
      kea.position.set(lerp(from.x, x, v), lerp(from.y, y, v) + Math.sin(v * Math.PI) * 1.35, lerp(from.z, z, v));
      kea.rotation.y = v < 0.75 ? lerp(face, heading, Math.min(1, v * 3)) : lerp(heading, turn, (v - 0.75) * 4);
      keaBody.rotation.x = Math.sin(v * Math.PI) * 0.45;
    });
    flying = false;
  };
  const sweep = async (s: Station) => {
    const b = { home: [0, 0, 0, 8, 4], email: [-3.7, 0, 1.75, 2.2, 2.1], website: [0, 0, -0.5, 4.9, 3.6], domain: [3.85, 0, 1.6, 2.6, 2.9], software: [0, 0, -0.5, 5, 4.6], news: [3.75, 0, -1.05, 2.4, 2.1] }[s] as number[];
    const [x, , z, w, h] = b as [number, number, number, number, number];
    const mat = curtain.material as MeshBasicMaterial, rm = ripple.material as MeshBasicMaterial;
    curtain.visible = !reduced;
    curtain.scale.set(w * 0.9, h, 1);
    curtain.rotation.y = Math.PI / 2;
    ripple.position.set(x, 0.09, z);
    void tween(1.0, (v) => { ripple.scale.setScalar(0.3 + v * w * 0.55); rm.opacity = (1 - v) * 0.7; }, out);
    await tween(1.35, (v) => { curtain.position.set(x - w / 2 + v * w, h / 2 + 0.08, z); mat.opacity = Math.sin(v * Math.PI) * 0.95; });
    curtain.visible = false;
  };

  const api = {
    /** Shown on the signs as people type. Text only, drawn onto the canvas. */
    address(text: string) {
      const t = text.replace(/^\s*[a-z]+:\/\//i, "").split(/[/?#\s]/)[0]!.replace(/^www\./i, "").slice(0, 253);
      if (t === address) return;
      address = t;
      paintSign(); paintPlate();
    },
    async go(s: Station) {
      for (const [k, list] of Object.entries(placed)) for (const g of list) g.visible = k === s;
      const near = clouds[0]!.userData.near as boolean | undefined, away = s !== "home";
      if (!!near !== away) {
        clouds[0]!.userData.near = away;
        void tween(0.5, (v) => clouds.forEach((c, i) => c.scale.setScalar(Math.max(0.001, (0.9 - i * 0.16) * (away ? 1 - v : v)))));
      }
      await Promise.all([shoot(s, s === "home" ? 1.4 : 1.1), hop(s)]);
    },
    sweep,
    async front(what: "page" | "logo") {
      for (const list of Object.values(placed)) for (const g of list) g.visible = false;
      await Promise.all([shoot(FRONT[what], 1.0), hop("website")]);
    },
    /** Pixels we drew ourselves. A pale logo gets a darker plaque so it still shows. */
    async logo(art: HTMLCanvasElement, wall: Back) {
      const shape = art.width / art.height, h = Math.min(0.5, 1.26 / shape), w = h * shape;
      plaque.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); const m = (o.material as MeshBasicMaterial); if (m.map) { m.map.dispose(); m.dispose(); } } });
      plaque.clear();
      const px = 512, tw = shape >= 1 ? px : Math.round(px * shape), th = shape >= 1 ? Math.round(px / shape) : px;
      const b = board(tw, th, (g) => { g.fillStyle = C[wall]; g.fillRect(0, 0, tw, th); g.imageSmoothingQuality = "high"; g.drawImage(art, 0, 0, tw, th); });
      b.paint();
      plaque.add(box(w + 0.32, h + 0.28, 0.1, M[wall], 0.05), at(new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ map: b.tex })), 0, 0, 0.053));
      plaque.visible = true;
      await tween(0.6, (v) => { plaque.scale.setScalar(Math.max(0.001, v)); plaque.position.z = D / 2 + 0.04 + (1 - v) * 0.8; }, back);
    },
    /** Shown inside a plain browser window, with the address we opened. */
    async board(art: HTMLCanvasElement) {
      page.paint((g, w, h) => {
        const bar = 90;
        g.fillStyle = "#fff"; g.fillRect(0, 0, w, h);
        g.fillStyle = "#E3DED3"; g.fillRect(0, 0, w, bar);
        ["#7F93A5", "#7F93A5", "#7F93A5"].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(46 + i * 40, bar / 2, 11, 0, 7); g.fill(); });
        g.fillStyle = "#fff"; g.beginPath(); g.roundRect(190, 17, w - 230, bar - 34, 28); g.fill();
        g.fillStyle = C.ink; g.textAlign = "left"; g.textBaseline = "middle";
        g.fillText(fitText(g, address, w - 300, 38, 24, (px) => `500 ${px}px ${SANS}`), 222, bar / 2 + 2);
        // Fills the space from the top, as a browser would. Anything that doesn't fit is cut off.
        const s = Math.max(w / art.width, (h - bar) / art.height), aw = art.width * s, ah = art.height * s;
        g.save(); g.beginPath(); g.rect(0, bar, w, h - bar); g.clip();
        g.imageSmoothingQuality = "high"; g.drawImage(art, (w - aw) / 2, bar, aw, ah);
        g.restore();
      });
      hoarding.visible = true;
      await tween(0.75, (v) => { hoarding.scale.set(1, Math.max(0.001, v), 1); hoarding.rotation.x = (1 - v) * -0.5; }, back);
    },
    /** `i` of `n`: each marker has its own place from the start, so they never slide over each other. */
    async mark(s: Station, m: Mark, i = 0, n = 1) {
      const list = (placed[s] ??= []);
      const g = new Group(), face = new Group();
      const coin = new Mesh(new CylinderGeometry(0.21, 0.21, 0.06, 32), tokenEdge[m]);
      coin.rotation.x = Math.PI / 2;
      coin.castShadow = true;
      face.add(coin, at(new Mesh(new CircleGeometry(0.2, 32), new MeshBasicMaterial({ map: tokenTex[m] })), 0, 0, 0.032));
      face.userData.face = true;
      g.add(face);
      g.userData.mark = m;
      list.push(g);
      tokens.add(g);
      if (!reduced) spin.push(g);
      const [hx, hy, hz] = tokenHome[s];
      const per = 9, yaw = SHOTS[s].yaw;
      const to = ((): [number, number, number] => {
        const row = Math.floor(i / per), inRow = Math.min(per, n - row * per), c = (i % per) - (inRow - 1) / 2;
        return [hx + Math.cos(yaw) * c * 0.48, hy + row * 0.5, hz - Math.sin(yaw) * c * 0.48];
      })();
      g.position.set(to[0], to[1] - 0.9, to[2]);
      g.scale.setScalar(0.001);
      void moveTo(g, to, 0.55, 0.1, back);
      await tween(0.5, (v) => g.scale.setScalar(Math.max(0.001, v)), back);
    },
    /** An illustration. "real" posts a genuine letter; the others show what the DMARC result asks for with a fake one. */
    async letters(end: LetterEnd | "real") {
      const slot = infront(0.66, 1.5), shut = infront(0.2, 1.5);
      const fly = async (l: Group, to: [number, number, number], dur: number) => {
        l.visible = true;
        l.scale.setScalar(1);
        l.position.set(-7.4, 3.5, 4.6);
        l.rotation.set(0.2, 0.3, -0.35);
        const p = moveTo(l, to, dur, 0.75);
        await tween(dur, (v) => l.rotation.set(0.2 * (1 - v), LB + Math.sin(v * 9) * 0.16 * (1 - v), -0.35 * (1 - v) + Math.sin(v * 7) * 0.1 * (1 - v)));
        await p;
      };
      const post = async (l: Group) => {
        const a = l.position.clone();
        await tween(0.36, (v) => { l.position.set(lerp(a.x, shut[0], v), a.y, lerp(a.z, shut[2], v)); l.scale.set(1 - v * 0.3, 1 - v * 0.8, 1); });
        l.visible = false;
        void tween(0.35, (v) => boxBody.scale.set(1 + Math.sin(v * Math.PI) * 0.06, 1 - Math.sin(v * Math.PI) * 0.06, 1));
      };
      if (end === "real") {
        await fly(realLetter, slot, 1.05);
        await post(realLetter);
        return tween(0.3, (v) => { flag.rotation.x = (Math.PI / 2) * (1 - v); }, back);
      }
      const guarded = end === "junk" || end === "stopped";
      if (guarded) {
        shield.visible = true;
        void tween(0.5, (v) => { shieldMat.opacity = v * 0.62; shield.scale.setScalar(0.4 + v * 0.6); }, back);
      }
      if (end === "junk") void tween(0.45, (v) => basket.scale.setScalar(Math.max(0.001, v)), back);
      await fly(fakeLetter, guarded ? infront(1.62, 1.55) : end === "unsure" ? infront(1.35, 1.7) : slot, 1.25);
      if (end === "in") return post(fakeLetter);
      if (end === "unsure") {
        await wait(0.4);
        return tween(0.5, (v) => { fakeLetter.scale.setScalar(Math.max(0.001, 1 - v)); if (v === 1) fakeLetter.visible = false; });
      }
      void tween(0.4, (v) => { shieldMat.opacity = 0.62 + Math.sin(v * Math.PI) * 0.35; shield.position.z = infront(1.2, 0)[2] - Math.sin(v * Math.PI) * 0.12; });
      if (end === "junk") {
        const a = fakeLetter.position.clone();
        await tween(0.8, (v) => {
          fakeLetter.position.set(lerp(a.x, -2.7, v), lerp(a.y, 0.34, v * v) + Math.sin(v * Math.PI) * 0.55, lerp(a.z, 2.95, v));
          fakeLetter.rotation.set(v * 1.2, LB + v * 5, v * 0.5);
          fakeLetter.scale.setScalar(1 - v * 0.28);
        }, (t) => t);
      } else {
        const a = fakeLetter.position.clone();
        await tween(0.85, (v) => {
          fakeLetter.position.set(lerp(a.x, -6.4, v), lerp(a.y, -2.4, v * v) + Math.sin(v * Math.PI) * 0.9, lerp(a.z, 6.4, v));
          fakeLetter.rotation.set(v * 4, LB, v * 7);
        }, (t) => t);
        fakeLetter.visible = false;
      }
      await tween(0.4, (v) => { shieldMat.opacity = 0.62 * (1 - v); });
      shield.visible = false;
    },
    /** true: closes and locks. false: stays open. null: we couldn't tell, so it's left ajar. */
    async door(locked: boolean | null) {
      if (locked !== true) return tween(0.6, (v) => setDoors(lerp(0.75, locked === null ? 0.3 : 1, v)));
      await tween(0.7, (v) => setDoors(0.75 * (1 - v)), bounce);
      padlock.visible = true;
      await tween(0.5, (v) => { padlock.scale.setScalar(Math.max(0.001, v)); padlock.rotation.z = (1 - v) * 0.9; padlock.position.y = 0.72 + (1 - v) * 0.8; }, back);
    },
    /** Lights this many windows, one for each website check that passed. */
    async windows(n: number) {
      await Promise.all(windows.slice(0, n).map((m, i) => {
        const a = m.color.clone(), b = new Color("#F3D9A4");
        return tween(0.35, (v) => { m.emissiveIntensity = v * 0.34; m.color.lerpColors(a, b, v); }, out, i * 0.09);
      }));
    },
    async seal(ok: boolean) {
      if (!ok) return;
      seal.visible = true;
      await tween(0.55, (v) => { seal.scale.setScalar(Math.max(0.001, 1 + (1 - v) * 1.6)); seal.rotation.z = (1 - v) * -1.4; seal.position.z = 0.16 + (1 - v) * 1.1; }, bounce);
    },
    /** Lifts the hall and slides in one layer for each kind of software found. */
    async lift(list: Layer[]) {
      layers.clear();
      const show = list.slice(0, 5), gap = 0.62, up = show.length ? show.length * gap + 0.5 : 0.9;
      const start = hall.position.y;
      const slabs = show.map((l, i) => {
        const g = new Group();
        const face = board(1024, 144, (c, w, h) => {
          const light = l.tone === "plain";
          c.fillStyle = l.tone === "act" ? C.blue : l.tone === "ok" ? C.green : "#FCFAF5"; c.fillRect(0, 0, w, h);
          c.fillStyle = light ? C.ink : "#fff"; c.textBaseline = "middle"; c.textAlign = "left";
          c.fillText(fitText(c, l.name, w * 0.56, 66, 34, (px) => `650 ${px}px ${SANS}`), 34, h / 2 + 3);
          c.textAlign = "right"; c.globalAlpha = 0.86;
          c.fillText(fitText(c, l.detail, w * 0.36, 48, 28, (px) => `500 ${px}px ${SANS}`), w - 34, h / 2 + 3);
        });
        face.paint();
        const mat = l.tone === "act" ? M.blue : l.tone === "ok" ? M.green : M.paper;
        const tex = new MeshBasicMaterial({ map: face.tex });
        g.add(box(3.9, 0.46, 3.0, mat, 0.09), at(new Mesh(new PlaneGeometry(3.6, 0.4), tex), 0, 0, 1.503));
        g.visible = false;
        layers.add(at(g, 0, 0.3 + (show.length - 1 - i) * gap, 0));
        return g;
      });
      await tween(1.15, (v) => { hall.position.y = lerp(start, 0.08 + up, v); }, inOut);
      await Promise.all(slabs.map(async (g, i) => {
        const y = g.position.y, side = i % 2 ? 1 : -1;
        await tween(0.55, (v) => { g.visible = true; g.position.set(side * (1 - v) * 5.4, y, 0); g.scale.setScalar(0.7 + 0.3 * v); }, out, i * 0.14);
      }));
      // Old ones slip out of line and stay that way.
      await Promise.all(slabs.map((g, i) => show[i]!.old && tween(0.55, (v) => { g.position.x = v * 0.7; g.position.z = v * 0.34; g.rotation.y = v * -0.11; g.rotation.z = v * -0.045; }, back)));
    },
    /** Sets the hall down on a thin stack of the layers, so what was found stays in view. */
    async lower() {
      const kids = [...layers.children], start = hall.position.y, ys = kids.map((k) => k.position.y), n = kids.length;
      await tween(0.8, (v) => {
        hall.position.y = lerp(start, 0.08 + n * 0.2, v);
        kids.forEach((k, i) => { k.position.y = lerp(ys[i]!, 0.09 + (n - 1 - i) * 0.2, v); k.scale.y = lerp(1, 0.4, v); });
      });
    },
    async pin(n: number) {
      await Promise.all(papers.slice(0, Math.min(n, papers.length)).map((p, i) => tween(0.4, (v) => p.scale.setScalar(Math.max(0.001, v)), back, i * 0.13)));
    },
    /** The kea goes to the place with the top fix. When every check passed, the lamps come on instead. */
    async finish(look: Station | null, clear = false) {
      // One marker per place: the result that most needs attention.
      for (const [k, list] of Object.entries(placed)) {
        const worst = list.find((g) => g.userData.mark === "fix") ?? list.find((g) => g.userData.mark === "unconfirmed") ?? list[0];
        if (!worst) continue;
        list.forEach((g) => { g.visible = g === worst; });
        worst.position.set(...label(k as Station));
        void tween(0.5, (v) => worst.scale.setScalar(1 + v * 0.75), back);
      }
      void tween(0.6, (v) => { inside.intensity = v * 1.6; }, out);
      if (look) {
        // Straight to the thing that matters most, and a few pecks at it.
        await hop(look);
        for (let i = 0; i < 2; i++) await tween(0.24, (v) => { keaBody.rotation.x = Math.sin(v * Math.PI) * 0.6; });
        return;
      }
      if (!clear) return;
      const a = kea.position.y;
      void tween(0.6, (v) => { lampMats.forEach((m) => { m.emissiveIntensity = v * 0.55; }); }, out);
      if (!reduced) for (let i = 0; i < 2; i++) await tween(0.26, (v) => { kea.position.y = a + Math.sin(v * Math.PI) * 0.22; });
    },
    reset() {
      tweens = [];
      hurry = false;
      tokens.clear(); layers.clear(); spin.length = 0;
      for (const k of Object.keys(placed)) delete placed[k as Station];
      hall.position.y = 0.08;
      plaque.visible = hoarding.visible = false;
      setDoors(0.75);
      padlock.visible = seal.visible = shield.visible = realLetter.visible = fakeLetter.visible = curtain.visible = false;
      shieldMat.opacity = 0; basket.scale.setScalar(0.001); flag.rotation.x = Math.PI / 2; inside.intensity = 0; flying = false;
      windows.forEach((m) => { m.emissiveIntensity = 0; m.color.set("#A9BCC9"); });
      lampMats.forEach((m) => { m.emissiveIntensity = 0; });
      papers.forEach((p) => p.scale.setScalar(0.001));
      Object.assign(cam, SHOTS.home);
      clouds.forEach((c, i) => { c.userData.near = false; c.scale.setScalar(0.9 - i * 0.16); });
      const [x, y, z, r] = PERCH.home;
      kea.position.set(x, y, z); kea.rotation.y = r; keaBody.rotation.x = 0;
      (ripple.material as MeshBasicMaterial).opacity = 0;
      wake();
    },
    /** Puts everything back except the camera and the kea, so the next move starts from here. */
    clear() {
      const near = clouds[0]!.userData.near as boolean, scales = clouds.map((x) => x.scale.x);
      const c = { ...cam }, p = kea.position.clone(), r = kea.rotation.y;
      api.reset();
      Object.assign(cam, c);
      clouds.forEach((x, i) => { x.userData.near = near; x.scale.setScalar(scales[i]!); });
      kea.position.copy(p);
      kea.rotation.y = r;
    },
    /** Finishes whatever is moving now, and runs everything after it instantly. */
    skip() {
      hurry = true;
      // Finishing one step can queue another, so stop only when nothing is left.
      for (let i = 0; i < 50 && tweens.length; i++) { const now = tweens; tweens = []; now.forEach((w) => { w.step(1); w.done(); }); }
      wake();
    },
    settle() { hurry = false; },
    /** Space already used by other things on top of the canvas, in CSS pixels. */
    layout(w: number, h: number, inset: Partial<{ left: number; right: number; top: number; bottom: number }> = {}) {
      const resized = w !== view.w || h !== view.h;
      goal = { w: Math.max(1, w), h: Math.max(1, h), left: 0, right: 0, top: 0, bottom: 0, ...inset };
      if (resized) { view = { ...goal }; size(); } else wake();
    },
    pointer(x: number, y: number) { pointerX = x; pointerY = y; },
    motion(isReduced: boolean) { reduced = isReduced; if (reduced) api.skip(); hurry = false; wake(); },
    show(v: boolean) { visible = v; if (v) { last = performance.now(); wake(); } else if (raf) { cancelAnimationFrame(raf); raf = 0; } },
    /** Where a station is on screen, for placing captions. */
    where(s: Station) { const p = new Vector3(...label(s)).project(camera); return { x: ((p.x + 1) / 2) * view.w, y: ((1 - p.y) / 2) * view.h }; },
    destroy() { alive = false; cancelAnimationFrame(raf); renderer.dispose(); },
    stats: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, ratio }),
  };
  curtainTex.paint(); blob.paint(); faces.forEach((f) => f.paint());
  paintSign(); paintPlate();
  document.fonts?.ready.then(() => { paintSign(); paintPlate(); faces.forEach((f) => f.paint()); });
  ready = true;
  api.reset();
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); api.show(false); canvas.dispatchEvent(new CustomEvent("scene-lost", { bubbles: true })); });
  return api;
}
export type Diorama = ReturnType<typeof createDiorama>;
