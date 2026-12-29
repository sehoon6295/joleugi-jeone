// 출발지·여행지마다 길을 받아 계산하고 data/routes.json 으로 저장한다. (로컬에서만 씀)
// 여행지는 places.json 에 있다. at 은 차로 닿는 입구나 주차장이다.
const ORIGINS = { seoul: ['서울', [126.978, 37.5665]], busan: ['부산', [129.075, 35.18]], daejeon: ['대전', [127.3845, 36.3504]], gwangju: ['광주', [126.8526, 35.1595]], jeju: ['제주공항', [126.493, 33.507]] };
const log = (s) => { document.getElementById('log').textContent += '\n' + s; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function json(url, opt) {
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(url, opt); if (r.ok) return await r.json(); log('HTTP ' + r.status); } catch (e) { log('오류 ' + e.message); }
    await wait(3000);
  }
  return null;
}
const state = { step: '시작' };
const getPlaces = async () => (await json('places.json')).places;

// 적어 둔 좌표를 지도 검색 결과와 견준다. 결과는 state.checks 에 남는다.
async function geocode() {
  state.checks = [];
  for (const p of Object.values(await getPlaces())) {
    const j = await json('https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=kr&q=' + encodeURIComponent(p.q));
    if (j && j[0]) { const q = [+j[0].lon, +j[0].lat]; state.checks.push([p.name, Math.round(Engine.dist(p.at, q) / 100) / 10, q.map((x) => x.toFixed(4)).join(','), j[0].display_name.slice(0, 40)]); }
    else state.checks.push([p.name, '못 찾음']);
    await wait(1200);
  }
  state.step = '위치 확인 끝';
}

const save = (name, body) => fetch('/__save/' + name, { method: 'POST', headers: { 'X-Local-Save': '1' }, body: JSON.stringify(body) });

// 전국 휴게소·졸음쉼터 [이름, 경도, 위도]. 앱이 내 위치에서 길을 계산할 때도 쓴다.
async function getRests() {
  state.step = '휴게소';
  const o = await json('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent('[out:json][timeout:60];nwr(33,125.8,38.7,129.7)[highway~"^(services|rest_area)$"];out center tags;') });
  if (!o) { state.step = '휴게소 실패'; return null; }
  const rests = o.elements.filter((e) => e.tags.name && /휴게소|쉼터|만남의\s?광장/.test(e.tags.name)).map((e) => ({ n: e.tags.name, p: e.center ? [e.center.lon, e.center.lat] : [e.lon, e.lat] }));
  const r = await save('rests.json', rests.map((x) => [x.n, +x.p[0].toFixed(5), +x.p[1].toFixed(5)]));
  state.step = r.ok ? '휴게소 저장됨' : '휴게소 저장 실패 ' + r.status;
  return rests;
}

// 휴게소까지 새로 받으려면 build(true). 새로 받으면 rests.json 을 카카오맵과 맞춰 고친 내용(이름, 뺀 곳, 네 번째·다섯 번째 칸)이 모두 사라진다. 두 칸의 뜻은 engine.js 의 restsOn 위에 있다.
async function build(fresh) {
  const rests = fresh ? await getRests() : (await json('../data/rests.json')).map(([n, x, y, on, hw]) => ({ n, p: [x, y], on, hw }));
  const places = await getPlaces();
  if (!rests || !Object.keys(places).length) { state.step = '자료 없음'; return; }
  const out = { made: new Date().toISOString().slice(0, 10), origins: {}, starts: {}, places: {}, routes: {} };
  const lines = {}; // 길 모양은 지도에서만 쓰므로 출발지별 파일로 나눈다
  Object.assign(state, { failed: [], ferry: [], snap: {}, out });
  for (const [k, v] of Object.entries(ORIGINS)) { out.origins[k] = v[0]; out.starts[k] = v[1]; }
  for (const [k, v] of Object.entries(places)) out.places[k] = { name: v.name, at: v.at, jeju: v.jeju ? 1 : 0 };
  for (const [ok, ov] of Object.entries(ORIGINS)) for (const [pk, pv] of Object.entries(places)) {
    if ((ok === 'jeju') !== !!pv.jeju) continue;
    if (Engine.dist(ov[1], pv.at) < 25000 && ok !== 'jeju') continue;
    const id = ok + '-' + pk;
    state.step = id;
    const j = await json(Engine.osrmUrl(ov[1], pv.at));
    await wait(1100);
    if (!j || !j.routes) { state.failed.push(id); continue; }
    // 배를 타는 길은 뺀다
    const land = j.routes.filter((r) => !r.legs[0].steps.some((s) => s.mode === 'ferry'));
    if (!land.length) { state.ferry.push(id); continue; }
    out.routes[id] = land.slice(0, 2).map((r) => { const a = Engine.analyze(r, rests); delete a.debug; ((lines[ok] ??= {})[pk] ??= []).push(a.line); delete a.line; return a; });
    state.snap[pk] = Math.round(j.waypoints[1].distance);
  }
  // 받지 못한 길이 많으면 있던 자료를 덮지 않는다
  if (state.failed.length > 5) { state.step = '실패가 많아 저장하지 않음'; return; }
  for (const [ok, l] of Object.entries(lines)) if (!(await save(`lines-${ok}.json`, l)).ok) { state.step = '길 모양 저장 실패'; return; }
  const r = await save('routes.json', out);
  state.step = r.ok ? '끝' : '저장 실패 ' + r.status;
  log(state.step);
}

// 돌아오는 길. build() 다음에 부른다. 갈 때와 휴게소가 다르므로 따로 받고, 출발 도시별로 data/back-*.json 에 길 모양까지 함께 넣는다.
async function backs() {
  const rests = (await json('../data/rests.json')).map(([n, x, y, on, hw]) => ({ n, p: [x, y], on, hw })), d = await json('../data/routes.json');
  state.failed = [];
  for (const from of Object.keys(d.origins)) {
    const out = {};
    for (const to of Object.keys(d.places)) {
      if (!d.routes[`${from}-${to}`]) continue;
      state.step = `${to}-${from}`;
      const j = await json(Engine.osrmUrl(d.places[to].at, d.starts[from])), r = j && j.routes && j.routes.find((x) => !x.legs[0].steps.some((s) => s.mode === 'ferry'));
      await wait(1100);
      if (!r) { state.failed.push(state.step); continue; }
      const a = Engine.analyze(r, rests);
      delete a.debug;
      out[to] = a;
    }
    if (!Object.keys(out).length || !(await save(`back-${from}.json`, out)).ok) { state.step = '저장 실패 ' + from; return state; }
  }
  state.step = '끝';
  return { step: state.step, failed: state.failed };
}

// 우리나라 땅 높이를 성긴 격자로 줄인다. 한 칸은 약 2km, 값 하나는 1바이트.
// 0~40은 바다(40에 가까울수록 칸에 땅이 많음), 41부터는 땅(8m 단위). 높이 자료: Terrain Tiles on AWS (Mapzen, SRTM·ETOPO1 등)
async function relief() {
  const Z = 8, X0 = 124.6, X1 = 131, Y0 = 32.8, Y1 = 39.2, DX = 0.025, DY = 0.02, n = 2 ** Z;
  const tx = (lon) => ((lon + 180) / 360) * n, ty = (lat) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n;
  const tiles = {};
  for (let x = Math.floor(tx(X0 - DX)); x <= Math.floor(tx(X1 + DX)); x++) for (let y = Math.floor(ty(Y1 + DY)); y <= Math.floor(ty(Y0 - DY)); y++) {
    const r = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${x}/${y}.png`);
    if (!r.ok) throw new Error('높이 자료 ' + r.status);
    const c = new OffscreenCanvas(256, 256), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none' }), 0, 0);
    tiles[x + '/' + y] = g.getImageData(0, 0, 256, 256).data;
  }
  const at = (lon, lat) => {
    const x = tx(lon), y = ty(lat), d = tiles[Math.floor(x) + '/' + Math.floor(y)], i = (Math.floor((y % 1) * 256) * 256 + Math.floor((x % 1) * 256)) * 4;
    return d[i] * 256 + d[i + 1] + d[i + 2] / 256 - 32768;
  };
  const cols = Math.round((X1 - X0) / DX) + 1, rows = Math.round((Y1 - Y0) / DY) + 1, v = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    let sum = 0, land = 0;
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { const h = at(X0 + (c + i / 7) * DX, Y1 - (r + j / 7) * DY); sum += h; if (h > 0) land++; }
    const h = sum / 49;
    v[r * cols + c] = land >= 25 ? Math.min(255, 41 + Math.max(0, h) / 8) : Math.round((land / 25) * 40);
  }
  let s = '';
  for (const b of v) s += String.fromCharCode(b);
  const r = await save('relief.json', { x0: X0, y1: Y1, dx: DX, dy: DY, cols, rows, v: btoa(s) });
  state.relief = [r.status, cols, rows, Math.max(...v)];
  return state.relief;
}
