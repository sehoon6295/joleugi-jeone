// 입체 장면 두 개. 'ride'는 자동차 뒤에서 본 길, 'map'은 실제 땅 높이로 만든 지도다.
// app.js가 길과 위치를 넘겨주면 그린다. 이 파일을 못 불러와도 그래프는 그대로 쓸 수 있다.
import * as T from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), mix = (a, b, t) => a + (b - a) * t;
const C = (h) => new T.Color(h);
const hash = (i, k) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };
const flat = (color, more) => new T.MeshLambertMaterial({ color, flatShading: true, ...more });
const at = (a, m) => { const i = clamp(Math.floor(m), 0, a.length - 1), j = Math.min(a.length - 1, i + 1); return mix(a[i], a[j], clamp(m - i, 0, 1)); };

// 하루의 하늘빛: [시, 위, 아래(지평선), 땅, 햇빛, 둘레빛]
const DAY = [
  [0, '#101a33', '#2a3a5c', '#3d5265', 0.7, 1.3], [5.5, '#16213f', '#3d4a6b', '#435a68', 0.7, 1.3], [7.3, '#7fa6c9', '#f6cfa8', '#a9bb8a', 1.7, 1.5], [9, '#8fcbe0', '#dff0e6', '#cfe0a6', 2.4, 1.8],
  [16, '#8fcbe0', '#e8f0de', '#cfe0a6', 2.4, 1.8], [17.6, '#7f9ccb', '#f9c79a', '#b9b985', 1.7, 1.5], [19, '#1f2c50', '#5b5f86', '#4b5f70', 0.8, 1.35], [24, '#101a33', '#2a3a5c', '#3d5265', 0.7, 1.3],
];
function sky(hour) {
  const h = ((hour % 24) + 24) % 24, k = DAY.findIndex((d) => d[0] > h), a = DAY[k - 1], b = DAY[k], t = (h - a[0]) / (b[0] - a[0]);
  const c = (i) => C(a[i]).lerp(C(b[i]), t);
  return { top: c(1), low: c(2), ground: c(3), sun: mix(a[4], b[4], t), amb: mix(a[5], b[5], t), night: clamp((1.7 - mix(a[4], b[4], t)) / 0.9, 0, 1) };
}

// ---- 자동차 ----
function side(points, width, bevel, mat) {
  const s = new T.Shape(points.map(([z, y]) => new T.Vector2(z, y)));
  const g = new T.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, steps: 1 });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  g.rotateY(Math.PI / 2); // 앞쪽이 -z
  return new T.Mesh(g, mat);
}
function makeCar(color = '#f2c230') {
  const car = new T.Group(), body = flat(color, { flatShading: false }), dark = flat('#26302b'), glass = flat('#3d5563'), white = flat('#fffdf5');
  car.add(side([[-1.85, 0.5], [-1.7, 1.0], [-0.9, 1.12], [1.2, 1.12], [1.8, 1.0], [1.85, 0.5], [1.6, 0.42], [-1.6, 0.42]], 1.8, 0.12, body));
  car.add(side([[-0.95, 1.15], [-0.35, 1.68], [0.95, 1.68], [1.45, 1.15]], 1.55, 0.06, glass));
  car.add(side([[-0.34, 1.68], [-0.25, 1.78], [0.9, 1.78], [1.0, 1.68]], 1.6, 0.07, body));
  const box = (w, h, d, x, y, z, m) => { const b = new T.Mesh(new T.BoxGeometry(w, h, d), m); b.position.set(x, y, z); car.add(b); return b; };
  const lamp = new T.MeshBasicMaterial({ color: '#d8452e' });
  for (const x of [-0.66, 0.66]) { box(0.34, 0.16, 0.06, x, 0.88, 1.96, lamp); box(0.34, 0.16, 0.06, x, 0.82, -1.95, white); }
  box(0.56, 0.17, 0.05, 0, 0.66, 1.98, white);
  box(1.86, 0.14, 0.16, 0, 0.45, 1.88, dark);
  const w = new T.CylinderGeometry(0.4, 0.4, 0.28, 14).rotateZ(Math.PI / 2), hub = new T.CylinderGeometry(0.17, 0.17, 0.3, 8).rotateZ(Math.PI / 2);
  for (const x of [-0.84, 0.84]) for (const z of [-1.15, 1.15]) for (const [g, m] of [[w, dark], [hub, white]]) { const o = new T.Mesh(g, m); o.position.set(x, 0.4, z); car.add(o); }
  car.traverse((o) => { o.castShadow = true; });
  return car;
}

// ---- 땅 높이 ----
const COS = Math.cos((36.2 * Math.PI) / 180), KM = 111.32;
class Relief {
  constructor(j) { Object.assign(this, j); const b = atob(j.v); this.v = Uint8Array.from(b, (c) => c.charCodeAt(0)); }
  // 땅은 미터, 바다는 -41~-1(칸에 땅이 많을수록 0에 가깝다)
  cell(c, r) { const v = this.v[clamp(r, 0, this.rows - 1) * this.cols + clamp(c, 0, this.cols - 1)]; return v <= 40 ? v - 41 : (v - 40) * 8; }
  // 지도의 삼각형과 똑같이 잇는다. f는 높이를 화면 높이로 바꾸는 함수
  sample(lon, lat, f = (h) => h) {
    const x = (lon - this.x0) / this.dx, y = (this.y1 - lat) / this.dy, c = Math.floor(x), r = Math.floor(y), u = x - c, w = y - r;
    const A = f(this.cell(c, r)), B = f(this.cell(c + 1, r)), D = f(this.cell(c, r + 1)), E = f(this.cell(c + 1, r + 1));
    return u + w <= 1 ? A + (B - A) * u + (D - A) * w : E + (D - E) * (1 - u) + (B - E) * (1 - w);
  }
}

// ---- 지도 장면 ----
function mapScene(relief) {
  const scene = new T.Scene(), over = new T.Scene(), cam = new T.PerspectiveCamera(30, 1, 1, 120), hold = new T.Group();
  const sun = new T.DirectionalLight('#fff8ea', 2.1), hemi = new T.HemisphereLight('#ffffff', '#c3d0c0', 1.75);
  sun.position.set(-8, 12, 5);
  scene.add(sun, hemi, hold);
  over.add(sun.clone(), hemi.clone());
  const car = makeCar();
  over.add(car);
  const ends = [new T.Mesh(new T.CylinderGeometry(0.17, 0.17, 0.08, 20), new T.MeshBasicMaterial({ color: '#1d2b22' })), new T.Mesh(new T.CylinderGeometry(0.22, 0.22, 0.1, 20), new T.MeshBasicMaterial({ color: '#c93f28' }))];
  over.add(...ends);
  const RAD = 10, up = (h) => (h <= 0 ? h * 0.0035 : 0.05 + (h / 1000) * 0.95);
  let pts = [], az = 0;
  const tint = (h) => { const s = [[0, '#d3e2b4'], [60, '#bfd9a2'], [250, '#98c086'], [600, '#76a56d'], [950, '#6f9170'], [1350, '#e6e9e0']]; let i = 1; while (i < s.length - 1 && s[i][0] < h) i++; return C(s[i - 1][1]).lerp(C(s[i][1]), clamp((h - s[i - 1][0]) / (s[i][0] - s[i - 1][0]), 0, 1)); };
  const cut = (m) => { // 둥근 판 밖은 그리지 않는다
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vDisc;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDisc = position.xz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vDisc;').replace('void main() {', `void main() {\nif (dot(vDisc, vDisc) > ${(RAD * RAD).toFixed(1)}) discard;`);
    };
    return m;
  };
  function ribbon(line, half, colors, order) {
    const pos = [], col = [], idx = [];
    line.forEach((p, i) => {
      const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], dx = b[0] - a[0], dz = b[2] - a[2], n = Math.hypot(dx, dz) || 1, c = colors[i];
      pos.push(p[0] - (dz / n) * half, p[1], p[2] + (dx / n) * half, p[0] + (dz / n) * half, p[1], p[2] - (dx / n) * half);
      col.push(c.r, c.g, c.b, c.r, c.g, c.b);
      if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    });
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setIndex(idx);
    const m = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, depthTest: false, transparent: true }));
    m.renderOrder = order;
    return m;
  }
  function setRoute(r) {
    hold.traverse((o) => { if (o.geometry) { o.geometry.dispose(); o.material.dispose(); } });
    hold.clear();
    const km = r.pts.map(([x, y]) => [x * KM * COS, -y * KM]);
    const xs = km.map((p) => p[0]), zs = km.map((p) => p[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
    const R = Math.max(24, Math.max(...km.map((p) => Math.hypot(p[0] - cx, p[1] - cz))) * 1.18), S = RAD / R;
    const wx = (lon) => (lon * KM * COS - cx) * S, wz = (lat) => (-lat * KM - cz) * S;
    const lonOf = (x) => (x / S + cx) / (KM * COS), latOf = (z) => -(z / S + cz) / KM;
    // 땅
    const g = relief, pos = [], col = [];
    const c0 = Math.floor((lonOf(-RAD) - g.x0) / g.dx) - 1, c1 = Math.ceil((lonOf(RAD) - g.x0) / g.dx) + 1, r0 = Math.floor((g.y1 - latOf(-RAD)) / g.dy) - 1, r1 = Math.ceil((g.y1 - latOf(RAD)) / g.dy) + 1;
    // 바둑판처럼 보이지 않게 꼭짓점을 조금씩 옮긴다(가장자리는 옆면과 맞아야 하므로 그대로)
    const V = (c, q) => { const x = wx(g.x0 + c * g.dx), z = wz(g.y1 - q * g.dy), j = clamp((RAD * 0.95 - Math.hypot(x, z)) / 0.8, 0, 1) * 0.55, h = g.cell(c, q); return [x + (hash(c, q) - 0.5) * j * g.dx * KM * COS * S, up(h), z + (hash(q, c + 9) - 0.5) * j * g.dy * KM * S, h]; };
    for (let q = r0; q < r1; q++) for (let c = c0; c < c1; c++) {
      const A = V(c, q), B = V(c + 1, q), D = V(c, q + 1), E = V(c + 1, q + 1);
      if (Math.min(Math.hypot(A[0], A[2]), Math.hypot(B[0], B[2]), Math.hypot(D[0], D[2]), Math.hypot(E[0], E[2])) > RAD) continue;
      for (const t of [[A, D, B], [B, D, E]]) {
        if (t.every((p) => p[3] <= 0)) continue;
        const k = tint(Math.max(0, (t[0][3] + t[1][3] + t[2][3]) / 3)).offsetHSL(0, 0, (hash(c + 7, q + t[1][0]) - 0.5) * 0.025);
        for (const p of t) { pos.push(p[0], p[1], p[2]); col.push(k.r, k.g, k.b); }
      }
    }
    const land = new T.BufferGeometry();
    land.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); land.setAttribute('color', new T.Float32BufferAttribute(col, 3)); land.computeVertexNormals();
    hold.add(new T.Mesh(land, cut(new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }))));
    const sea = new T.Mesh(new T.CircleGeometry(RAD, 96).rotateX(-Math.PI / 2), new T.MeshLambertMaterial({ color: '#8fcfdf' }));
    hold.add(sea);
    // 판의 옆면
    const sp = [], sc = [], si = [], N = 240;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2, x = Math.cos(a) * RAD, z = Math.sin(a) * RAD, y = Math.max(0, g.sample(lonOf(x), latOf(z), up)), k = C(y > 0 ? '#8fb56f' : '#6fb4c8'), l = C(y > 0 ? '#6d9155' : '#5599b0');
      sp.push(x, y, z, x, -0.75, z); sc.push(k.r, k.g, k.b, l.r, l.g, l.b);
      if (i) { const k2 = i * 2; si.push(k2 - 2, k2, k2 - 1, k2 - 1, k2, k2 + 1); }
    }
    const rim = new T.BufferGeometry();
    rim.setAttribute('position', new T.Float32BufferAttribute(sp, 3)); rim.setAttribute('color', new T.Float32BufferAttribute(sc, 3)); rim.setIndex(si);
    hold.add(new T.Mesh(rim, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })));
    // 길. 조심할 구간에 색을 칠한다. 둘이 겹치면 가운데가 멀미, 테두리가 졸음이다.
    pts = r.pts.map(([lon, lat]) => [wx(lon), Math.max(0, g.sample(lon, lat, up)) + 0.06, wz(lat)]);
    const m = (i) => i / 2, inside = (l, x) => l.some((s) => x >= s.a && x <= s.b), hot = { d: C('#2f62a3'), s: C('#c93f28'), n: C('#2b332e'), w: C('#ffffff') };
    hold.add(ribbon(pts, 0.2, pts.map((_, i) => (inside(r.hard.drive, m(i)) && inside(r.hard.side, m(i)) ? hot.d : hot.w)), 4));
    hold.add(ribbon(pts.map((p) => [p[0], p[1] + 0.005, p[2]]), 0.115, pts.map((_, i) => (inside(r.hard.side, m(i)) ? hot.s : inside(r.hard.drive, m(i)) ? hot.d : hot.n)), 5));
    ends[0].position.set(...pts[0]); ends[1].position.set(...pts[pts.length - 1]);
    az = 0;
  }
  const v = new T.Vector3();
  return {
    scene, over, cam, setRoute, turn(d) { az = clamp(az + d, -1.2, 1.2); }, ready: () => pts.length > 0,
    place(m, w, h, top, low) {
      const i = clamp(m * 2, 0, pts.length - 1), a = pts[Math.floor(i)], b = pts[Math.min(pts.length - 1, Math.floor(i) + 1)], f = i - Math.floor(i);
      const p = pts[Math.max(0, Math.floor(i) - 3)], q = pts[Math.min(pts.length - 1, Math.floor(i) + 4)];
      car.position.set(mix(a[0], b[0], f), mix(a[1], b[1], f), mix(a[2], b[2], f));
      car.rotation.y = Math.atan2(-(q[0] - p[0]), -(q[2] - p[2]));
      car.scale.setScalar(0.34);
      const half = (cam.fov * Math.PI) / 360, room = (h - top - low) / h, d = Math.max(RAD * 0.85 / (Math.tan(half) * room), RAD * 1.06 / (Math.tan(half) * (w / h))), e = 0.86;
      cam.aspect = w / h;
      cam.position.set(Math.sin(az) * Math.cos(e) * d, Math.sin(e) * d, Math.cos(az) * Math.cos(e) * d);
      cam.lookAt(0, 0, 0);
      cam.setViewOffset(w, h, 0, -(top - low) / 2, w, h);
    },
    // 이름표를 붙일 화면 위치
    spots(w, h) { return [0, pts.length - 1].map((i) => { v.set(...pts[i]).project(cam); return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h]; }); },
  };
}

// 건물 창문 무늬
function windows() {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = 128; c.height = 256;
  g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 256);
  for (let y = 0; y < 7; y++) for (let x = 0; x < 4; x++) { g.fillStyle = hash(x, y) > 0.3 ? '#9fb9c4' : '#c9d8d6'; g.fillRect(12 + x * 28, 14 + y * 34, 19, 20); }
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}

// ---- 달리는 장면 ----
function rideScene(relief) {
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(46, 1, 0.3, 420), fog = new T.Fog('#ffffff', 60, 210);
  scene.fog = fog;
  const sun = new T.DirectionalLight('#fff3dc', 2.4), hemi = new T.HemisphereLight('#ffffff', '#a9b98c', 1.8);
  sun.position.set(-26, 40, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -46, right: 46, top: 60, bottom: -30, near: 1, far: 140 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05;
  sun.target.position.set(0, 0, -26);
  scene.add(sun, sun.target, hemi);
  const ground = new T.Mesh(new T.PlaneGeometry(900, 700).rotateX(-Math.PI / 2), new T.MeshLambertMaterial({ color: '#cfe0a6' }));
  ground.position.z = -200; ground.receiveShadow = true;
  scene.add(ground);
  const sea = new T.Mesh(new T.PlaneGeometry(400, 700).rotateX(-Math.PI / 2), new T.MeshLambertMaterial({ color: '#7fc4d8' }));
  sea.position.y = 0.03;
  scene.add(sea);
  const beam = new T.SpotLight('#fff0c0', 0, 70, 0.42, 0.7, 1);
  beam.position.set(1.7, 1.3, -2); beam.target.position.set(1.7, 0, -26);
  scene.add(beam, beam.target);
  const car = makeCar();
  scene.add(car);

  // 먼 산. 지금 지나는 곳의 실제 높이에 따라 키가 달라진다.
  const ridges = [[-205, 1, 0.62], [-170, 0.72, 0.4], [-140, 0.46, 0.2]].map(([z, tall, fade], k) => {
    const p = [], N = 64;
    for (let i = 0; i < N; i++) {
      const y = (j) => (0.35 + 0.4 * hash(j, k + 3) + 0.35 * Math.sin(j * 0.55 + k * 2) ** 2) * 30, x = (j) => (j / N - 0.5) * 760;
      p.push(x(i), -1, 0, x(i + 1), -1, 0, x(i), y(i), 0, x(i + 1), -1, 0, x(i + 1), y(i + 1), 0, x(i), y(i), 0);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
    const m = new T.Mesh(g, new T.MeshBasicMaterial({ fog: false }));
    m.position.z = z; m.userData = { tall, fade };
    scene.add(m);
    return m;
  });

  // 구름
  const cloud = new T.MeshBasicMaterial({ color: '#fff', fog: false, transparent: true, opacity: 0.85 }), clouds = [];
  for (let k = 0; k < 6; k++) {
    const g = new T.Group();
    for (let j = 0; j < 4; j++) { const o = new T.Mesh(new T.IcosahedronGeometry(4 + 3 * hash(k, j), 1), cloud); o.scale.y = 0.42; o.position.set((j - 1.5) * 5.5, hash(j, k) * 1.4, 0); g.add(o); }
    g.position.set(0, 44 + hash(k, 9) * 22, -215);
    clouds.push(g); scene.add(g);
  }

  // 도로: 앞으로 뻗은 길을 매번 다시 잇는다
  const strip = (n, color, y) => {
    const g = new T.BufferGeometry(), idx = [];
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 6), 3));
    const nor = new Float32Array(n * 6); for (let i = 1; i < nor.length; i += 3) nor[i] = 1;
    g.setAttribute('normal', new T.BufferAttribute(nor, 3));
    const m = new T.Mesh(g, new T.MeshLambertMaterial({ color, side: T.DoubleSide }));
    m.frustumCulled = false; m.receiveShadow = true; m.userData = { n, y, idx };
    scene.add(m);
    return m;
  };
  const NR = 110, S0 = -14, S1 = 190, NDASH = 26;
  const road = strip(NR, '#4a544e', 0.05), shoulder = strip(NR, '#e9ead9', 0.04), left = strip(NR, '#f4f1e4', 0.07), right = strip(NR, '#f4f1e4', 0.07), dash = strip(NDASH * 2, '#f2c230', 0.07);
  for (const m of [road, shoulder, left, right]) { const x = []; for (let i = 1; i < NR; i++) { const k = i * 2; x.push(k - 2, k - 1, k, k - 1, k + 1, k); } m.geometry.setIndex(x); }
  { const x = []; for (let i = 0; i < NDASH; i++) { const k = i * 4; x.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } dash.geometry.setIndex(x); }

  // 길가의 나무와 집. 거리로 자리를 정하므로 앞뒤로 움직여도 같은 자리에 있다.
  const bank = (geo, mat, max) => { const m = new T.InstancedMesh(geo, mat, max); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.setColorAt(0, C('#fff')); scene.add(m); return m; };
  const white = () => flat('#ffffff'), MAX = 260;
  const trunk = bank(new T.CylinderGeometry(0.16, 0.24, 1.6, 6).translate(0, 0.8, 0), white(), MAX);
  const round = bank(new T.IcosahedronGeometry(1.5, 1).scale(1, 0.95, 1).translate(0, 2.6, 0), white(), MAX);
  const puff = bank(new T.IcosahedronGeometry(1, 1).translate(0.9, 2.1, 0.3), white(), MAX);
  const pine = bank(new T.ConeGeometry(1.5, 2.6, 7).translate(0, 2.4, 0), white(), MAX);
  const pine2 = bank(new T.ConeGeometry(1.1, 2.2, 7).translate(0, 3.9, 0), white(), MAX);
  const bush = bank(new T.IcosahedronGeometry(0.75, 1).scale(1.2, 0.8, 1).translate(0, 0.4, 0), white(), MAX);
  const tower = bank(new T.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), flat('#ffffff', { map: windows() }), MAX);
  const wall = bank(new T.BoxGeometry(3.4, 1.9, 2.6).translate(0, 0.95, 0), white(), MAX);
  const roof = bank(new T.ConeGeometry(2.9, 1.5, 4).rotateY(Math.PI / 4).scale(1, 1, 0.8).translate(0, 2.6, 0), white(), MAX);
  const banks = [trunk, round, puff, pine, pine2, bush, tower, wall, roof];
  const GREEN = ['#7fb55c', '#93c36a', '#a9cf78', '#6fa552'].map(C), PINE = ['#4f8a5b', '#5d9763', '#467c54'].map(C), WALL = ['#fff7e6', '#f4e3c8', '#e9eee4'].map(C), ROOF = ['#d8754f', '#5b7f96', '#c9904b'].map(C), TOWER = ['#e8ece6', '#d6dfe2', '#f0e6d4', '#c8d4d8'].map(C), BARK = C('#8a6142');
  const M = new T.Matrix4(), Q = new T.Quaternion(), P = new T.Vector3(), Z = new T.Vector3(), UP = new T.Vector3(0, 1, 0);
  const put = (b, x, z, turn, sx, sy, color) => { if (b.count >= MAX) return; M.compose(P.set(x, 0, z), Q.setFromAxisAngle(UP, turn), Z.set(sx, sy, sx)); b.setMatrixAt(b.count, M); b.setColorAt(b.count++, color); };

  // 표지판: 다음 휴게소·쉼터와 도착지 이름
  const cv = document.createElement('canvas'); cv.width = 768; cv.height = 288;
  const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
  const sign = new T.Group(), post = flat('#8b9690');
  const board = new T.Mesh(new T.BoxGeometry(8, 3, 0.12), [post, post, post, post, new T.MeshBasicMaterial({ map: tex }), post]);
  board.position.y = 5.2;
  sign.add(board);
  for (const x of [-2.6, 2.6]) { const o = new T.Mesh(new T.CylinderGeometry(0.11, 0.11, 6.4, 8), post); o.position.set(x, 3.2, -0.12); sign.add(o); }
  sign.traverse((o) => { o.castShadow = true; });
  scene.add(sign);
  let drawn = null;
  function paint(s) {
    if (drawn === s) return;
    drawn = s;
    const g = cv.getContext('2d'), font = '"Pretendard Variable", Pretendard, "Malgun Gothic", sans-serif';
    g.fillStyle = s.kind === 'end' ? '#c93f28' : '#0f6b4c'; g.fillRect(0, 0, 768, 288);
    g.strokeStyle = '#fff'; g.lineWidth = 8; g.beginPath(); g.roundRect(16, 16, 736, 256, 22); g.stroke();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    let size = 104;
    do { g.font = `700 ${size}px ${font}`; size -= 4; } while (g.measureText(s.name).width > 660 && size > 40);
    g.fillText(s.name, 384, s.kind === 'end' ? 122 : 148);
    if (s.kind === 'end') { g.font = `600 54px ${font}`; g.fillText('도착', 384, 216); }
    tex.needsUpdate = true;
  }

  // 쉴 곳: 옆길, 주차장, 건물. 휴게소와 졸음쉼터가 다르게 생겼다.
  const ramp = strip(44, '#4a544e', 0.046);
  { const x = []; for (let i = 1; i < 44; i++) { const k = i * 2; x.push(k - 2, k - 1, k, k - 1, k + 1, k); } ramp.geometry.setIndex(x); }
  const yard = new T.Group(), store = new T.Group(), hut = new T.Group();
  const block = (g, w, h, d, x, y, z, m) => { const o = new T.Mesh(new T.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  const lineMat = flat('#f4f1e4'), roofMat = flat('#d8754f'), wood = flat('#a9774d'), wallMat = flat('#fff7e6'), paneMat = flat('#7fa3b1');
  block(yard, 15, 0.1, 26, 16.6, 0, 0, flat('#58635c')).castShadow = false;
  for (let i = 0; i < 5; i++) block(yard, 5, 0.02, 0.14, 15.6, 0.07, -8 + i * 4, lineMat).castShadow = false;
  const other = [makeCar('#6fa3c4'), makeCar('#e9ece6')];
  other[0].position.set(15.6, 0, -6); other[1].position.set(15.6, 0, 2.1);
  other.forEach((c) => { c.rotation.y = -Math.PI / 2; });
  store.add(...other);
  block(store, 7.5, 4, 17, 25.6, 2, -2, wallMat);
  block(store, 8.6, 0.6, 18.4, 25.4, 4.3, -2, roofMat);
  block(store, 0.1, 1.7, 14.5, 21.8, 1.7, -2, paneMat);
  block(store, 1.9, 0.16, 15.5, 21, 3.1, -2, roofMat);
  for (const [x, z] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) block(hut, 0.2, 2.6, 0.2, 20 + x, 1.3, -3 + z, wood);
  const cap = new T.Mesh(new T.ConeGeometry(4.2, 1.6, 4).rotateY(Math.PI / 4), flat('#5d9763')); cap.position.set(20, 3.4, -3); cap.castShadow = true; hut.add(cap);
  block(hut, 2.6, 0.18, 0.7, 20, 0.6, -3, wood); block(hut, 0.7, 0.18, 2.6, 21.2, 0.6, -3, wood);
  yard.add(store, hut);
  scene.add(yard);
  const ease = (t) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };
  // 쉴 곳에서 u만큼 떨어진 자리의 옆길 위치(오른쪽으로 벗어난 거리)
  const aside = (v) => 8.6 * (ease((v + 29) / 20) - ease((v - 9) / 20));

  // 굽은 길 모양. 흔들림이 클수록 좌우로 크게 휜다.
  const W1 = 34, W2 = 57;
  const f = (u) => Math.sin(u / W1) + 0.8 * Math.sin(u / W2 + 1.3), df = (u) => Math.cos(u / W1) / W1 + (0.8 * Math.cos(u / W2 + 1.3)) / W2, ddf = (u) => -Math.sin(u / W1) / W1 ** 2 - (0.8 * Math.sin(u / W2 + 1.3)) / W2 ** 2;
  let r = null, land = [], shore = [], show = [], K = 3;
  function setRoute(next) {
    r = next; K = r.pace;
    // 쉴 곳이 촘촘하면 서로 겹치므로 솎는다. 고른 곳과 도착지는 늘 남긴다.
    show = r.signs.filter((s) => s.stop || s.kind === 'end');
    for (const s of r.signs) if (!show.includes(s) && show.every((o) => Math.abs(o.at - s.at) * K > (o.stop ? 100 : 70))) show.push(s);
    show.sort((a, b) => a.at - b.at);
    land = Array(r.min).fill(120); shore = Array(r.min).fill(0);
    if (!r.pts || !relief) return;
    // 1분마다 둘레 땅의 높이와, 길 옆 6km에 바다가 있는지 본다
    const raw = [], sh = [];
    for (let m = 0; m < r.min; m++) {
      const p = r.pts[m * 2], b = r.pts[Math.min(r.pts.length - 1, m * 2 + 6)], a = r.pts[Math.max(0, m * 2 - 6)];
      const hx = (b[0] - a[0]) * COS, hy = b[1] - a[1], n = Math.hypot(hx, hy) || 1;
      const see = (s, km) => [p[0] + ((hy / n) * s * km) / (KM * COS), p[1] - ((hx / n) * s * km) / KM];
      let top = 0;
      for (const s of [-1, 1]) for (const km of [4, 9]) top = Math.max(top, relief.sample(...see(s, km)));
      raw.push(top);
      const wet = [-1, 1].map((s) => (relief.sample(...see(s, 6)) < 0 && relief.sample(...see(s, 11)) < 0 ? 1 : 0));
      sh.push(wet[1] - wet[0]);
    }
    const blur = (a, w) => a.map((_, i) => { const l = a.slice(Math.max(0, i - w), i + w + 1); return l.reduce((x, y) => x + y, 0) / l.length; });
    land = blur(raw, 3); shore = blur(sh, 2);
  }
  return {
    scene, cam, setRoute,
    place(m, w, h, sk, calm) {
      const D = m * K, bend = Math.max(0.1, at(r.side, m)) * 13, high = clamp(at(land, m) / 900, 0, 1), coast = at(shore, m);
      const cx = (s) => bend * (f(D + s) - f(D) - df(D) * s), dx = (s) => bend * (df(D + s) - df(D));
      const line = (mesh, list, a, b) => { const p = mesh.geometry.attributes.position; list.forEach((s, i) => { const t = dx(s), n = Math.hypot(1, t), x = cx(s); p.setXYZ(i * 2, x + a / n, mesh.userData.y, -s + (a * t) / n); p.setXYZ(i * 2 + 1, x + b / n, mesh.userData.y, -s + (b * t) / n); }); p.needsUpdate = true; };
      const S = Array.from({ length: NR }, (_, i) => S0 + (S1 - S0) * (i / (NR - 1)) ** 1.25);
      line(road, S, -4, 4); line(shoulder, S, -4.9, 4.9); line(left, S, -3.75, -3.6); line(right, S, 3.6, 3.75);
      const first = Math.floor((D - 12) / 7), ds = [];
      for (let i = 0; i < NDASH; i++) { const s = (first + i) * 7 - D; ds.push(s, s + 3.4); }
      line(dash, ds, -0.1, 0.1);
      // 길가
      for (const b of banks) b.count = 0;
      const from = Math.floor((D - 10) / 4), to = Math.ceil((D + 150) / 4);
      const seen = show.filter((s) => s.at * K - D > (s.kind === 'end' ? -7 : -30) && s.at * K - D < 150);
      // 고른 곳끼리 붙어 있으면 더 가까운 쪽을 그린다
      const next = seen.reduce((a, s) => (a && s.stop && Math.abs(s.at * K - D) < Math.abs(a.at * K - D) ? s : a), seen[0]), ns = next ? next.at * K - D : -999;
      const rest = next && next.kind !== 'end', ss = rest ? ns - 34 : ns; // 표지판은 옆길보다 먼저 나온다
      for (let i = from; i <= to; i++) for (const sd of [-1, 1]) for (const row of [0, 1]) {
        const k = i * 4 + (sd + 1) + row, a = hash(k, 1), b = hash(k, 2), c = hash(k, 3), s = i * 4 - D + b * 2, off = row ? 17 + c * 26 : 7.5 + c * 7;
        if (coast * sd > 0.25 && off > 11) continue;
        if (sd > 0 && ((s > ss - 16 && s < ss + 3 && off < 17) || (rest && s > ns - 32 && s < ns + 31 && off < (s > ns - 15 && s < ns + 17 ? 34 : 15)))) continue; // 표지판과 쉴 곳 앞은 비운다
        const x = cx(s) + sd * off, z = -s, turn = b * 6.28, size = 0.85 + b * 0.6;
        // 도시에서 떠날 때는 처음 얼마 동안 건물이 늘어선다
        if (r.city && i * 4 < 90) {
          if (row) { if (i % 2 === 0 && s > 6) { const far = 17 + c * 9, wide = 5.5 + b * 2.5; put(tower, cx(s) + sd * far, z, 0, wide, 7 + hash(k, 5) * 15, TOWER[Math.floor(hash(k, 6) * 4)]); } }
          else if (i % 3 === 0) { const g = GREEN[Math.floor(c * 4)], X2 = cx(s) + sd * 7.5; put(trunk, X2, z, turn, 0.8, 0.8, BARK); put(round, X2, z, turn, 0.8, 0.8, g); }
          continue;
        }
        const p = 0.3 + high * 0.55;
        if (a < p) {
          put(trunk, x, z, turn, size, size, BARK);
          if (b < 0.15 + high * 0.8) { const g = PINE[Math.floor(c * 3)]; put(pine, x, z, turn, size, size, g); put(pine2, x, z, turn, size, size, g); }
          else { const g = GREEN[Math.floor(c * 4)]; put(round, x, z, turn, size, size, g); put(puff, x, z, turn, size, size, g); }
        } else if (a < p + 0.14) put(bush, x, z, turn, size, size, GREEN[Math.floor(c * 4)]);
        else if (row && a > 0.955 && high < 0.5) { const q = sd > 0 ? -0.5 : 0.5; put(wall, x, z, q, 1.1, 1.1, WALL[Math.floor(b * 3)]); put(roof, x, z, q, 1.1, 1.1, ROOF[Math.floor(c * 3)]); }
      }
      for (const b of banks) { b.instanceMatrix.needsUpdate = true; b.instanceColor.needsUpdate = true; }
      // 표지판
      yard.visible = ramp.visible = !!rest;
      if (rest) {
        const t = -Math.atan(dx(ns)), list = Array.from({ length: 44 }, (_, i) => ns - 29 + (58 * i) / 43);
        yard.position.set(cx(ns), 0, -ns); yard.rotation.y = t;
        store.visible = next.kind === 'rest'; hut.visible = !store.visible;
        const p = ramp.geometry.attributes.position;
        list.forEach((s, i) => { const c = 1.8 + aside(s - ns), t2 = dx(s), n = Math.hypot(1, t2); [c - 2.1, c + 2.1].forEach((o, j) => p.setXYZ(i * 2 + j, cx(s) + o / n, 0.046, -s + (o * t2) / n)); });
        p.needsUpdate = true;
      }
      sign.visible = !!next && ss > -7;
      if (next) { paint(next); sign.position.set(cx(ss) + 9, 0, -ss); sign.rotation.y = -Math.atan(dx(ss)) - 0.14; }
      // 바다
      sea.visible = Math.abs(coast) > 0.05;
      sea.position.x = Math.sign(coast) * (mix(150, 19, clamp(Math.abs(coast) * 1.4, 0, 1)) + 200); sea.position.z = -200;
      // 빛
      fog.color.copy(sk.low); sun.intensity = sk.sun; hemi.intensity = sk.amb; ground.material.color.copy(sk.ground).lerp(C('#9fbf86'), high * 0.35 * (1 - sk.night)); beam.intensity = sk.night * 90;
      const hill = C('#8fb09a').lerp(C('#1f2e46'), sk.night);
      for (const g of ridges) { g.scale.y = g.userData.tall * (0.35 + high * 1.5); g.position.x = -bend * df(D) * 130 * (1 - g.userData.fade * 0.6); g.material.color.copy(hill).lerp(sk.low, g.userData.fade); }
      cloud.opacity = mix(0.9, 0.12, sk.night);
      clouds.forEach((g, k) => { g.position.x = ((((k * 74 - m * 1.2 - bend * df(D) * 60) % 444) + 444) % 444) - 222; });
      // 자동차와 카메라. 굽은 길에서는 화면도 함께 기운다.
      const pull = calm ? 0 : clamp(bend * ddf(D) * 60, -1, 1);
      // 쉬기로 고른 곳이면 옆길로 빠진다
      const out = rest && next.stop ? aside(-ns) : 0, yaw = rest && next.stop ? (aside(-ns + 0.5) - aside(-ns - 0.5)) : 0;
      car.position.set(1.8 + out, 0, 0); car.rotation.set(0, -bend * ddf(D) * 5 - Math.atan(yaw), -pull * 0.07);
      cam.aspect = w / h; cam.fov = w < h * 1.15 ? 52 : 40; cam.setViewOffset(w, h, 0, h * 0.075, w, h);
      cam.position.set(0.9 - pull * 1.1 + out * 0.8, 5.2 + out * 0.08, 14.5);
      cam.lookAt(1.2 + out * 0.95 + bend * (f(D + 24) - f(D) - df(D) * 24) * 0.35, 1.6, -14);
      cam.rotateZ(pull * 0.075);
      cam.updateProjectionMatrix();
    },
  };
}

export async function createStage(box, canvas, tags) {
  const three = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
  three.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  three.shadowMap.enabled = true; three.shadowMap.type = T.PCFSoftShadowMap;
  three.autoClear = false;
  let relief = null;
  try { const r = await fetch('data/relief.json'); if (r.ok) relief = new Relief(await r.json()); } catch (e) { /* 높이 자료가 없으면 지도 없이 달리는 장면만 보여 준다 */ }
  const ride = rideScene(relief), map = relief ? mapScene(relief) : null;
  // 하늘은 장면 뒤에 직접 칠한다
  const air = document.createElement('canvas'); air.width = 2; air.height = 256;
  const airTex = new T.CanvasTexture(air); airTex.colorSpace = T.SRGBColorSpace;
  ride.scene.background = airTex; if (map) map.scene.background = airTex;
  let airKey = '';
  function paintSky(top, low, stop) {
    if (airKey === top + low + stop) return;
    airKey = top + low + stop;
    const g = air.getContext('2d'), l = g.createLinearGradient(0, 0, 0, 256);
    l.addColorStop(0, top); l.addColorStop(stop, low); g.fillStyle = l; g.fillRect(0, 0, 2, 256);
    airTex.needsUpdate = true;
  }
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let mode = 'ride', route = null, m = 0, hour = 12, w = 0, h = 0, wait = 0, stale = false;
  function draw() {
    wait = 0;
    if (!route || !w) return;
    const sk = sky(hour), css = (c) => `#${c.getHexString()}`;
    paintSky(css(sk.top), css(sk.low), mode === 'ride' ? 0.42 : 1);
    box.classList.toggle('night', sk.night > 0.5);
    three.clear();
    if (mode === 'map') {
      if (stale) { map.setRoute(route); stale = false; }
      map.place(m, w, h, 34, 46);
      three.render(map.scene, map.cam); three.clearDepth(); three.render(map.over, map.cam);
      // 위쪽에 있는 곳은 이름을 위에, 아래쪽은 아래에 붙인다. 아래 단추에 가리면 옆에 붙인다.
      const at2 = map.spots(w, h);
      at2.forEach(([x, y], i) => { const t = tags[i], half = t.offsetWidth / 2 + 8, other = at2[1 - i], above = y < other[1] || (y === other[1] && i); const beside = !above && y + 12 + t.offsetHeight > h - 66 && (x - half < 186 || x + half > w - 134), X = beside ? x + (x >= other[0] ? 1 : -1) * (half + 6) : x;
        t.style.transform = `translate(${clamp(X, half, w - half).toFixed(1)}px, ${(beside ? Math.min(y, h - 68 - t.offsetHeight / 2) : y + (above ? -14 : 12)).toFixed(1)}px) translate(-50%, ${beside ? '-50%' : above ? '-100%' : '0'})`; });
    } else { ride.place(m, w, h, sk, calm.matches); three.render(ride.scene, ride.cam); }
  }
  const ask = () => { if (!wait) wait = requestAnimationFrame(draw); };
  const fit = () => { const b = box.getBoundingClientRect(); if (Math.abs(b.width - w) < 1 && Math.abs(b.height - h) < 1) return; w = b.width; h = b.height; three.setSize(w, h, false); ask(); };
  new ResizeObserver(fit).observe(box);
  calm.addEventListener('change', ask);
  let grab = null;
  canvas.addEventListener('pointerdown', (e) => { if (mode === 'map') { grab = e.clientX; canvas.setPointerCapture(e.pointerId); } });
  canvas.addEventListener('pointermove', (e) => { if (grab === null) return; map.turn((grab - e.clientX) * 0.006); grab = e.clientX; ask(); });
  for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => { grab = null; });
  fit();
  return {
    hasMap: () => !!(map && route && route.pts),
    setRoute(r) { route = r; ride.setRoute(r); stale = true; if (!(map && r.pts) && mode === 'map') this.mode('ride'); ask(); },
    set(minute, hh) { m = minute; hour = hh; ask(); },
    mode(x) { mode = x === 'map' && this.hasMap() ? 'map' : 'ride'; box.dataset.mode = mode; ask(); return mode; },
    draw,
  };
}
