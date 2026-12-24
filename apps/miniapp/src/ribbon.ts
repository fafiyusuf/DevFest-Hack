import {
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  RepeatWrapping,
  Scene,
  Shape,
  SRGBColorSpace,
  TorusGeometry,
  WebGLRenderer,
} from "three";

const POINTS = 48; // even, so the cut falls between the two middle points
const LEFT_END = POINTS / 2 - 1;
const WIDTH = 0.62;
const STEP = 1 / 120;
const CUT_AT = 1.25;
const RELEASE_AT = CUT_AT + 0.75;
const END_AT = 2.4;

/** The tibeb border from the theme, drawn once and repeated along the ribbon. */
function tibebTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const paint = canvas.getContext("2d")!;
  paint.fillStyle = "#1f4d3a";
  paint.fillRect(0, 0, 256, 128);
  paint.fillStyle = "#d9a441";
  paint.fillRect(0, 6, 256, 6);
  paint.fillRect(0, 116, 256, 6);
  const diamond = (x: number, size: number, color: string) => {
    paint.fillStyle = color;
    paint.beginPath();
    paint.moveTo(x, 64 - size);
    paint.lineTo(x + size * 1.3, 64);
    paint.lineTo(x, 64 + size);
    paint.lineTo(x - size * 1.3, 64);
    paint.fill();
  };
  diamond(64, 40, "#d9a441");
  diamond(64, 18, "#1f4d3a");
  diamond(192, 40, "#b5523b");
  diamond(192, 18, "#f7f3ea");
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

/** One half of the scissors: a blade below the screw and a ring above it. */
function scissorHalf(side: 1 | -1) {
  const half = new Group();
  const outline = new Shape();
  outline.moveTo(-0.1, 0.35);
  outline.lineTo(-0.1, -0.3);
  outline.lineTo(0.02, -1.6);
  outline.lineTo(0.1, -0.3);
  outline.lineTo(0.1, 0.35);
  const steel = new MeshStandardMaterial({ color: "#c9cfcb", metalness: 0.35, roughness: 0.35 });
  const blade = new Mesh(new ExtrudeGeometry(outline, { depth: 0.04, bevelEnabled: false }), steel);
  const ring = new Mesh(new TorusGeometry(0.27, 0.075, 12, 32), new MeshStandardMaterial({ color: "#9c3a28", roughness: 0.5 }));
  ring.position.set(-0.2, 0.62, 0.02);
  ring.scale.y = 1.25;
  half.add(blade, ring);
  half.scale.x = side;
  half.position.z = side * 0.025;
  return half;
}

const ease = (value: number) => {
  const x = Math.min(1, Math.max(0, value));
  return x * x * (3 - 2 * x);
};

/** Plays once: scissors come down, cut the ribbon, and both halves fall. Returns a function that stops and frees it. */
export function playRibbon(canvas: HTMLCanvasElement, onCut: () => void, onEnd: () => void) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const { clientWidth, clientHeight } = canvas;
  renderer.setSize(clientWidth, clientHeight, false);

  const scene = new Scene();
  const camera = new PerspectiveCamera(35, clientWidth / clientHeight, 0.1, 50);
  camera.position.z = 9;
  const halfHeight = Math.tan((camera.fov * Math.PI) / 360) * camera.position.z;
  const halfWidth = halfHeight * camera.aspect + 0.3;
  const sun = new DirectionalLight("#fff4dc", 2.6);
  sun.position.set(2, 4, 6);
  scene.add(new AmbientLight("#ffffff", 1.4), sun);

  // The ribbon is a chain of points held together at a fixed distance. Cutting removes one link.
  const x = new Float32Array(POINTS);
  const y = new Float32Array(POINTS);
  const z = new Float32Array(POINTS);
  for (let i = 0; i < POINTS; i++) {
    x[i] = -halfWidth + (2 * halfWidth * i) / (POINTS - 1);
    y[i] = 0;
    z[i] = Math.sin(i * 0.55) * 0.05;
  }
  const before = { x: x.slice(), y: y.slice(), z: z.slice() };
  const link = ((2 * halfWidth) / (POINTS - 1)) * 1.004;

  const geometry = new BufferGeometry();
  const vertices = new BufferAttribute(new Float32Array(POINTS * 2 * 3), 3);
  const uv = new Float32Array(POINTS * 2 * 2);
  const triangles = (cut: boolean) => {
    const index: number[] = [];
    for (let i = 0; i < POINTS - 1; i++) if (!cut || i !== LEFT_END) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
    return index;
  };
  for (let i = 0; i < POINTS; i++) uv.set([(i * link) / (WIDTH * 2), 1, (i * link) / (WIDTH * 2), 0], i * 4);
  geometry.setAttribute("position", vertices);
  geometry.setAttribute("uv", new BufferAttribute(uv, 2));
  geometry.setIndex(triangles(false));
  const texture = tibebTexture();
  const ribbon = new Mesh(geometry, new MeshStandardMaterial({ map: texture, side: DoubleSide, roughness: 0.75 }));
  ribbon.frustumCulled = false;
  scene.add(ribbon);

  const [front, back] = [scissorHalf(1), scissorHalf(-1)];
  const scissors = new Group();
  scissors.add(front, back);
  // Turned, so one blade passes in front of the ribbon and the other behind it.
  scissors.rotation.y = 0.95;
  scene.add(scissors);

  let cut = false;
  let released = false;

  function simulate() {
    for (const [now, last, pull] of [
      [x, before.x, 0],
      [y, before.y, -9],
      [z, before.z, 0],
    ] as const) {
      for (let i = 0; i < POINTS; i++) {
        const speed = (now[i] - last[i]) * 0.994;
        last[i] = now[i];
        now[i] += speed + pull * STEP * STEP;
      }
    }
    for (let round = 0; round < 24; round++) {
      for (let i = 0; i < POINTS - 1; i++) {
        if (cut && i === LEFT_END) continue;
        const [dx, dy, dz] = [x[i + 1] - x[i], y[i + 1] - y[i], z[i + 1] - z[i]];
        const length = Math.hypot(dx, dy, dz) || 1;
        const move = ((length - link) / length) * 0.5;
        x[i] += dx * move;
        y[i] += dy * move;
        z[i] += dz * move;
        x[i + 1] -= dx * move;
        y[i + 1] -= dy * move;
        z[i + 1] -= dz * move;
      }
      if (!released) {
        [x[0], y[0], z[0]] = [-halfWidth, 0, 0];
        [x[POINTS - 1], y[POINTS - 1], z[POINTS - 1]] = [halfWidth, 0, 0];
      }
    }
  }

  function drawRibbon() {
    for (let i = 0; i < POINTS; i++) {
      // At the cut each end follows its own half.
      const left = i === 0 || (cut && i === LEFT_END + 1) ? i : i - 1;
      const right = i === POINTS - 1 || (cut && i === LEFT_END) ? i : i + 1;
      const [dx, dy] = [x[right] - x[left], y[right] - y[left]];
      const length = Math.hypot(dx, dy) || 1;
      const [nx, ny] = [(-dy / length) * (WIDTH / 2), (dx / length) * (WIDTH / 2)];
      vertices.setXYZ(2 * i, x[i] + nx, y[i] + ny, z[i]);
      vertices.setXYZ(2 * i + 1, x[i] - nx, y[i] - ny, z[i]);
    }
    vertices.needsUpdate = true;
    geometry.computeVertexNormals();
  }

  // Let it hang still before anyone sees it.
  for (let i = 0; i < 500; i++) simulate();

  let time = 0;
  let owed = 0;
  let last = performance.now();
  let frame = requestAnimationFrame(function tick(now) {
    const passed = Math.min(0.05, (now - last) / 1000);
    last = now;
    time += passed;

    if (!cut && time >= CUT_AT) {
      cut = true;
      geometry.setIndex(triangles(true));
      // A small kick towards the viewer, so the ends curl as they fall.
      for (let i = 0; i < 8; i++) {
        before.z[LEFT_END - i] -= 0.012 * (1 - i / 8);
        before.z[LEFT_END + 1 + i] += 0.012 * (1 - i / 8);
      }
      onCut();
    }
    if (time >= RELEASE_AT) released = true;
    for (owed += passed; owed >= STEP; owed -= STEP) simulate();
    drawRibbon();

    const above = halfHeight + 2;
    scissors.position.y = above + (0.75 - above) * ease(time / 0.95) + (above - 0.75) * ease((time - CUT_AT - 0.25) / 0.8);
    const spread = 0.42 * (1 - ease((time - 1) / (CUT_AT - 1)));
    front.rotation.z = spread;
    back.rotation.z = -spread;

    renderer.render(scene, camera);
    if (time < END_AT) frame = requestAnimationFrame(tick);
    else onEnd();
  });

  return () => {
    cancelAnimationFrame(frame);
    scene.traverse((item) => {
      if (!(item instanceof Mesh)) return;
      (item.geometry as BufferGeometry).dispose();
      (item.material as MeshStandardMaterial).dispose();
    });
    texture.dispose();
    renderer.dispose();
  };
}
