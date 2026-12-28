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

// 휴게소까지 새로 받으려면 build(true)
async function build(fresh) {
  const rests = fresh ? await getRests() : (await json('../data/rests.json')).map(([n, x, y]) => ({ n, p: [x, y] }));
  const places = await getPlaces();
  if (!rests || !Object.keys(places).length) { state.step = '자료 없음'; return; }
  const out = { made: new Date().toISOString().slice(0, 10), origins: {}, places: {}, routes: {} };
  Object.assign(state, { failed: [], ferry: [], snap: {}, out });
  for (const [k, v] of Object.entries(ORIGINS)) out.origins[k] = v[0];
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
    out.routes[id] = land.slice(0, 2).map((r) => { const a = Engine.analyze(r, rests); delete a.debug; return a; });
    state.snap[pk] = Math.round(j.waypoints[1].distance);
  }
  // 받지 못한 길이 많으면 있던 자료를 덮지 않는다
  if (state.failed.length > 5) { state.step = '실패가 많아 저장하지 않음'; return; }
  const r = await save('routes.json', out);
  state.step = r.ok ? '끝' : '저장 실패 ' + r.status;
  log(state.step);
}
