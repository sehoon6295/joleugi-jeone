// 봉우리 높이를 OpenStreetMap에 적힌 값으로 바꾼다. 적혀 있지 않으면 0으로 두고 화면에는 이름만 보인다.
// spots()가 모두 끝난 뒤 콘솔에서 peaks() 로 한 번 부른다. (로컬에서만 씀)
async function peaks() {
  const o = await osm('[out:json][timeout:40][maxsize:134217728];node(33,125.8,38.7,129.7)[natural=peak][name][ele];out;');
  if (!o) { state.step = '봉우리 자료 없음'; return; }
  state.peaks = {};
  for (const [id, p] of Object.entries(await getPlaces())) {
    const r = await fetch(`/data/spot-${id}.json`);
    if (!r.ok) continue;
    const j = await r.json(), [lon, lat] = FRAME[id] || p.at, kx = 111.32 * Math.cos((lat * Math.PI) / 180);
    if (!j.peaks.length) continue;
    for (const q of j.peaks) {
      const x = lon + ((q[1] / 1000 - 0.5) * j.km) / kx, y = lat - ((q[2] / 1000 - 0.5) * j.km) / 111.13;
      const e = o.elements.find((n) => n.tags.name === q[0] && Math.abs(n.lon - x) < 0.003 && Math.abs(n.lat - y) < 0.003);
      q[3] = e ? Math.round(parseFloat(e.tags.ele)) || 0 : 0;
    }
    await save(`spot-${id}.json`, j);
    state.peaks[id] = j.peaks.map((q) => q[0] + q[3]).join(' ');
  }
  state.step = '봉우리 끝';
}
