// 입체 장면 세 개. 'ride'는 자동차 뒤에서 본 길, 'map'은 실제 땅 높이로 만든 지도, 'end'는 도착지의 실제 땅 모양이다.
// app.js가 길과 위치를 넘겨주면 그린다. 이 파일을 못 불러와도 그래프는 그대로 쓸 수 있다.
import * as T from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), mix = (a, b, t) => a + (b - a) * t;
const C = (h) => new T.Color(h);
const hash = (i, k) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };
const flat = (color, more) => new T.MeshLambertMaterial({ color, flatShading: true, ...more });
// 분마다 하나씩 있는 값 사이를 매끄럽게 잇는다. 곧은 선으로 이으면 분이 바뀔 때마다 기울기가
// 계단처럼 바뀌어, 차가 차로를 옮길 때 방향이 뚝뚝 꺾인다. 이 곡선은 기울기까지 이어진다.
const at = (a, m) => {
  const n = a.length - 1, i = clamp(Math.floor(m), 0, n), t = clamp(m - i, 0, 1);
  const p0 = a[Math.max(0, i - 1)], p1 = a[i], p2 = a[Math.min(n, i + 1)], p3 = a[Math.min(n, i + 2)];
  return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
};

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
    // 길. 졸리기 쉬운 구간에 색을 칠한다.
    pts = r.pts.map(([lon, lat]) => [wx(lon), Math.max(0, g.sample(lon, lat, up)) + 0.06, wz(lat)]);
    const m = (i) => i / 2, inside = (l, x) => l.some((s) => x >= s.a && x <= s.b), hot = { d: C('#2f62a3'), n: C('#2b332e'), w: C('#ffffff') };
    hold.add(ribbon(pts, 0.2, pts.map(() => hot.w), 4));
    hold.add(ribbon(pts.map((p) => [p[0], p[1] + 0.005, p[2]]), 0.115, pts.map((_, i) => (inside(r.hard.drive, m(i)) ? hot.d : hot.n)), 5));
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

// 지도에 적혀 있지 않은 모습: 기와집이 많은 곳, 색색 마을, 나무가 드문 분화구
const LOOK = { jeonju: 'hanok', gyeongju: 'hanok', bulguksa: 'hanok', changdeok: 'hanok', gamcheon: 'color', seongsan: 'bare' };

// ---- 도착지 장면: 실제 땅 높이와 지도(tools/spots.js가 만든다) ----
function spotScene() {
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(30, 1, 0.5, 140), hold = new T.Group(), RAD = 10;
  const sun = new T.DirectionalLight('#fff3dc', 2.4), hemi = new T.HemisphereLight('#ffffff', '#b9c4a8', 1.8);
  sun.position.set(-9, 11, 6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 32 });
  sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.03;
  scene.add(sun, hemi, hold);
  const car = makeCar(); car.scale.setScalar(0.24); scene.add(car);
  const pin = new T.Vector3(), mark = new T.Vector3(), glow = []; // mark: 여행지 이름표 자리
  // 강 가운데 바위. 아래는 넓고 위로 갈수록 좁아지며, 꼭대기 쪽에 풀과 소나무가 있다.
  function crag(w, tall, d, k) {
    const A = 11, R = [[-0.25, 1], [0, 0.96], [0.16, 0.86], [0.36, 0.68], [0.58, 0.5], [0.8, 0.3], [0.94, 0.13]], pos = [], col = [];
    const at = (r, a) => { const q = R[r][1] * (0.84 + 0.32 * hash((a % A) + r * 17, k)), t = ((a + (r % 2) / 2) / A) * Math.PI * 2; return [(Math.cos(t) * q * w) / 2, (R[r][0] + (r > 1 ? (hash((a % A) + r * 5, k + 3) - 0.5) * 0.09 : 0)) * tall, (Math.sin(t) * q * d) / 2]; };
    const face = (a, b, c, up, n) => { const f = C(up > 0.5 && hash(n, k + 7) < up ? '#7f9c63' : ['#b9b2a2', '#a49d8f', '#c6bfae'][Math.floor(hash(n, k + 9) * 3)]); for (const p of [a, b, c]) { pos.push(...p); col.push(f.r, f.g, f.b); } };
    for (let r = 0; r + 1 < R.length; r++) for (let a = 0; a < A; a++) {
      const s = r % 2, p = at(r, a), q = at(r, a + 1), x = at(r + 1, a), y = at(r + 1, a + 1);
      if (s) { face(p, x, y, R[r][0], r * 40 + a); face(p, y, q, R[r][0], r * 40 + a + 20); } else { face(p, x, q, R[r][0], r * 40 + a); face(q, x, y, R[r][0], r * 40 + a + 20); }
    }
    for (let a = 0; a < A; a++) face(at(R.length - 1, a), [0, tall, 0], at(R.length - 1, a + 1), 0.7, 900 + a);
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
    return new T.Mesh(g, flat('#ffffff', { vertexColors: true, side: T.DoubleSide }));
  }
  // 육각 정자
  function arbor(s) {
    const g = new T.Group(), put = (geo, color, y) => { const m = new T.Mesh(geo, flat(color)); m.position.y = y * s; g.add(m); return m; };
    put(new T.CylinderGeometry(0.5 * s, 0.55 * s, 0.5 * s, 6), '#cfc7b4', -0.1);
    for (let i = 0; i < 6; i++) { const m = put(new T.CylinderGeometry(0.06 * s, 0.06 * s, 0.75 * s, 5), '#c8583c', 0.5), t = (i / 6) * Math.PI * 2; m.position.x = Math.sin(t) * 0.4 * s; m.position.z = Math.cos(t) * 0.4 * s; }
    put(new T.ConeGeometry(0.85 * s, 0.5 * s, 6), '#6d7a80', 1.1);
    return g;
  }
  // glow: 밤에 불이 켜지는 재료
  let az = 0, base = 0, peaks = [], ready = false, job = 0, low0 = 0.6, near = 0; // near: 바위처럼 작은 볼거리는 끝까지 가까이서 보여 준다
  const cut = (m) => {
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vDisc;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDisc = position.xz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vDisc;').replace('void main() {', `void main() {\nif (dot(vDisc, vDisc) > ${(RAD * RAD).toFixed(1)}) discard;`);
    };
    return m;
  };
  async function load(j) {
    const id = ++job, img = new Image(); img.src = j.img; await img.decode();
    if (id !== job) return false; // 그사이 다른 곳을 골랐다
    ready = false; glow.length = 0;
    hold.traverse((o) => { if (o.geometry) { o.geometry.dispose(); if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
    hold.clear();
    const tex = new T.Texture(img); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8; tex.needsUpdate = true;
    const N = j.n, V = N + 1, bin = atob(j.h), h = new Float32Array(V * V);
    let lo = 1e9, hi = 0;
    for (let i = 0; i < h.length; i++) { h[i] = (bin.charCodeAt(i * 2) + bin.charCodeAt(i * 2 + 1) * 256) / 4; lo = Math.min(lo, h[i]); hi = Math.max(hi, h[i]); }
    // 낮은 땅은 높낮이가 보이도록 조금 더 키운다(1.5~2.4배)
    const S = 20 / j.km, up = S * clamp(1.9 / (((hi - lo) / 1000) * S), 1.5, 2.4) / 1000;
    const y = (c, r) => (h[clamp(r, 0, N) * V + clamp(c, 0, N)] - lo) * up;
    const Y = (x, z) => { const c = ((x + 10) / 20) * N, r = ((z + 10) / 20) * N, i = Math.floor(c), k = Math.floor(r), u = c - i, w = r - k; return mix(mix(y(i, k), y(i + 1, k), u), mix(y(i, k + 1), y(i + 1, k + 1), u), w); };
    const g = new T.PlaneGeometry(20, 20, N, N).rotateX(-Math.PI / 2), p = g.attributes.position, col = [];
    for (let r = 0; r < V; r++) for (let c = 0; c < V; c++) {
      p.setY(r * V + c, y(c, r));
      // 가파른 곳은 바위처럼 조금 어둡게, 높은 곳은 밝게
      const steep = clamp(Math.hypot(y(c + 1, r) - y(c - 1, r), y(c, r + 1) - y(c, r - 1)) / (40 / N) - 0.55, 0, 1), big = clamp((hi - lo - 150) / 350, 0, 1), t = (h[r * V + c] - lo) / Math.max(1, hi - lo);
      // 산은 골짜기를 짙게, 봉우리를 밝게 칠해 높낮이가 보이게 한다
      col.push((1 - steep * 0.14) * mix(1, mix(0.78, 1.42, t), big), (1 - steep * 0.2) * mix(1, mix(0.9, 1.14, t), big), (1 - steep * 0.1) * mix(1, mix(0.82, 1.3, t), big));
    }
    g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
    const land = new T.Mesh(g, cut(new T.MeshLambertMaterial({ map: tex, vertexColors: true })));
    land.receiveShadow = land.castShadow = true; hold.add(land);
    // 판의 옆면
    const sp = [], sc = [], si = [], M = 240, dry = C('#8c7f62'), dry2 = C('#6f644d'), wet = C('#6fb4c8'), wet2 = C('#5599b0');
    for (let i = 0; i <= M; i++) {
      const a = (i / M) * Math.PI * 2, x = Math.cos(a) * RAD, z = Math.sin(a) * RAD, q = Y(x, z), sea = lo === 0 && q < 0.004;
      const k = sea ? wet : dry, l = sea ? wet2 : dry2;
      sp.push(x, q, z, x, -0.8, z); sc.push(k.r, k.g, k.b, l.r, l.g, l.b);
      if (i) { const n = i * 2; si.push(n - 2, n, n - 1, n - 1, n, n + 1); }
    }
    const rim = new T.BufferGeometry();
    rim.setAttribute('position', new T.Float32BufferAttribute(sp, 3)); rim.setAttribute('color', new T.Float32BufferAttribute(sc, 3)); rim.setIndex(si); rim.computeVertexNormals();
    hold.add(new T.Mesh(rim, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })));
    // 건물과 나무
    const X = (v) => v / 50 - 10, one = new T.Matrix4(), Q = new T.Quaternion(), P = new T.Vector3(), Z = new T.Vector3(), UP = new T.Vector3(0, 1, 0);
    const many = (geo, mat, n) => { const m = new T.InstancedMesh(geo, mat, Math.max(1, n)); m.count = 0; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.setColorAt(0, C('#fff')); hold.add(m); return m; };
    const add = (m, x, yy, z, t, a, b, c, color) => { one.compose(P.set(x, yy, z), Q.setFromAxisAngle(UP, t), Z.set(a, b, c)); m.setMatrixAt(m.count, one); m.setColorAt(m.count++, color); };
    const lit = flat('#ffffff', { emissive: '#ffcf7a', emissiveIntensity: 0 }); glow.push(lit);
    const WALL = ['#fffaf0', '#f2e6d2', '#e7ebe6', '#f6ddc6', '#dfe6e8'].map(C), ROOF = ['#d8754f', '#5b7f96', '#c9904b', '#7a9a6a', '#b85f4a'].map(C), TILE = C('#4d565a'), WOOD = C('#e9dcc4'), PINE = ['#4f8a5b', '#5d9763', '#467c54', '#6fa552'].map(C), BARK = C('#efe2c4');
    const body = many(new T.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), lit, j.homes.length), roof = many(new T.ConeGeometry(0.7072, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0), flat('#ffffff'), j.homes.length);
    j.homes.forEach(([hx, hz, w, d, t, tall, old], i) => {
      const x = X(hx), z = X(hz), least = 0.05, a = Math.max(least, (w / 1000) * S), c = Math.max(least, (d / 1000) * S), b = Math.max(0.04, (tall / 1000) * S * 1.25), yy = Y(x, z) - 0.02, turn = (-t * Math.PI) / 180, tile = old || (j.look === 'hanok' && tall < 9);
      add(body, x, yy, z, turn, a, b + 0.02, c, tile ? WOOD : j.look === 'color' ? C(['#f4a7a0', '#f7d27c', '#9fd0c8', '#a9c8ea', '#fbf3e4', '#f0b98a'][i % 6]) : WALL[Math.floor(hash(i, 1) * 5)]);
      if (tile || (tall < 9 && w < 26)) add(roof, x, yy + b + 0.02, z, turn, a * (tile ? 1.28 : 1.1), Math.min(a, c) * (tile ? 0.42 : 0.34), c * (tile ? 1.28 : 1.1), tile ? TILE : ROOF[Math.floor(hash(i, 2) * 5)]);
    });
    const tree = many(new T.ConeGeometry(0.1, 0.32, 6).translate(0, 0.16, 0), flat('#ffffff'), j.trees.length / 2);
    for (let i = 0; i < j.trees.length; i += j.look === 'bare' ? 14 : 2) { const x = X(j.trees[i]), z = X(j.trees[i + 1]), s = 0.7 + hash(i, 4) * 0.7; add(tree, x, Y(x, z) - 0.01, z, 0, s, s, s, PINE[Math.floor(hash(i, 5) * 4)]); }
    // 성벽
    const seg = [];
    for (const w of j.walls) for (let i = 2; i < w.length; i += 2) seg.push([X(w[i - 2]), X(w[i - 1]), X(w[i]), X(w[i + 1])]);
    const wall = many(new T.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), flat('#ffffff'), seg.length);
    for (const [x0, z0, x1, z1] of seg) add(wall, (x0 + x1) / 2, Math.min(Y(x0, z0), Y(x1, z1)) - 0.02, (z0 + z1) / 2, -Math.atan2(z1 - z0, x1 - x0), Math.hypot(x1 - x0, z1 - z0) + 0.02, 0.13, 0.07, BARK);
    let px = X(j.at[0]), pz = X(j.at[1]); const far = Math.hypot(px, pz); if (far > 9) { px *= 9 / far; pz *= 9 / far; }
    // 입구 좌표가 물 위에 찍힌 곳은 가장 가까운 뭍으로 옮긴다
    const onLand = (c, r) => [0, 1, -1].every((i) => h[clamp(r + i, 0, N) * V + clamp(c, 0, N)] >= 1.5 && h[clamp(r, 0, N) * V + clamp(c + i, 0, N)] >= 1.5), gc = Math.round(((px + 10) / 20) * N), gr = Math.round(((pz + 10) / 20) * N);
    if (lo === 0 && !onLand(gc, gr)) {
      let near = 1e9;
      for (let r = 0; r < V; r++) for (let c = 0; c < V; c++) { const q = (c - gc) ** 2 + (r - gr) ** 2; if (q < near && onLand(c, r)) { near = q; px = (c / N) * 20 - 10; pz = (r / N) * 20 - 10; } }
    }
    pin.set(px, Y(px, pz) + 0.02, pz);
    base = (j.az * Math.PI) / 180; az = 0; low0 = hi - lo > 350 ? 0.52 : 0.66;
    sun.position.set(Math.sin(base - 1.75) * 12, 9, Math.cos(base - 1.75) * 12); // 옆에서 비춰 그늘이 지게 한다
    mark.copy(pin); near = j.rocks ? 1 : 0; car.scale.setScalar(near ? 0.15 : 0.24);
    // 바위는 실제 자리와 윤곽 크기를 따르되 잘 보이게 두 배쯤 키우고, 겹치지 않게 사이도 벌린다
    if (j.rocks) {
      const [mx, mz] = j.rocks[0], big = 1.9, gap = 1.75;
      j.rocks.forEach(([rx, rz, w, d, t, tall, hut], i) => {
        const x = X(mx + (rx - mx) * gap), z = X(mz + (rz - mz) * gap), a = (w / 1000) * S * big, c = (d / 1000) * S * big, b = tall * up * 2.4, yy = Y(X(rx), X(rz));
        const one = crag(a, b, c, i + 1); one.position.set(x, yy, z); one.rotation.y = (-t * Math.PI) / 180; hold.add(one);
        for (let n = 0; n < (hut ? 7 : 3); n++) { const q = hash(n, i + 20) * Math.PI * 2, m = 0.1 + hash(n, i + 30) * 0.12, tr = new T.Mesh(new T.ConeGeometry(0.06, 0.17, 6).translate(0, 0.085, 0), flat(PINE[n % 4])); tr.position.set(x + Math.cos(q) * a * m, yy + b * (0.93 - m * 1.6), z + Math.sin(q) * c * m); hold.add(tr); }
        if (hut) { const h2 = arbor(0.2), q = base + 0.95; h2.position.set(x + Math.sin(q) * a * 0.4, yy + b * 0.4, z + Math.cos(q) * a * 0.4); hold.add(h2); mark.set(x, yy + b + 0.12, z); }
      });
      hold.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && o.material.flatShading) o.castShadow = o.receiveShadow = true; });
    }
    car.position.copy(pin); car.rotation.y = base + 0.7;
    peaks = j.peaks.filter((q) => !j.rocks && /(봉|산|단|대|암|바위|오름|령|정상|\))$/.test(q[0])).slice(0, 2).map(([n, a, b, t]) => ({ text: t ? `${n} ${t.toLocaleString()}m` : n, p: new T.Vector3(X(a), Y(X(a), X(b)) + 0.05, X(b)) }));
    ready = true;
    return true;
  }
  const v = new T.Vector3(), eye = new T.Vector3(), aim = new T.Vector3(), ease = (t) => t * t * (3 - 2 * t);
  return {
    scene, cam, load, turn(d) { az += d; }, ready: () => ready, peaks: () => peaks, clear() { ready = false; },
    // t는 0(자동차 가까이)에서 1(전체 모습)
    place(w, h, sk, t, top, low) {
      sun.intensity = sk.sun; hemi.intensity = sk.amb * 1.05; for (const m of glow) m.emissiveIntensity = sk.night * 0.26;
      const k = ease(t), half = (cam.fov * Math.PI) / 360, room = (h - top - low) / h, d = mix(9, Math.max((RAD * 0.7) / (Math.tan(half) * room), (RAD * 0.98) / (Math.tan(half) * (w / h))) * (near ? 0.44 : 1), k), e = mix(near ? 0.5 : 0.34, near ? 0.5 : low0, k), a = base + az + (1 - k) * 0.7;
      aim.copy(mark).multiplyScalar(near || 1 - k);
      if (near) aim.add(v.set(Math.sin(a) * 1.5, -0.4, Math.cos(a) * 1.5)); // 단추에 가리지 않게 바위를 화면 위쪽에 둔다
      eye.set(Math.sin(a) * Math.cos(e) * d, Math.sin(e) * d, Math.cos(a) * Math.cos(e) * d).add(aim);
      cam.aspect = w / h; cam.position.copy(eye); cam.lookAt(aim); cam.setViewOffset(w, h, 0, -(top - low) / 2, w, h);
    },
    spots(w, h) { return [mark, ...peaks.map((q) => q.p)].map((q) => { v.copy(q).project(cam); return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h]; }); },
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
  const road = strip(NR, '#4a544e', 0.05), shoulder = strip(NR, '#e9ead9', 0.04), left = strip(NR, '#f4f1e4', 0.07), right = strip(NR, '#f4f1e4', 0.07), dash = strip(NDASH * 2, '#f2c230', 0.07), laneL = strip(NDASH * 2, '#f4f1e4', 0.07), laneR = strip(NDASH * 2, '#f4f1e4', 0.07);
  // 고속도로의 가운데 담과 난간, 산길 옆 비탈
  const mid = strip(NR, '#d9d8cc', 0), midL = strip(NR, '#c6c5b8', 0), midR = strip(NR, '#c6c5b8', 0), railL = strip(NR, '#cfd4d2', 0), railR = strip(NR, '#cfd4d2', 0), bankS = strip(NR, '#9dbd76', 0), bankT = strip(NR, '#9dbd76', 0);
  bankS.geometry.attributes.normal.array.forEach((_, i, a) => { a[i] = [0.75, 0.66, 0][i % 3]; });
  for (const m of [road, shoulder, left, right, mid, midL, midR, railL, railR, bankS, bankT]) { const x = []; for (let i = 1; i < NR; i++) { const k = i * 2; x.push(k - 2, k - 1, k, k - 1, k + 1, k); } m.geometry.setIndex(x); }
  { const x = []; for (let i = 0; i < NDASH; i++) { const k = i * 4; x.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } for (const m of [dash, laneL, laneR]) m.geometry.setIndex(x); }
  // 다른 차. 거리로 자리를 정하므로 뒤로 끌어도 어긋나지 않는다.
  const traffic = ['#6fa3c4', '#e9ece6', '#7d8a86', '#d8754f', '#e9ece6', '#5d7f9c', '#f4f1e4'].map((c) => { const o = makeCar(c); scene.add(o); return o; });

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
  let lift = 0; // 비탈 위에 놓을 높이
  const put = (b, x, z, turn, sx, sy, color) => { if (b.count >= MAX) return; M.compose(P.set(x, lift, z), Q.setFromAxisAngle(UP, turn), Z.set(sx, sy, sx)); b.setMatrixAt(b.count, M); b.setColorAt(b.count++, color); };

  // 눈 붙일 곳 한 벌: 표지판, 옆길, 주차장, 건물. 앞뒤 눈 붙일 곳이 함께 보일 수 있어 세 벌을 돌려 쓴다.
  const post = flat('#8b9690'), lineMat = flat('#f4f1e4'), roofMat = flat('#d8754f'), wood = flat('#a9774d'), wallMat = flat('#fff7e6'), paneMat = flat('#7fa3b1'), NP = 60;
  function makeBay() {
    const cv = document.createElement('canvas'); cv.width = 768; cv.height = 288;
    const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
    const sign = new T.Group(), board = new T.Mesh(new T.BoxGeometry(8, 3, 0.12), [post, post, post, post, new T.MeshBasicMaterial({ map: tex }), post]);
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
    // 휴게소와 졸음쉼터가 다르게 생겼다
    const ramp = strip(NP, '#4a544e', 0.046), x = [];
    for (let i = 1; i < NP; i++) { const k = i * 2; x.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    ramp.geometry.setIndex(x);
    const yard = new T.Group(), store = new T.Group(), hut = new T.Group();
    const block = (g, w, h, d, x, y, z, m) => { const o = new T.Mesh(new T.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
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
    return { sign, paint, ramp, yard, store, hut };
  }
  const bays = [makeBay(), makeBay(), makeBay()];
  const ease = (t) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };
  // 눈 붙일 곳에서 v만큼 지난 자리에서 옆길로 얼마나 빠졌는지(0~1). 56 앞에서 서서히 빠지기 시작해 56 뒤에 다시 들어온다.
  const EXIT = 56, PARK = 10.6, pull1 = (v) => ease((v + EXIT) / 44) - ease((v - 12) / 44);
  // 깜빡이
  const amber = new T.MeshBasicMaterial({ color: '#ffb02e' }), blink = [-1, 1].map((x) => { const g = new T.Group(); for (const z of [1.99, -1.97]) { const b = new T.Mesh(new T.BoxGeometry(0.42, 0.22, 0.06), amber); b.position.set(x * 0.7, 0.88, z); g.add(b); } car.add(g); return g; });

  // 사고: 튀는 조각과 연기
  const bits = Array.from({ length: 12 }, (_, i) => { const o = new T.Mesh(new T.BoxGeometry(0.16 + 0.2 * hash(i, 1), 0.07, 0.12 + 0.22 * hash(i, 2)), flat(['#f2c230', '#cfd4d2', '#26302b'][i % 3])); o.castShadow = true; o.visible = false; scene.add(o); return o; });
  const smoke = Array.from({ length: 7 }, (_, i) => { const o = new T.Mesh(new T.IcosahedronGeometry(0.55, 1), new T.MeshLambertMaterial({ color: i % 2 ? '#e4e6e2' : '#b9bebb', transparent: true, opacity: 0, depthWrite: false })); o.visible = false; scene.add(o); return o; });
  const VEER = 34; // 사고 자리에서 이만큼 앞부터 차로를 벗어난다

  // 굽은 길 모양. 길이 많이 꺾일수록 좌우로 크게 휜다.
  const W1 = 34, W2 = 57;
  const f = (u) => Math.sin(u / W1) + 0.8 * Math.sin(u / W2 + 1.3), df = (u) => Math.cos(u / W1) / W1 + (0.8 * Math.cos(u / W2 + 1.3)) / W2, ddf = (u) => -Math.sin(u / W1) / W1 ** 2 - (0.8 * Math.sin(u / W2 + 1.3)) / W2 ** 2;
  let r = null, land = [], shore = [], fast = [], steep = [], curve = [], K = 3;
  function setRoute(next) {
    r = next; K = r.pace;
    land = Array(r.min).fill(120); shore = Array(r.min).fill(0);
    const blur = (a, w) => a.map((_, i) => { const l = a.slice(Math.max(0, i - w), i + w + 1); return l.reduce((x, y) => x + y, 0) / l.length; });
    // 길 폭과 달리는 차로가 천천히 바뀌도록 앞뒤로 섞는다. 한 번만 섞으면 꺾은선이 되어
    // 차가 차로를 옮길 때 방향이 분 단위로 뚝뚝 바뀌므로, 절반 크기로 두 번 섞는다.
    const slow = Math.max(1, Math.round(9 / K));
    fast = blur(blur(r.fast, slow), slow); steep = Array(r.min).fill(0); curve = Array(r.min).fill(0);
    if (!r.pts) return;
    // 길이 휘는 정도. 앞뒤 2분 사이에 가는 방향이 얼마나 꺾이는지 본다. 0.64라디안부터 휘기 시작해
    // 1.4라디안에서 가장 크게 휜다(42개 길의 85%와 98% 자리). 모퉁이마다 화면이 튀지 않게 앞뒤 5분을 섞는다.
    const turn = Array.from({ length: r.min }, (_, m) => {
      const i = Math.min(r.pts.length - 1, m * 2), a = r.pts[Math.max(0, i - 4)], b = r.pts[i], c = r.pts[Math.min(r.pts.length - 1, i + 4)];
      let d = Math.atan2(c[1] - b[1], (c[0] - b[0]) * COS) - Math.atan2(b[1] - a[1], (b[0] - a[0]) * COS);
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      return Math.abs(d);
    });
    curve = blur(turn.map((v) => clamp((v - 0.64) / 0.76, 0, 1)), 5);
    if (!relief) return;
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
    land = blur(raw, 3); shore = blur(sh, 2);
    // 산길: 둘레 땅이 높고 길이 굽은 곳
    steep = blur(land.map((x, i) => (r.fast[i] ? 0 : clamp((x - 220) / 250, 0, 1) * curve[i])), Math.max(1, Math.round(10 / K)));
  }
  return {
    scene, cam, setRoute,
    // crash: 졸다가 사고가 나는 자리(at, 분)와 부딪힌 뒤 흐른 정도(t, 0~1). 없으면 null
    place(m, w, h, sk, calm, crash) {
      const D = m * K, bend = Math.max(0.1, at(curve, m)) * 13, high = clamp(at(land, m) / 900, 0, 1), coast = at(shore, m);
      const cx = (s) => bend * (f(D + s) - f(D) - df(D) * s), dx = (s) => bend * (df(D + s) - df(D));
      // 앞쪽 s만큼 떨어진 곳이 고속도로인지(0~1), 산길인지(0~1), 길의 반폭
      const hw = (s) => at(fast, (D + s) / K), mt = (s) => at(steep, (D + s) / K), half = (s) => 4 + hw(s) * 3.7 - mt(s) * 0.7;
      const quad = (mesh, list, fn) => { const p = mesh.geometry.attributes.position; list.forEach((s, i) => { const t = dx(s), n = Math.hypot(1, t), x = cx(s), [a, ya, b, yb] = fn(s); p.setXYZ(i * 2, x + a / n, ya, -s + (a * t) / n); p.setXYZ(i * 2 + 1, x + b / n, yb, -s + (b * t) / n); }); p.needsUpdate = true; };
      const line = (mesh, list, a, b) => { const p = mesh.geometry.attributes.position; list.forEach((s, i) => { const t = dx(s), n = Math.hypot(1, t), x = cx(s); p.setXYZ(i * 2, x + a / n, mesh.userData.y, -s + (a * t) / n); p.setXYZ(i * 2 + 1, x + b / n, mesh.userData.y, -s + (b * t) / n); }); p.needsUpdate = true; };
      const S = Array.from({ length: NR }, (_, i) => S0 + (S1 - S0) * (i / (NR - 1)) ** 1.25);
      const flatY = (mesh, fn) => quad(mesh, S, (s) => { const [a, b] = fn(s); return [a, mesh.userData.y, b, mesh.userData.y]; });
      flatY(road, (s) => [-half(s), half(s)]); flatY(shoulder, (s) => { const w = half(s) + 0.9 - mt(s) * 0.5; return [-w, w]; });
      flatY(left, (s) => [-half(s) + 0.25, -half(s) + 0.4]); 
      // 달리는 차로는 늘 바깥쪽이다. 고속도로에서는 두 차로 가운데 오른쪽.
      const own = (s) => mix(1.8, 5.8, hw(s)) - mt(s) * 0.15;
      // 지금 보이는 눈 붙일 곳과 도착지. 자리가 겹치면 가까운 쪽을 그린다.
      const near = [];
      r.signs.map((q, i) => ({ q, i, ns: q.at * K - D, rest: q.kind !== 'end' })).filter((o) => (o.rest ? o.ns > -EXIT - 14 && o.ns < 214 : o.ns > -7 && o.ns < 150)).sort((a, b) => Math.abs(a.ns) - Math.abs(b.ns))
        .forEach((o) => { if (near.length < 3 && !near.some((x) => x.rest && o.rest && Math.abs(x.ns - o.ns) < 30)) near.push(o); });
      const rests = near.filter((o) => o.rest), lane = (o, s) => mix(own(s), PARK, pull1(s - o.ns));
      const open = (s) => rests.some((o) => { const c = lane(o, s); return c + 2.1 > half(s) && c - 2.1 < half(s) + 0.2; });
      flatY(right, (s) => (open(s) ? [half(s) - 0.4, half(s) - 0.4] : [half(s) - 0.4, half(s) - 0.25]));
      const busy = Math.max(...S.filter((_, i) => i % 6 === 0).map(hw)) > 0.05;
      for (const o of [mid, midL, midR, laneL, laneR]) o.visible = busy;
      if (busy) { const y = (s) => 0.05 + 0.75 * clamp(hw(s) * 2 - 1, 0, 1); const k = (s) => clamp(hw(s) * 4 - 2, 0, 1); quad(mid, S, (s) => [-0.22 * k(s), y(s), 0.22 * k(s), y(s)]); quad(midL, S, (s) => [-0.3 * k(s), 0.03, -0.22 * k(s), y(s)]); quad(midR, S, (s) => [0.3 * k(s), 0.03, 0.22 * k(s), y(s)]); }
      // 난간. 눈 붙일 곳으로 빠지는 데서는 끊는다.
      const gap = (s) => rests.some((o) => Math.abs(s - o.ns) < EXIT);
      const hit = crash ? crash.at * K - D : 0, dent = (s) => (crash && crash.t ? 0.9 * Math.exp(-(((s - hit - 3) / 3) ** 2)) : 0); // 사고 자리에는 늘 난간이 있고, 부딪히면 휜다
      const fence = (s, sd) => { const k = Math.max(clamp(Math.max(hw(s), sd > 0 ? mt(s) * 1.4 : 0) * 2 - 0.7, 0, 1) * (sd > 0 && gap(s) ? 0 : 1), sd > 0 && crash ? clamp((46 - Math.abs(s - hit)) / 8, 0, 1) : 0), a = sd * (half(s) + 0.75 + (sd > 0 ? dent(s) : 0)); return [a, 0.42 * k, a, 0.8 * k]; };
      quad(railL, S, (s) => fence(s, -1)); quad(railR, S, (s) => fence(s, 1));
      // 산길 왼쪽 비탈. 바다 쪽이면 그리지 않는다.
      const cliff = (s) => (coast < -0.1 ? 0 : mt(s) * (6 + 3 * Math.sin((D + s) / 9) + 2 * Math.sin((D + s) / 23)));
      quad(bankS, S, (s) => { const a = -half(s) - 1.6; return [a, 0, a - 9, cliff(s)]; }); quad(bankT, S, (s) => { const a = -half(s) - 10.6; return [a, cliff(s), a - 60, cliff(s) * 1.5]; });
      bankS.visible = bankT.visible = Math.max(...S.filter((_, i) => i % 6 === 0).map(cliff)) > 0.3;
      const rise = (s, off) => { const e = off - half(s) - 1.6; return e <= 0 ? 0 : e < 9 ? (cliff(s) * e) / 9 : cliff(s) * (1 + (e - 9) / 120); };
      const first = Math.floor((D - 12) / 7), ds = [];
      for (let i = 0; i < NDASH; i++) { const s = (first + i) * 7 - D; ds.push(s, s + 3.4); }
      quad(dash, ds, (s) => { const k = hw(s) > 0.5 ? 0 : 0.1; return [-k, 0.07, k, 0.07]; });
      if (busy) for (const [mesh, sd] of [[laneL, -1], [laneR, 1]]) quad(mesh, ds, (s) => { const k = hw(s) > 0.5 ? 0.09 : 0, c = sd * (half(s) / 2 + 0.12); return [c - k, 0.07, c + k, 0.07]; });
      // 다른 차: 고속도로에서는 여러 대, 보통 길에서는 맞은편에 가끔, 산길에는 없다
      traffic.forEach((o, i) => {
        const on = i < 4, wrap = (v, n) => ((v % n) + n) % n, s = on ? wrap(i * 53 + hash(i, 8) * 20 - D * 2.1, 212) - 20 : wrap(i * 71 + D * 0.3, 213) - 25, H = hw(s); // 안쪽 차로의 차는 천천히 앞질러 간다
        o.visible = s < 175 && (H > 0.85 || (on && i === 0 && H < 0.05 && mt(s) < 0.1));
        if (!o.visible) return;
        const c = on ? (H > 0.85 ? (i % 2 ? -5.8 : -2.2) : -2) : 2.2, t = dx(s), n = Math.hypot(1, t);
        o.position.set(cx(s) + c / n, 0, -s + (c * t) / n); o.rotation.y = -Math.atan(t) + (on ? Math.PI : 0);
      });
      // 길가
      for (const b of banks) b.count = 0;
      const from = Math.floor((D - 10) / 4), to = Math.ceil((D + 150) / 4);
      for (const o of near) o.ss = o.rest ? o.ns - EXIT - 6 : o.ns; // 표지판은 옆길보다 먼저 나온다
      for (let i = from; i <= to; i++) for (const sd of [-1, 1]) for (const row of [0, 1]) {
        const k = i * 4 + (sd + 1) + row, a = hash(k, 1), b = hash(k, 2), c = hash(k, 3), s = i * 4 - D + b * 2, more = half(s) - 4, off = (row ? 17 + c * 26 : 7.5 + c * 7) + more;
        lift = 0;
        if (coast * sd > 0.25 && off > 11 + more) continue;
        if (sd > 0 && near.some((o) => (s > o.ss - 16 && s < o.ss + 3 && off < 17 + more) || (o.rest && Math.abs(s - o.ns) < EXIT && off < (s > o.ns - 16 && s < o.ns + 18 ? 34 : lane(o, s) + 5)))) continue; // 표지판과 눈 붙일 곳 앞은 비운다
        const x = cx(s) + sd * off, z = -s, turn = b * 6.28, size = 0.85 + b * 0.6;
        // 도시에서 떠날 때는 처음 얼마 동안 건물이 늘어선다
        if (r.city && i * 4 < 90) {
          if (row) { if (i % 2 === 0 && s > 6) { const far = 17 + c * 9, wide = 5.5 + b * 2.5; put(tower, cx(s) + sd * far, z, 0, wide, 7 + hash(k, 5) * 15, TOWER[Math.floor(hash(k, 6) * 4)]); } }
          else if (i % 3 === 0) { const g = GREEN[Math.floor(c * 4)], X2 = cx(s) + sd * 7.5; put(trunk, X2, z, turn, 0.8, 0.8, BARK); put(round, X2, z, turn, 0.8, 0.8, g); }
          continue;
        }
        if (sd < 0) lift = rise(s, off);
        const p = 0.3 + high * 0.55 + mt(s) * 0.15;
        if (a < p) {
          put(trunk, x, z, turn, size, size, BARK);
          if (b < 0.15 + high * 0.8) { const g = PINE[Math.floor(c * 3)]; put(pine, x, z, turn, size, size, g); put(pine2, x, z, turn, size, size, g); }
          else { const g = GREEN[Math.floor(c * 4)]; put(round, x, z, turn, size, size, g); put(puff, x, z, turn, size, size, g); }
        } else if (a < p + 0.14) put(bush, x, z, turn, size, size, GREEN[Math.floor(c * 4)]);
        else if (row && a > 0.955 && high < 0.5) { const q = sd > 0 ? -0.5 : 0.5; put(wall, x, z, q, 1.1, 1.1, WALL[Math.floor(b * 3)]); put(roof, x, z, q, 1.1, 1.1, ROOF[Math.floor(c * 3)]); }
      }
      for (const b of banks) { b.instanceMatrix.needsUpdate = true; b.instanceColor.needsUpdate = true; }
      // 표지판과 눈 붙일 곳
      const used = new Set();
      for (const o of near) {
        let k = o.i % 3; while (used.has(k)) k = (k + 1) % 3;
        used.add(k);
        const b = bays[k], { ns, ss } = o;
        b.yard.visible = b.ramp.visible = o.rest;
        if (o.rest) {
          b.yard.position.set(cx(ns), 0, -ns); b.yard.rotation.y = -Math.atan(dx(ns));
          b.store.visible = o.q.kind === 'rest'; b.hut.visible = !b.store.visible;
          const p = b.ramp.geometry.attributes.position;
          for (let i = 0; i < NP; i++) { const s = ns - EXIT + (2 * EXIT * i) / (NP - 1), c = lane(o, s), t2 = dx(s), n = Math.hypot(1, t2); [c - 2.1, c + 2.1].forEach((e, j) => p.setXYZ(i * 2 + j, cx(s) + e / n, 0.046, -s + (e * t2) / n)); }
          p.needsUpdate = true;
        }
        b.sign.visible = ss > -7;
        b.paint(o.q); b.sign.position.set(cx(ss) + 5 + half(ss), 0, -ss); b.sign.rotation.y = -Math.atan(dx(ss)) - 0.14;
      }
      bays.forEach((b, k) => { if (!used.has(k)) b.sign.visible = b.yard.visible = b.ramp.visible = false; });
      // 바다
      sea.visible = Math.abs(coast) > 0.05;
      sea.position.x = Math.sign(coast) * (mix(150, 19, clamp(Math.abs(coast) * 1.4, 0, 1)) + 200); sea.position.z = -200;
      // 빛
      fog.color.copy(sk.low); sun.intensity = sk.sun; hemi.intensity = sk.amb; ground.material.color.copy(sk.ground).lerp(C('#9fbf86'), high * 0.35 * (1 - sk.night)); bankS.material.color.copy(ground.material.color).lerp(C('#8f9a72'), 0.35 * (1 - sk.night)); bankT.material.color.copy(ground.material.color); beam.intensity = sk.night * 90;
      const hill = C('#8fb09a').lerp(C('#1f2e46'), sk.night);
      for (const g of ridges) { g.scale.y = g.userData.tall * (0.35 + high * 1.5); g.position.x = -bend * df(D) * 130 * (1 - g.userData.fade * 0.6); g.material.color.copy(hill).lerp(sk.low, g.userData.fade); }
      cloud.opacity = mix(0.9, 0.12, sk.night);
      clouds.forEach((g, k) => { g.position.x = ((((k * 74 - m * 1.2 - bend * df(D) * 60) % 444) + 444) % 444) - 222; });
      // 자동차와 카메라. 굽은 길에서는 화면도 함께 기운다.
      const pull = calm ? 0 : clamp(bend * ddf(D) * 60, -1, 1);
      // 눈 붙이기로 고른 곳이면 옆길로 서서히 빠진다. 고른 곳이 이어져 있어도 자리가 튀지 않게 가장 많이 빠진 값을 쓴다.
      const drift = (s) => Math.max(0, ...r.signs.filter((q) => q.stop).map((q) => pull1(s + D - q.at * K))), veer = (s) => (crash ? clamp((s - hit + VEER) / VEER, 0, 1) ** 2 * (half(s) - 0.3 - own(s)) : 0), at0 = (s) => mix(own(s), PARK, drift(s)) + veer(s);
      const x0 = at0(0), out = x0 - 1.8, yaw = at0(0.5) - at0(-0.5), turnTo = drift(3) - drift(-3);
      const wink = r.signs.some((q) => q.stop && D - q.at * K > -EXIT - 16 && D - q.at * K < -EXIT) ? 1 : Math.sign(Math.round(turnTo * 100)), flash = performance.now() % 700 < 400;
      blink[0].visible = wink < 0 && flash; blink[1].visible = wink > 0 && flash;
      beam.position.x = beam.target.position.x = x0; lift = 0;
      car.position.set(x0, 0, 0); car.rotation.set(0, -bend * ddf(D) * 5 - Math.atan(yaw), -pull * 0.07);
      // 부딪히면 차가 튕겨 돌고, 조각이 튀고, 연기가 난다
      const t = crash ? crash.t : 0, p = 1 - (1 - t) ** 3, sec = t * 2.6;
      if (t) {
        car.position.set(x0 - p * 1.5, calm ? 0 : Math.sin(Math.PI * Math.min(1, t * 3.2)) * 0.4, -p * 5);
        car.rotation.y += p * 1.75; car.rotation.z += calm ? 0 : Math.sin(t * 22) * 0.16 * (1 - t) ** 3;
        blink[0].visible = blink[1].visible = t >= 1 || flash;
      }
      bits.forEach((o, i) => {
        o.visible = t > 0;
        if (!t) return;
        const go = 1 - (1 - t) ** 2, up = 2.2 + 3 * hash(i, 5);
        o.position.set(x0 + 0.9 - (0.5 + hash(i, 3) * 5) * go, Math.max(0.06, 0.6 + up * sec - 4.9 * sec * sec), -2 - (hash(i, 4) * 9 - 2) * go);
        o.rotation.set(o.position.y > 0.07 ? sec * (4 + i) : 0, i + sec * 3 * (1 - t), 0);
      });
      smoke.forEach((o, i) => {
        const q = clamp((t - 0.12 - i * 0.05) / 0.6, 0, 1);
        o.visible = q > 0;
        o.position.set(car.position.x - 1.9 * Math.sin(car.rotation.y) + (hash(i, 6) - 0.5) * 1.1, 1.1 + q * (0.5 + i * 0.42), car.position.z - 1.9 * Math.cos(car.rotation.y) + (hash(i, 7) - 0.5) * 0.9);
        o.scale.setScalar(0.5 + q * (0.6 + i * 0.16)); o.material.opacity = 0.62 * Math.min(1, q * 3) * (1 - i * 0.07);
      });
      const jolt = t && !calm ? (1 - t) ** 5 * 0.55 : 0;
      cam.aspect = w / h; cam.fov = w < h * 1.15 ? 52 : 40; cam.setViewOffset(w, h, 0, h * 0.075, w, h);
      cam.position.set(0.9 - pull * 1.1 + out * 0.8, 5.2 + out * 0.08, 14.5);
      cam.lookAt(1.2 + out * 0.9 + bend * (f(D + 24) - f(D) - df(D) * 24) * 0.35, 1.6, -14);
      cam.rotateZ(pull * 0.075 + Math.sin(sec * 47) * jolt * 0.06);
      cam.position.x += Math.sin(sec * 61) * jolt; cam.position.y += Math.sin(sec * 53 + 1) * jolt;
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
  try { const r = await fetch(new URL('data/relief.json', import.meta.url)); if (r.ok) relief = new Relief(await r.json()); } catch (e) { /* 높이 자료가 없으면 지도 없이 달리는 장면만 보여 준다 */ }
  const ride = rideScene(relief), map = relief ? mapScene(relief) : null, end = spotScene();
  // 하늘은 장면 뒤에 직접 칠한다
  const air = document.createElement('canvas'); air.width = 2; air.height = 256;
  const airTex = new T.CanvasTexture(air); airTex.colorSpace = T.SRGBColorSpace;
  ride.scene.background = airTex; end.scene.background = airTex; if (map) map.scene.background = airTex;
  let airKey = '';
  function paintSky(top, low, stop) {
    if (airKey === top + low + stop) return;
    airKey = top + low + stop;
    const g = air.getContext('2d'), l = g.createLinearGradient(0, 0, 0, 256);
    l.addColorStop(0, top); l.addColorStop(stop, low); g.fillStyle = l; g.fillRect(0, 0, 2, 256);
    airTex.needsUpdate = true;
  }
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let mode = 'ride', route = null, m = 0, hour = 12, w = 0, h = 0, wait = 0, stale = false, near = 1, spotId = null, born = 0, crash = null;
  function draw() {
    wait = 0;
    if (!route || !w) return;
    const sk = sky(hour), css = (c) => `#${c.getHexString()}`;
    paintSky(css(sk.top), css(sk.low), mode === 'ride' ? 0.42 : 1); tags[1].style.visibility = '';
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
    } else if (mode === 'end') {
      near = calm.matches ? 1 : clamp((performance.now() - born) / 2600, 0, 1);
      end.place(w, h, sk, near, 30, 8);
      three.render(end.scene, end.cam);
      // 이름표: 도착지와 봉우리. 서로 겹치면 봉우리 이름을 감춘다.
      const done = [], names = [route.name, ...end.peaks().map((p) => p.text)], where = end.spots(w, h);
      tags.slice(1).forEach((t, i) => {
        const s = where[i], bad = !s;
        if (!bad) { if (t.textContent !== names[i]) t.textContent = names[i]; }
        const tw = t.offsetWidth, th = t.offsetHeight, x = bad ? 0 : clamp(s[0], tw / 2 + 8, w - tw / 2 - 8), y = bad ? 0 : Math.max(s[1] - (i ? 8 : 22), i ? th + 6 : 0), r = [x - tw / 2 - 4, y - th - 4, x + tw / 2 + 4, y + 4];
        const hit = bad || r[1] < 0 || (r[3] > h - 66 && (r[0] < 246 || r[2] > w - 134)) || done.some((q) => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1]);
        const hide = i ? hit || near < 1 : bad;
        t.style.visibility = hide ? 'hidden' : ''; if (!hide) done.push(r);
        t.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
      });
      if (near < 1) ask();
    } else { ride.place(m, w, h, sk, calm.matches, crash); three.render(ride.scene, ride.cam); }
  }
  const ask = () => { if (!wait) wait = requestAnimationFrame(draw); };
  const fit = () => { const b = box.getBoundingClientRect(); if (Math.abs(b.width - w) < 1 && Math.abs(b.height - h) < 1) return; w = b.width; h = b.height; three.setSize(w, h, false); ask(); };
  new ResizeObserver(fit).observe(box);
  calm.addEventListener('change', ask);
  let grab = null;
  canvas.addEventListener('pointerdown', (e) => { if (mode !== 'ride') { grab = e.clientX; canvas.setPointerCapture(e.pointerId); } });
  canvas.addEventListener('pointermove', (e) => { if (grab === null) return; (mode === 'map' ? map : end).turn((grab - e.clientX) * 0.006); grab = e.clientX; ask(); });
  for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => { grab = null; });
  fit();
  return {
    hasMap: () => !!(map && route && route.pts),
    setRoute(r) { route = r; ride.setRoute(r); stale = true; if (r.spot !== spotId) { spotId = null; end.clear(); } if ((!(map && r.pts) && mode === 'map') || (mode === 'end' && !end.ready())) this.mode('ride'); ask(); },
    // 도착지 자료를 넣는다. 자료는 app.js가 받아 온다.
    async setSpot(id, j) { if (await end.load({ ...j, look: LOOK[id] })) { spotId = id; ask(); } },
    hasSpot: (id) => end.ready() && spotId === id,
    set(minute, hh, wreck = null) { m = minute; hour = hh; crash = wreck; ask(); },
    mode(x) { const was = mode; mode = x === 'map' && this.hasMap() ? 'map' : x === 'end' && end.ready() ? 'end' : 'ride'; if (mode === 'end' && was !== 'end') born = performance.now(); box.dataset.mode = mode; ask(); return mode; },
    draw,
  };
}
