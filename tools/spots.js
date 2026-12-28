// 여행지마다 실제 땅 모양과 지도 모습을 모아 data/spot-<여행지>.json 으로 저장한다. (로컬에서만 씀)
// 땅 높이: Terrain Tiles on AWS. 바다, 숲, 모래사장, 길, 건물: OpenStreetMap(Overpass).
// build.html 콘솔에서 spots() 로 모두, spots(['seongsan'], true) 로 고른 곳만 새로 만든다.

// 보여 줄 넓이: [가운데 경도, 위도, 지름 km, 보는 쪽(도, 없으면 스스로 정함)]. 없으면 입구를 가운데 두고 3km.
const FRAME = {
  naejangsan: [126.903, 35.484, 6], seoraksan: [128.478, 38.16, 11], bukhansan: [126.966, 37.657, 6], odaesan: [128.568, 37.765, 11], juwangsan: [129.156, 36.392, 6],
  jirisan: [127.533, 35.306, 7], hallasan: [126.515, 33.355, 8], taebaeksan: [128.932, 37.107, 7], deogyusan: [127.742, 35.875, 7], gyebangsan: [128.455, 37.718, 6],
  seonjaryeong: [128.75, 37.703, 7], sobaeksan: [128.452, 36.961, 10], taegisan: [128.293, 37.592, 6],
  hyeopjae: [126.234, 33.402, 4.2], gwangalli: [129.126, 35.149, 3.4], haeundae: [129.162, 35.158, 3], hamdeok: [126.673, 33.543, 2.6], gyeongpo: [128.902, 37.799, 3.6],
  daecheon: [126.513, 36.308, 3.4], sokcho: [128.603, 38.19, 2.6], ayajin: [128.556, 38.273, 2.4], jungmun: [126.411, 33.246, 2.6], ganghwado: [126.44, 37.7, 26], seonyudo: [126.41, 35.813, 5],
  hagampo: [126.204, 36.896, 2.8], deogyudae: [127.777, 35.8922, 4], baegundong: [128.13, 35.809, 5], datdonjae: [128.0926, 36.846, 4], sagimak: [126.968, 37.67, 5], guryong: [128.0506, 37.395, 6],
  sogeumgang: [128.69, 37.812, 5], somakgol: [127.8159, 35.3507, 4], dalgung: [127.5577, 35.3546, 4], gyeongju: [129.216, 35.836, 2.2], bulguksa: [129.337, 35.79, 4],
  seongsan: [126.94, 33.459, 2.2, 325], jeonju: [127.152, 35.815, 1.6], gamcheon: [129.0106, 35.0975, 1.6], yonggungsa: [129.2225, 35.189, 1.8], suncheonman: [127.509, 34.88, 4],
  dodam: [128.3435, 37.0001, 1.3, 275], seongsu: [127.052, 37.544, 2.2], anmok: [128.9475, 37.7715, 2.4], odongdo: [127.762, 34.745, 2.6], hwaseong: [127.0145, 37.286, 2.4], changdeok: [126.992, 37.579, 2],
};
// 입구 좌표로는 알아보기 어려운 곳: 성산은 주차장, 오동도는 섬에 차를 세운다
const PARK = { seongsan: [126.9349, 33.4623], odongdo: [127.7663, 34.7447], dodam: [128.3420, 36.9995] };
// 땅 높이 자료에 안 잡히는 강 가운데 바위: OpenStreetMap 윤곽 번호와 물 위로 솟은 높이(m).
// 가운데 장군봉은 15~20m로 알려져 있고, 양옆 바위의 높이는 윤곽 크기에 맞춘 어림이다. 셋째 값은 정자가 있는 바위.
const ROCKS = { dodam: [[664125939, 18, 1], [664125938, 9, 0], [664125940, 10, 0]] };
const N = 128, PX = 1024; // 땅 높이 칸 수, 그림 크기

// 지도 자료를 받는다. 받은 것은 브라우저에 넣어 두고 다시 쓰며, 서버가 바쁘면 30초, 거절하면 2분씩 기다린다.
async function osm(q) {
  const box = await caches.open('osm'), key = '/osm/' + encodeURIComponent(q), old = await box.match(key);
  if (old) return old.json();
  await wait(Math.max(0, (state.next || 0) - Date.now()));
  for (let i = 0; i < 6; i++) {
    try {
      const r = await fetch('https://overpass.private.coffee/api/interpreter', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q) });
      if (r.ok) { const j = await r.json(); if (j.elements && !j.remark) { await box.put(key, new Response(JSON.stringify(j))); state.next = Date.now() + 12000; return j; } }
      state.last = r.status;
    } catch (e) { state.last = e.message; }
    await wait(state.last === 504 ? 30000 : 120000);
  }
  return null;
}

const demTiles = {};
async function dem(lon, lat, z) {
  const n = 2 ** z, x = ((lon + 180) / 360) * n * 256 - 0.5, y = ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n * 256 - 0.5;
  const px = async (i, j) => {
    const k = `${z}/${Math.floor(i / 256)}/${Math.floor(j / 256)}`;
    demTiles[k] ??= (async () => {
      const r = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${k}.png`);
      if (!r.ok) throw new Error('높이 자료 ' + r.status);
      const g = new OffscreenCanvas(256, 256).getContext('2d', { willReadFrequently: true });
      g.drawImage(await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none' }), 0, 0);
      return g.getImageData(0, 0, 256, 256).data;
    })();
    const d = await demTiles[k], q = ((j % 256) * 256 + (i % 256)) * 4;
    return d[q] * 256 + d[q + 1] + d[q + 2] / 256 - 32768;
  };
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
  const [a, b, c, d] = await Promise.all([px(i, j), px(i + 1, j), px(i, j + 1), px(i + 1, j + 1)]);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

// 여러 조각으로 나뉜 테두리를 고리로 잇는다
function rings(parts) {
  const left = parts.map((p) => p.slice()), out = [], same = (a, b) => Math.abs(a[0] - b[0]) < 0.01 && Math.abs(a[1] - b[1]) < 0.01;
  while (left.length) {
    const r = left.pop();
    for (let go = true; go && !same(r[0], r[r.length - 1]);) {
      go = false;
      for (let i = 0; i < left.length; i++) {
        const p = left[i], e = r[r.length - 1];
        if (same(p[0], e)) r.push(...p.slice(1)); else if (same(p[p.length - 1], e)) r.push(...p.reverse().slice(1)); else continue;
        left.splice(i, 1); go = true; break;
      }
    }
    out.push(r);
  }
  return out;
}

// 건물 하나를 감싸는 가장 작은 네모
function boxOf(p) {
  let best = null;
  for (let i = 0; i < p.length - 1; i++) {
    const t = Math.atan2(p[i + 1][1] - p[i][1], p[i + 1][0] - p[i][0]), c = Math.cos(t), s = Math.sin(t);
    const u = p.map((q) => q[0] * c + q[1] * s), v = p.map((q) => q[1] * c - q[0] * s), a = Math.min(...u), b = Math.max(...u), d = Math.min(...v), e = Math.max(...v), area = (b - a) * (e - d);
    if (!best || area < best.area) best = { area, w: b - a, d: e - d, t, x: ((a + b) / 2) * c - ((d + e) / 2) * s, y: ((a + b) / 2) * s + ((d + e) / 2) * c };
  }
  return best;
}

const PAINT = { base: '#c9dc9f', wood: '#8dba73', farm: '#dbe2a6', town: '#e6e0cf', sand: '#f3e2b0', water: '#7fc4d8', reed: '#cdbf83', mud: '#bdb59b', rock: '#c8c6b9', park: '#b4d58b', road: '#fffaf0', main: '#f6d98c' };
const KIND = (t) => {
  const n = t.natural, l = t.landuse;
  if (n === 'water' || l === 'reservoir' || t.waterway === 'riverbank') return 'water';
  if (n === 'wood' || l === 'forest') return 'wood';
  if (n === 'beach' || n === 'sand' || n === 'shoal') return 'sand';
  if (n === 'wetland') return /mud|tidalflat/.test(t.wetland || '') ? 'mud' : 'reed';
  if (n === 'mud') return 'mud';
  if (/^(bare_rock|scree|rock|stone|cliff)$/.test(n || '')) return 'rock';
  if (/^(farmland|farmyard|orchard|vineyard|greenhouse_horticulture|paddy)$/.test(l || '')) return 'farm';
  if (/^(residential|commercial|retail|industrial|construction|education|military)$/.test(l || '')) return 'town';
  if (t.leisure || /^(grass|meadow|cemetery|recreation_ground|village_green)$/.test(l || '') || /^(scrub|heath|grassland)$/.test(n || '')) return 'park';
  return null;
};
const ORDER = ['town', 'farm', 'park', 'wood', 'reed', 'mud', 'rock', 'sand', 'water'];
const WIDE = { motorway: 24, trunk: 20, primary: 18, secondary: 14, tertiary: 10, residential: 6, unclassified: 6, living_street: 5, service: 4, pedestrian: 6, footway: 2, path: 2, track: 3 };

async function spot(id, p) {
  const [lon, lat, km, eye] = FRAME[id] || [p.at[0], p.at[1], 3];
  const kx = 111.32 * Math.cos((lat * Math.PI) / 180), ky = 111.13, half = km / 2, wide = km > 12;
  const X = (x) => (((x - lon) * kx + half) / km) * PX, Y = (y) => (((lat - y) * ky + half) / km) * PX, mpp = (km * 1000) / PX;
  const pad = 1.02, box = [lat - (half * pad) / ky, lon - (half * pad) / kx, lat + (half * pad) / ky, lon + (half * pad) / kx].map((v) => v.toFixed(5)).join(',');
  const roads = wide ? 'motorway|trunk|primary|secondary|tertiary' : km > 5 ? 'motorway|trunk|primary|secondary|tertiary|residential|unclassified|service' : Object.keys(WIDE).join('|');
  const q = `[out:json][timeout:40][maxsize:134217728][bbox:${box}];(nwr[natural~"^(water|wood|beach|sand|shoal|wetland|mud|bare_rock|scree|rock|stone|scrub|heath|grassland)$"];way[natural=coastline];nwr[landuse~"^(forest|reservoir|farmland|farmyard|orchard|vineyard|residential|commercial|retail|industrial|education|grass|meadow|cemetery|recreation_ground|village_green)$"];nwr[leisure~"^(park|garden|golf_course|pitch|nature_reserve)$"][name!~"국립공원"][boundary!~"."];way[waterway~"^(river|stream|riverbank)$"];way[highway~"^(${roads})$"];way[barrier=city_wall];way[historic=citywalls];way[man_made=pier];node[natural=peak][name];${wide ? '' : 'way[building];rel[building];'});out geom;`;
  const o = await osm(q);
  if (!o || !o.elements || o.remark) throw new Error('지도 자료 ' + ((o && o.remark) || '없음'));

  // 땅 높이. 가장자리 값이 필요해 한 줄 더 받는다.
  const z = km <= 3 ? 14 : km <= 12 ? 13 : 11, V = N + 1, h = new Float32Array(V * V);
  for (let r = 0; r < V; r++) await Promise.all(Array.from({ length: V }, async (_, c) => { h[r * V + c] = await dem(lon + ((c / N) * km - half) / kx, lat - ((r / N) * km - half) / ky, z); }));
  const H = (x, y) => h[Math.max(0, Math.min(N, Math.round((y / PX) * N))) * V + Math.max(0, Math.min(N, Math.round((x / PX) * N)))];

  const cv = new OffscreenCanvas(PX, PX), g = cv.getContext('2d', { willReadFrequently: true });
  g.fillStyle = PAINT.base; g.fillRect(0, 0, PX, PX);
  // 지도에 숲 표시가 없는 비탈은 숲으로 본다
  g.fillStyle = PAINT.wood;
  const cell = PX / N, step = (km * 1000) / N;
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (Math.hypot(h[r * V + c + 1] - h[r * V + c], h[(r + 1) * V + c] - h[r * V + c]) / step > 0.2) g.fillRect(c * cell, r * cell, cell + 0.5, cell + 0.5);
  const line = (e) => e.map((v) => [X(v.lon), Y(v.lat)]);
  const shape = (e) => (e.type === 'way' ? [line(e.geometry)] : e.type === 'relation' ? rings(e.members.filter((m) => m.type === 'way' && m.geometry).map((m) => line(m.geometry))) : []);
  const trace = (list, close) => { g.beginPath(); for (const l of list) { l.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (close) g.closePath(); } };
  g.lineJoin = g.lineCap = 'round';
  const areas = o.elements.map((e) => [e, KIND(e.tags || {})]).filter(([e, k]) => k && e.type !== 'node' && !e.tags.building);
  const fill = (k) => { g.fillStyle = PAINT[k]; for (const [e, kk] of areas) if (kk === k) { trace(shape(e), true); g.fill('evenodd'); } };
  ORDER.filter((k) => k !== 'sand' && k !== 'rock').forEach(fill);

  // 바다: 해안선을 담장처럼 긋고 바다 쪽(진행 방향 오른쪽)에서 물을 채운다
  const coast = o.elements.filter((e) => e.type === 'way' && e.tags && e.tags.natural === 'coastline').map((e) => line(e.geometry));
  const sea = new Uint8Array(PX * PX);
  let wet = 0;
  if (coast.length) {
    const w = new OffscreenCanvas(PX, PX).getContext('2d', { willReadFrequently: true });
    w.lineWidth = 2.4; w.beginPath();
    for (const l of coast) l.forEach(([x, y], i) => (i ? w.lineTo(x, y) : w.moveTo(x, y)));
    w.stroke();
    const a = w.getImageData(0, 0, PX, PX).data, wall = (i) => a[i * 4 + 3] > 50;
    // 해안선 양쪽에 표를 던진다(오른쪽은 바다, 왼쪽은 뭍). 좁은 물길에서 건너편을 잘못 짚어도 많은 쪽을 따른다.
    const vote = new Float32Array(PX * PX);
    for (const l of coast) for (let i = 1; i < l.length; i++) {
      const [x0, y0] = l[i - 1], [x1, y1] = l[i], dx = x1 - x0, dy = y1 - y0, n = Math.hypot(dx, dy);
      if (n < 0.5) continue;
      for (const s of [1, -1]) {
        const x = Math.round((x0 + x1) / 2 - (dy / n) * 3 * s), y = Math.round((y0 + y1) / 2 + (dx / n) * 3 * s);
        if (x >= 0 && y >= 0 && x < PX && y < PX && !wall(y * PX + x)) vote[y * PX + x] += s * Math.min(n, 20);
      }
    }
    const done = new Uint8Array(PX * PX);
    for (let k = 0; k < done.length; k++) {
      if (done[k] || wall(k)) continue;
      const part = [k]; let sum = 0;
      done[k] = 1;
      for (let q = 0; q < part.length; q++) {
        const i = part[q], x = i % PX; sum += vote[i];
        for (const j of [x ? i - 1 : -1, x < PX - 1 ? i + 1 : -1, i - PX, i + PX]) if (j >= 0 && j < done.length && !done[j] && !wall(j)) { done[j] = 1; part.push(j); }
      }
      if (sum > 0) { for (const i of part) sea[i] = 1; wet += part.length; }
    }
    const im = g.getImageData(0, 0, PX, PX), c = [0x7f, 0xc4, 0xd8];
    for (let i = 0; i < sea.length; i++) if (sea[i] || (wall(i) && [i - 2, i + 2, i - 2 * PX, i + 2 * PX].some((j) => sea[j]))) { im.data[i * 4] = c[0]; im.data[i * 4 + 1] = c[1]; im.data[i * 4 + 2] = c[2]; }
    g.putImageData(im, 0, 0);
  }
  fill('mud'); fill('sand'); fill('rock');
  // 물줄기와 길
  for (const e of o.elements) if (e.type === 'way' && e.tags && /^(river|stream)$/.test(e.tags.waterway || '') && !e.tags.tunnel) { trace([line(e.geometry)]); g.strokeStyle = PAINT.water; g.lineWidth = Math.max(1.2, (e.tags.waterway === 'river' ? 14 : 3) / mpp); g.stroke(); }
  // 나무 자리는 길을 그리기 전에 고른다
  const im = g.getImageData(0, 0, PX, PX).data, isWood = (x, y) => { const i = (Math.floor(y) * PX + Math.floor(x)) * 4; return Math.abs(im[i] - 0x8d) + Math.abs(im[i + 1] - 0xba) + Math.abs(im[i + 2] - 0x73) < 12; };
  const isWater = (x, y) => { const i = (Math.floor(y) * PX + Math.floor(x)) * 4; return Math.abs(im[i] - 0x7f) + Math.abs(im[i + 1] - 0xc4) + Math.abs(im[i + 2] - 0xd8) < 12; };
  const ways = o.elements.filter((e) => e.type === 'way' && e.tags && WIDE[e.tags.highway] && !e.tags.tunnel && !e.tags.area).sort((a, b) => WIDE[a.tags.highway] - WIDE[b.tags.highway]);
  for (const e of ways) { const w = WIDE[e.tags.highway]; trace([line(e.geometry)]); g.strokeStyle = w >= 18 ? PAINT.main : PAINT.road; g.lineWidth = Math.max(w <= 3 ? 0.8 : w >= 18 ? 3.4 : 1.6, w / mpp); g.stroke(); }
  for (const e of o.elements) if (e.type === 'way' && e.tags && e.tags.man_made === 'pier') { trace([line(e.geometry)]); g.strokeStyle = PAINT.town; g.lineWidth = Math.max(2, 7 / mpp); g.stroke(); }

  // 건물: 0~1000 자리, 크기는 m
  const m = (v) => Math.round((v / PX) * 1000), inside = (x, y, k = 0.97) => Math.hypot(x - PX / 2, y - PX / 2) < (PX / 2) * k;
  const list = [];
  for (const e of o.elements) {
    if (!e.tags || !e.tags.building || e.type === 'node') continue;
    const s = shape(e)[0];
    if (!s || s.length < 4) continue;
    const b = boxOf(s), area = b.area * mpp * mpp;
    if (area < 20 || !inside(b.x, b.y)) continue;
    const t = e.tags, tall = parseFloat(t.height) || parseFloat(t['building:levels']) * 3.1 || (t.building === 'apartments' ? 40 : area > 1500 ? 11 : area > 300 ? 8 : 5);
    const old = /palace|temple|shrine|hanok|pagoda|gatehouse/.test(`${t.building} ${t.historic} ${t.amenity} ${t['building:architecture']}`) || /[전각루문당궁사묘]$/.test(t.name || '') && /historic|heritage|tourism/.test(Object.keys(t).join()) ? 1 : 0;
    list.push([m(b.x), m(b.y), Math.round(b.w * mpp), Math.round(b.d * mpp), Math.round((b.t * 180) / Math.PI), Math.round(tall), old, area / (0.4 + Math.hypot(b.x - PX / 2, b.y - PX / 2) / PX)]);
  }
  list.sort((a, b) => b[7] - a[7]);
  const homes = list.slice(0, 1500).map((b) => b.slice(0, 7));

  // 나무
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, trees = [];
  for (let i = 0; i < 9000 && trees.length < 1400; i++) { const x = rnd() * PX, y = rnd() * PX; if (inside(x, y) && isWood(x, y)) trees.push(m(x), m(y)); }

  // 물은 평평하게. 바다는 0, 뭍은 조금이라도 물 위로.
  const under = (r, c) => isWater(Math.min(PX - 1, c * cell), Math.min(PX - 1, r * cell));
  const low = Math.max(0, Math.min(...h)), out = new Uint8Array(V * V * 2), dv = new DataView(out.buffer);
  let top = 0;
  for (let r = 0; r < V; r++) for (let c = 0; c < V; c++) {
    const i = r * V + c, s = sea[Math.min(PX - 1, Math.round(r * cell)) * PX + Math.min(PX - 1, Math.round(c * cell))];
    const v = s ? 0 : Math.max(under(r, c) ? 0 : 1.5, h[i]);
    h[i] = v; top = Math.max(top, v);
    dv.setUint16(i * 2, Math.round(v * 4), true);
  }
  const walls = o.elements.filter((e) => e.type === 'way' && e.tags && (e.tags.barrier === 'city_wall' || e.tags.historic === 'citywalls')).map((e) => line(e.geometry).filter(([x, y]) => inside(x, y)).flatMap(([x, y]) => [m(x), m(y)])).filter((l) => l.length > 3);
  const peaks = o.elements.filter((e) => e.type === 'node' && e.tags.natural === 'peak' && inside(X(e.lon), Y(e.lat), 0.92)).map((e) => [e.tags.name, m(X(e.lon)), m(Y(e.lat)), Math.round(H(X(e.lon), Y(e.lat)))]).sort((a, b) => b[3] - a[3]).filter((e, i, a) => a.findIndex((x) => x[0] === e[0]) === i).slice(0, 4);

  // 어느 쪽에서 볼지: 바다가 넓으면 뭍에서 바다를, 아니면 낮은 쪽에서 높은 쪽을 본다
  let fx = 0, fy = 0;
  if (eye === undefined) {
    if (wet > PX * PX * 0.12) { for (let i = 0; i < sea.length; i += 7) if (sea[i]) { fx += (i % PX) - PX / 2; fy += Math.floor(i / PX) - PX / 2; } }
    else for (let r = 0; r < V; r++) for (let c = 0; c < V; c++) { const w = Math.max(0, h[r * V + c] - (low + top) / 2); fx += (c - N / 2) * w; fy += (r - N / 2) * w; }
  }
  const az = eye === undefined ? Math.round((Math.atan2(-fx, -fy) * 180) / Math.PI) : eye;
  const rocks = (ROCKS[id] || []).map(([n, tall, hut]) => { const e = o.elements.find((x) => x.id === n); if (!e) throw new Error('바위 윤곽 없음'); const b = boxOf(line(e.geometry)); return [m(b.x), m(b.y), Math.round(b.w * mpp), Math.round(b.d * mpp), Math.round((b.t * 180) / Math.PI), tall, hut]; });
  let bin = ''; for (const b of out) bin += String.fromCharCode(b);
  const blob = await cv.convertToBlob({ type: 'image/webp', quality: 0.82 });
  const img = await new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(blob); });
  const body = { km, n: N, az, at: [m(X((PARK[id] || p.at)[0])), m(Y((PARK[id] || p.at)[1]))], h: btoa(bin), homes, trees, walls, peaks, img, ...(rocks.length && { rocks }) };
  const r = await save(`spot-${id}.json`, body);
  if (!r.ok) throw new Error('저장 ' + r.status);
  return { kb: Math.round(JSON.stringify(body).length / 1024), top: Math.round(top), low: Math.round(low), sea: Math.round((wet / PX / PX) * 100), homes: homes.length, all: list.length, trees: trees.length / 2, walls: walls.length, peaks: peaks.map((x) => x[0] + x[3]).join(' '), az };
}

async function spots(only, fresh) {
  const places = await getPlaces();
  state.spots = {}; state.bad = {};
  for (const [id, p] of Object.entries(places)) {
    if (only && !only.includes(id)) continue;
    if (!fresh && (await fetch(`../data/spot-${id}.json`)).ok) continue;
    state.step = id;
    try { state.spots[id] = await spot(id, p); } catch (e) { state.bad[id] = e.message; }
    for (const k of Object.keys(demTiles)) delete demTiles[k];
  }
  state.step = '도착지 끝';
}
