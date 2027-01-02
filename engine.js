// 길 하나를 받아 분 단위로 "운전자 졸음"의 바탕값을 계산한다.
// 미리 계산할 때(tools/build.html)와 앱에서 바로 계산할 때 같은 코드를 쓴다.
(function (global) {
  const R = 6371000, rad = (x) => (x * Math.PI) / 180;
  const dist = (a, b) => Math.hypot(rd(b[0] - a[0], a[1], b[1]), rad(b[1] - a[1])) * R;
  function rd(dLon, la1, la2) { return rad(dLon) * Math.cos(rad((la1 + la2) / 2)); }
  const heading = (a, b) => Math.atan2(rad(b[0] - a[0]) * Math.cos(rad(a[1])), rad(b[1] - a[1]));
  const wrap = (t) => Math.atan2(Math.sin(t), Math.cos(t));
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

  const cleanName = (s) => s.replace(/\s*[A-Za-z][A-Za-z\s]*$/, '').replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+\S+\s*방[향면]$/, '').replace(/\s+/g, '').replace(/(쉼터|휴게소)방향$/, '$1');

  // 점 p에서 선분 a-b에 내린 자리: 거리(m), 선분 위 비율, 좌표
  function foot(a, b, p) {
    const k = Math.cos(rad(p[1])), ax = (b[0] - a[0]) * k, ay = b[1] - a[1];
    const w = clamp((ax * (p[0] - a[0]) * k + ay * (p[1] - a[1])) / (ax * ax + ay * ay || 1), 0, 1);
    const q = [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w];
    return { d: dist(q, p), w, q };
  }

  // 휴게소 한가운데를 지도 앱에 넘기면 뒤쪽 마을길로 안내하기도 한다. 그런 곳은 달리던 길에서 far m 안쪽으로 당겨 그 길에서 바로 들어가게 한다.
  const pull = (q, p, d, far) => { const w = Math.min(1, far / (d || 1)); return [q[0] + (p[0] - q[0]) * w, q[1] + (p[1] - q[1]) * w]; };

  // 그때 고속도로를 달리는지(fast), 이름이 '로'나 '길'인 다른 길을 달리는지(local). 나들목·분기점처럼 이름이 없는 곳은 앞뒤 길이 모두 고속도로일 때만 고속도로로 본다. (55번 도로 = 중앙고속도로 대구-부산)
  function roadAt(route, sec) {
    const names = route.legs[0].steps.map((s) => s.name || s.ref || ''), fast = (n) => /고속|^55번 도로/.test(n || '');
    let t = 0, i = 0;
    for (; i < names.length - 1; i++) { t += route.legs[0].steps[i].duration; if (t > sec) break; }
    if (!names[i]) return { fast: fast(names.slice(0, i).reverse().find(Boolean)) && fast(names.slice(i).find(Boolean)), local: false };
    return { fast: fast(names[i]), local: !fast(names[i]) && /[로길]$/.test(names[i]) };
  }

  // 진행 방향 오른쪽에 있는 휴게소·졸음쉼터만 남긴다. 고속도로에서는 300m, 다른 길에서는 130m 안(더 먼 것은 옆 고속도로의 쉼터이기 쉽다).
  // rests.json 네 번째 칸(on) 1: 옆길에 붙지 않게 달리던 길 바로 위로 옮길 곳, 2: 국도변이라 고속도로에서 못 들어가는 곳, 3: 양쪽 방향에서 모두 들어가는 곳, 4: 한가운데 좌표로도 제대로 안내되는 곳
  // 다섯 번째 칸(hw) 1: 고속도로에서만 들어가는 곳. 나란히 난 국도를 달릴 때는 뺀다.
  function restsOn(route, rests, minutes) {
    const g = route.geometry.coordinates, du = route.legs[0].annotation.duration, t = [0];
    for (const d of du) t.push(t[t.length - 1] + d);
    const found = [], dropped = [], out = (a, b, x, m) => (a < x - m && b < x - m) || (a > x + m && b > x + m);
    for (const r of rests) {
      let f = { d: 1e9 }, at = 0;
      for (let i = 0; i < g.length - 1; i++) {
        if (out(g[i][1], g[i + 1][1], r.p[1], 0.004) || out(g[i][0], g[i + 1][0], r.p[0], 0.005)) continue;
        const v = foot(g[i], g[i + 1], r.p);
        if (v.d < f.d) { f = v; at = i; }
      }
      if (f.d > 300) continue;
      const sec = t[at] + (du[at] || 0) * f.w, min = Math.round(sec / 60), { fast, local } = roadAt(route, sec);
      if (min < 5 || min > minutes - 5 || (fast ? r.on === 2 : f.d > 130 || (local && r.hw))) continue;
      const long = dist(g[at], g[at + 1]) > 50, a = g[long ? at : Math.max(0, at - 2)], b = g[long ? at + 1 : Math.min(g.length - 1, at + 2)];
      const right = (b[0] - a[0]) * (r.p[1] - f.q[1]) - (b[1] - a[1]) * (r.p[0] - f.q[0]) < 0;
      (right || r.on === 3 ? found : dropped).push({ min, d: f.d, raw: r.n, name: cleanName(r.n), p: pull(f.q, r.p, f.d, r.on === 1 ? 2 : r.on > 2 ? f.d : 25) });
    }
    found.sort((a, b) => a.min - b.min);
    const seen = new Set();
    const kept = thin(found.filter((r) => !seen.has(r.name) && seen.add(r.name)));
    return { kept, dropped };
  }
  // 1분 안에 붙어 있는 것은 같은 자리로 보고 하나만 남긴다(달리는 길에서 더 가까운 쪽).
  function thin(list) {
    const out = [];
    for (const r of list) {
      const l = out[out.length - 1];
      if (!l || r.min - l.min > 1) out.push(r);
      else if (r.d < l.d) out[out.length - 1] = r;
    }
    return out;
  }

  // 30초마다의 위치. 경도·위도를 만 배 한 정수로, 앞 점과의 차이만 적는다.
  function lineOf(route, M) {
    const g = route.geometry.coordinates, du = route.legs[0].annotation.duration, out = [];
    let i = 0, t = 0, px = 0, py = 0;
    for (let k = 0; k <= M * 2; k++) {
      const s = (k / (M * 2)) * route.duration;
      while (i < du.length - 1 && t + du[i] < s) t += du[i++];
      const w = clamp((s - t) / (du[i] || 1), 0, 1), a = g[i], b = g[i + 1] || a;
      const x = Math.round((a[0] + (b[0] - a[0]) * w) * 1e4), y = Math.round((a[1] + (b[1] - a[1]) * w) * 1e4);
      out.push(x - px, y - py);
      px = x; py = y;
    }
    return out;
  }

  function analyze(route, rests) {
    const leg = route.legs[0], g = route.geometry.coordinates, M = Math.max(1, Math.round(route.duration / 60));
    // 단조로움: 앞뒤 5분 동안 길이 꺾인 정도와 갈림길 조작 수
    const turn = Array(M).fill(0), ops = Array(M).fill(0), du = leg.annotation.duration;
    let t = 0;
    for (let i = 0; i < du.length; i++) {
      if (i) {
        const d = (Math.abs(wrap(heading(g[i], g[i + 1]) - heading(g[i - 1], g[i]))) * 180) / Math.PI;
        if (d < 60) turn[Math.min(M - 1, Math.floor(t / 60))] += d;
      }
      t += du[i];
    }
    const roads = [];
    t = 0;
    for (const s of leg.steps) {
      const m = Math.min(M - 1, Math.floor(t / 60));
      if (!/new name|depart|arrive/.test(s.maneuver.type)) ops[m]++;
      const name = s.name || (s.ref ? s.ref.split(';')[0].trim() + '번 도로' : '');
      if (name && (!roads.length || roads[roads.length - 1][1] !== name)) roads.push([m, name]);
      t += s.duration;
    }
    const mono = turn.map((_, i) => {
      const lo = Math.max(0, i - 5), hi = Math.min(M, i + 5), k = 10 / (hi - lo);
      const sum = (A) => A.slice(lo, hi).reduce((x, y) => x + y, 0) * k;
      return sum(ops) > 2.5 ? 10 : Math.round(clamp((560 - sum(turn)) / 360, 0.1, 1) * 100);
    });
    const r = restsOn(route, rests || [], M);
    return { min: M, km: Math.round(route.distance / 1000), mono, roads, rests: r.kept.map((x) => [x.min, x.name, +x.p[0].toFixed(5), +x.p[1].toFixed(5)]), line: lineOf(route, M), debug: r };
  }

  const osrmUrl = (a, b) => `https://router.project-osrm.org/route/v1/driving/${a};${b}?overview=full&geometries=geojson&annotations=duration,distance&alternatives=2&steps=true`;
  // 한 곳에서 여러 곳까지의 길을 한 번에 묻는다. 길찾기 서버에 여러 번 묻지 않도록 출발지, 가, 출발지, 나... 를 잇는 길 하나로 묻고 가는 구간만 쓴다.
  const fanUrl = (a, list) => `https://router.project-osrm.org/route/v1/driving/${list.map((b) => `${a};${b}`).join(';')}?overview=full&geometries=polyline6&annotations=duration&steps=true&continue_straight=false`;
  function fan(j, count) { // 길이 없거나 배를 타는 곳은 null
    const s = j.routes[0].geometry, g = [];
    for (let i = 0, x = 0, y = 0; i < s.length;) {
      const next = () => { let v = 0, k = 0, c; do { c = s.charCodeAt(i++) - 63; v |= (c & 31) << k; k += 5; } while (c > 31); return v & 1 ? ~(v >> 1) : v >> 1; };
      y += next(); x += next();
      g.push([x / 1e6, y / 1e6]);
    }
    const out = [];
    let at = 0;
    j.routes[0].legs.forEach((leg, i) => {
      const n = leg.annotation.duration.length;
      if (i % 2 === 0) out.push(j.waypoints[i + 1].distance > 3000 || leg.steps.some((x) => x.mode === 'ferry') ? null : { duration: leg.duration, distance: leg.distance, geometry: { coordinates: g.slice(at, at + n + 1) }, legs: [leg] });
      at += n;
    });
    if (at !== g.length - 1 || out.length !== count) throw new Error('길 나누기');
    return out;
  }

  // ---- 졸음의 높이 ----
  const REST = 20; // 한 번 멈추는 시간(분). 15분 눈 붙이고, 잠들고 깨는 데 5분을 더 둔다
  // 운전 실험에서 가만히 쉬기만 한 것은 효과가 없었고(Horne & Reyner 1996), 15분이 안 되는 낮잠은 한 시간쯤 졸음을 줄였다(Reyner & Horne 1997).
  // 그래서 눈을 붙여도 달린 시간이 0으로 돌아가지 않고 60분은 남는 것으로 본다. 곧은 길에서 다시 졸리기 쉬워지기까지 한 시간이 된다.
  const LEFT = 60;
  // 눈을 붙이면 시간대, 깨어 있은 시간, 모자란 잠으로 졸린 몫도 얼마 동안 줄인다. 실제 고속도로 실험(Sagaspe 2007)에서 새벽 1시에 30분 눈 붙이고 2시부터 달리면
  // 차선을 넘은 횟수가 20~25세는 66%, 40~50세는 23% 줄었다. 작은 쪽인 23%를 쓴다. 횟수를 졸음의 높이로 바꿔 쓴 것은 이 앱이 정했다.
  // 한 시간 동안 줄이고(Reyner & Horne 1997), 갑자기 뛰지 않게 30분에 걸쳐 되돌린다. 30분은 이 앱이 정했다.
  // 5시간 못 되게 잔 사람도 10분 낮잠으로 졸음과 집중이 나아졌다. 20분 낮잠은 일부만 나아졌다(Brooks & Lack 2006). 졸음이 몇 % 줄었는지는 나오지 않아 같은 23%를 쓴다.
  const NAP_EASE = 0.23, EASE_FOR = 60, EASE_OUT = 30;
  const eased = (n) => 1 - NAP_EASE * clamp((EASE_FOR + EASE_OUT - n) / EASE_OUT, 0, 1); // n: 눈 붙이고 달린 시간(분)
  // 수면 시간. 사고 운전자 6,845명 연구(Tefft 2018)에서 사고 책임이 있을 오즈비는 7~9시간에 견주어
  // 6시간 1.3, 5시간 1.9, 4시간 2.9, 4시간 미만 15.1이었다. 10시간 이상은 1.3이지만 뚜렷한 차이가 아니어서 1로 둔다.
  const ODDS = (h) => (h < 4 ? 15.1 : h < 5 ? 2.9 : h < 6 ? 1.9 : h < 7 ? 1.3 : 1);
  // 같은 연구에서 3시간 넘게 이어 달린 운전자도 2.9였다. 그래서 모자란 잠을 "이미 달린 시간(분)"으로 바꾼다.
  // 6시간 44분, 5시간 109분, 4시간 180분. 바꾸는 방법은 이 앱이 정한 것이다.
  const debt = (h) => (180 * Math.log(ODDS(h))) / Math.log(2.9);
  // 깨어 있은 시간(분). 16시간쯤(15.84)을 넘으면 넘은 만큼 거의 곧게 집중이 끊긴다(Van Dongen 2003).
  // 졸음 사고 조사(Stutts 1999)에서 15~20시간 깨어 있은 사람은 9.4로 4~6시간 잔 사람(10.4)과 비슷했고, 20시간 이상은 56.6이었다.
  // 그래서 20시간에 4시간 잔 것과 같은 180분이 되게 한다. 이 조사는 밤 시간대를 따로 빼지 않았고 앱은 밤을 따로 더하므로 낮춰 잡았다.
  const LONG_UP = 960, TOO_LONG = 1200;
  const worn = (up) => (Math.max(0, up - LONG_UP) * 180) / (TOO_LONG - LONG_UP);
  const drowsyCut = 0.6; // 조심할 기준
  // 멈추지 않고 달려 기준에 닿는 시간(분). 곧은 길은 2시간. 국내 고속도로에서 2시간 넘게 이어 달린 차가 많은 구간일수록 졸음 사고가 많았다(김덕녕 외 2017).
  // 굽은 길은 사고 책임이 뚜렷이 커진 3시간(Tefft 2018)이다. 길에 따라 둘로 나눈 것은 이 앱이 정했다.
  const STRAIGHT = 120, WINDING = 180;
  // 하루 중 더 졸린 때. 한국도로공사 고속도로 사고 4,458건(2023~2025년) 가운데 졸음이 원인인 비율(%)을
  // 2시간 단위로 센 것이다. 세 해 모두 모양이 같았다. 난 사고 가운데 졸음의 몫이지 사고가 날 확률은 아니다.
  const CRASH = [27.0, 30.2, 29.9, 21.6, 13.1, 6.8, 14.0, 13.7, 10.9, 10.6, 12.5, 15.1];
  const CRASH_LOW = 6.8, CRASH_TOP = 30.2, DAY_TOP = 0.36; // 가장 낮은 10~12시를 0으로 두고 꼭대기를 DAY_TOP에 맞춘다. DAY_TOP은 이 앱이 정했다
  // 각 칸의 가운데 시각에 값을 두고 사이를 잇는다. 자정을 넘어가도 이어지게 양 끝에 하나씩 더 둔다.
  const DAY = CRASH.map((v, i) => [i * 2 + 1, (DAY_TOP * (v - CRASH_LOW)) / (CRASH_TOP - CRASH_LOW)]);
  DAY.unshift([DAY[11][0] - 24, DAY[11][1]]);
  DAY.push([DAY[1][0] + 24, DAY[1][1]]);
  // 자정부터 새벽 6시까지는 깨어 있은 시간에 따라 크게 다르다. 위 비율에는 밤새 깨어 있던 차가 섞여 있어 갓 일어난 사람에게 맞지 않는다.
  // 그래서 이때는 졸음 예측 식(Three Process Model, Ingre 외 2014)으로 9점 졸음 점수를 구한다. S는 깨어 있은 시간, C와 U는 시각이다.
  // 13.43은 날마다 밤 12시부터 7시간 자는 사람이 일어날 때의 S다. 모자란 잠은 debt로 따로 더한다. 깬 직후 한 시간쯤의 멍함(W)은 낮에도 넣지 않아 뺐다.
  const score9 = (h, up) => 10.6 - 0.6 * (2.4 + (13.43 - 2.4) * Math.exp(-0.0353 * up) + 2.5 * Math.cos((Math.PI / 12) * (h - 16.8)) - 0.5 + 0.5 * Math.cos((Math.PI / 6) * (h - 19.8)));
  // 7시에 일어나 오전 10시인 점수를 0, 7점을 조심할 기준으로 둔다. 6점을 넘으면 운전이 나빠진다(Åkerstedt 외 2014).
  const REF = score9(10, 3), NIGHT = (h, up) => (drowsyCut * Math.max(0, score9(h, up) - REF)) / (7 - REF);
  // 이 식을 쓰는 몫(0~1). 밤 10시부터 자정, 새벽 6시부터 7시 사이에 이어서 바뀐다.
  const nightly = (h) => (h < 6 ? 1 : h < 7 ? 7 - h : h > 22 ? (h - 22) / 2 : 0);
  const clockOf = (min) => (((min % 1440) + 1440) % 1440) / 60;
  // 시각 min에 up분째 깨어 있을 때 더할 졸음. 눈을 붙여도 얼마 동안 조금 줄 뿐이라 달린 시간과 따로 더한다.
  function dayPart(min, up) {
    const h = clockOf(min), k = DAY.findIndex((d) => d[0] > h), [a, x] = DAY[k - 1], [b, y] = DAY[k], w = nightly(h);
    return (1 - w) * (x + ((y - x) * (h - a)) / (b - a)) + w * NIGHT(h, up / 60);
  }
  // 시간대와 깨어 있은 시간을 함께 본 졸음. 아침과 낮에도 식의 점수를 구해 큰 쪽을 쓴다. 그러지 않으면 밤새 깨어 있던 사람이 해가 뜨자마자 멀쩡해진다.
  // 저녁 6시부터 8시 사이에 식을 뺀다. 저녁까지 쓰면 아침에 일어난 사람도 사고 자료보다 훨씬 일찍 졸리다고 나온다. 빼는 시각은 이 앱이 정했다.
  function awakePart(min, up) {
    const h = clockOf(min), long = (1 - nightly(h)) * (worn(up) / WINDING) * drowsyCut; // 새벽에는 오래 깨어 있은 몫이 식에 이미 들어 있다
    return Math.max(dayPart(min, up) + long, (h < 18 ? 1 : h < 20 ? (20 - h) / 2 : 0) * NIGHT(h, up / 60));
  }
  // 길의 곧은 정도를 앞뒤 6분과 섞어 고르게 한 값. 추천할 때 같은 길을 여러 번 계산하므로 남겨 둔다
  const smoothed = new WeakMap();
  function smooth(mono) {
    if (!smoothed.has(mono)) smoothed.set(mono, mono.map((_, i) => { const near = mono.slice(Math.max(0, i - 6), i + 7); return near.reduce((x, y) => x + y, 0) / near.length; }));
    return smoothed.get(mono);
  }
  // 떠나서 t분 뒤의 시간대 몫. 같은 이유로 마지막에 쓴 출발 시각과 일어난 시각의 것을 남겨 둔다
  let kept = { key: '', line: [] };
  function awakeLine(dep, up) {
    const key = `${dep},${up}`;
    if (kept.key !== key) kept = { key, line: [] };
    return kept.line;
  }
  // dep 출발 시각(분), up 출발할 때 깨어 있은 시간(분), sleep 수면 시간, at 눈 붙일 곳
  // 멈추면 20분 늦게 달리므로 밤에는 시간대 몫이 오른다. 일찍 멈춰 덜어 낼 운전 시간이 적으면 오른 몫이 더 커서, 눈을 붙였는데 더 졸리다고 나왔다.
  // 눈 붙이면 한 시간쯤 졸음이 준다는 실험과 맞지 않으므로, 담은 곳 가운데 k곳에만 들렀을 때를 모두 보고 가장 낮은 값을 쓴다. 그래서 담을수록 졸음이 늘지는 않는다.
  // 한 곳이라도 들렀다면 가장 최근에 지난 곳에서 눈 붙인 것이 늘 가장 낮으므로, k는 늦어진 시간에만 쓴다.
  // 조심할 기준(0.6)을 한참 넘는 밤에도 눈 붙인 효과가 보이도록 위를 자르지 않는다.
  function drowsy(r, { dep, up, sleep, at = new Set() }) {
    let last = 0, naps = 0; // 마지막으로 눈 붙인 곳(분)과 지금까지 지난 곳 수
    const short = (debt(sleep) / WINDING) * drowsyCut; // 모자란 잠의 몫
    const days = awakeLine(dep, up);
    return smooth(r.mono).map((m, i) => {
      if (at.has(i)) { last = i; naps++; }
      return Math.min(...Array.from({ length: naps + 1 }, (_, k) => {
        const s = k ? Math.min(last, LEFT) + i - last : i; // 쌓인 운전 시간(분)
        const t = i + k * REST, day = (days[t] ??= awakePart(dep + t, up + t));
        const dull = (m / 100) * Math.min(1, (s / STRAIGHT) * drowsyCut);
        // 굽은 길이라도 멈추지 않고 3시간을 넘기면 졸리기 쉬운 것으로 본다
        const tired = Math.min(drowsyCut * 1.2, (s / WINDING) * drowsyCut);
        return (short + day) * (k ? eased(i - last) : 1) + Math.max(dull, tired);
      }));
    });
  }
  // 기준을 넘는 구간. 사이가 gap분 이내면 하나로 본다.
  function spans(line, cut, gap) {
    const out = [];
    line.forEach((v, i) => {
      if (v < cut) return;
      const l = out[out.length - 1];
      if (l && i - l[1] <= gap) l[1] = i; else out.push([i, i]);
    });
    return out.map(([a, b]) => ({ a, b: b + 1, n: line.slice(a, b + 1).filter((v) => v >= cut).length }));
  }
  const long = (line, cut, n) => spans(line, cut, 6).filter((s) => s.n >= n);
  const total = (h) => h.reduce((x, s) => x + s.n, 0);
  // 눈 붙이지 않고 갈 때 졸리기 쉬운 시간(분)
  const strain = (r, who) => total(long(drowsy(r, { ...who, at: undefined }), drowsyCut, 5));

  // 눈 붙일 곳 고르기. 한 곳씩 늘려 가며, 들렀을 때 남는 졸린 시간이 가장 짧은 곳을 고른다.
  // 고르는 순서에 따라 덜 좋은 데서 멈출 수 있어, 졸리기 바로 전 곳을 차례로 고른 것과 견주고, 고른 곳을 하나씩 다른 곳으로 바꿔도 본다.
  // 남는 시간이 같으면 도착까지 한 시간이 안 남은 곳은 뒤로 미루고(눈 붙인 효과가 한 시간쯤 가므로 다 쓰지 못한다), 졸리기 시작하기 바로 전 곳을 고른다.
  // 한 곳을 더 들를 때마다 졸린 시간이 5분 이상 줄어야 담는다. 카카오맵에 담을 수 있는 5곳까지.
  // 눈 붙일 곳끼리는 60분 이상 떼고, 도착까지 30분이 안 남은 곳은 고르지 않는다. 60분, 5분, 30분은 앱이 정했다.
  const GAP = 60, VIA = 5, TAIL = 30, WORTH = 5;
  const score = (r, who, at) => total(long(drowsy(r, { ...who, at: new Set(at) }), drowsyCut, 5));
  // one이면 줄어드는 시간이 5분이 안 돼도 가장 나은 한 곳을 고른다.
  function choose(r, who, picked, tail, one = false) {
    const all = r.rests.map((x) => x[0]).filter((x) => x >= 20 && r.min - x >= tail);
    const free = (set) => all.filter((x) => [...picked, ...set].every((t) => Math.abs(t - x) >= GAP));
    const known = new Map(), left = (set) => { const key = [...set].sort((a, b) => a - b).join(); if (!known.has(key)) known.set(key, score(r, who, [...picked, ...set])); return known.get(key); };
    // set에 더할 만한 곳. 졸리기 시작하기 바로 전 곳부터 늘어놓는다. 남는 시간이 같으면 앞에 있는 것을 고른다.
    const next = (set) => {
      const from = (long(drowsy(r, { ...who, at: new Set([...picked, ...set]) }), drowsyCut, 5)[0] || { a: 0 }).a;
      return free(set).sort((x, y) => (x > from) - (y > from) || (x > from ? x - y : y - x)).map((x) => [...set, x]);
    };
    const pick = (sets) => sets.reduce((a, b) => (left(b) < left(a) ? b : a));
    const late = ([...set]) => r.min - set.pop() < EASE_FOR;
    const swap = (set) => { for (;;) { const to = pick([set, ...set.flatMap((_, i) => { const rest = set.filter((_, k) => k !== i); return free(rest).map((x) => [...rest, x]); })]); if (to === set) return set; set = to; } };
    if (one) return left([]) && all.length ? pick(next([]).sort((a, b) => late(a) - late(b))) : [];
    let best = [], now = [], chain = [];
    while (left(best) && picked.length + now.length < VIA && now.length - best.length < 2) {
      const more = next(now), link = next(chain);
      if (!more.length && !link.length) break;
      if (link.length) chain = link[0];
      now = pick([...(more.length ? [swap(pick([...more].sort((a, b) => late(a) - late(b))))] : []), ...(link.length ? [swap(chain)] : [])]);
      if (left(best) - left(now) >= WORTH * (now.length - best.length)) best = now;
    }
    return best.sort((a, b) => a - b);
  }
  // 도착까지 한 시간이 안 남은 곳은 멈추는 시간보다 졸음이 더 많이 줄 때만 권한다. 그렇지 않으면 그보다 앞에서만 다시 고른다.
  // 눈 붙일 곳끼리 60분 이상 떼므로 그런 곳은 마지막 한 곳뿐이다. tail이 0이면(도착 직전에라도 있는지 볼 때) 따지지 않는다.
  // 그렇게 해서 하나도 남지 않으면 가장 나은 한 곳은 권한다. 졸린 구간이 있는데 쉬어 갈 곳을 비워 두지 않기 위해서다. 이미 담은 곳이 있을 때는 더 권하지 않는다.
  function plan(r, who, picked = [], tail = TAIL) {
    let best = choose(r, who, picked, tail);
    if (!tail) return best;
    const end = best[best.length - 1], all = [...picked, ...best];
    if (best.length && r.min - end < EASE_FOR && score(r, who, all.filter((x) => x !== end)) - score(r, who, all) <= REST) best = choose(r, who, picked, EASE_FOR);
    return best.length || picked.length ? best : choose(r, who, picked, tail, true);
  }

  // ---- 돌아오는 길 ----
  // from(분)부터 그날 밤 12시 전까지 30분마다 나서 본다. by: 졸리기 쉬운 구간이 없는 가장 늦은 시각(없으면 null), best: 졸음이 가장 짧은 시각
  // after: 오후 2시쯤처럼 더 일찍 나서면 오히려 졸릴 때, by까지 이어서 괜찮은 첫 시각(그런 때가 없으면 null)
  function leaveBy(r, { from, wake, sleep }) {
    let by = null, best = null, low = Infinity, first = null, sleepy = false, after = null;
    for (let t = Math.ceil(from / 30) * 30; t < 1440; t += 30) {
      const s = strain(r, { dep: t, up: t - wake, sleep });
      if (s) { first = null; sleepy = true; } else { first ??= t; by = t; after = sleepy ? first : null; }
      if (s < low) { low = s; best = t; }
    }
    return { by, best, after };
  }

  // ---- 함께 추천된 곳 중 졸음이 짧은 한 곳 ----
  // 한 답 안에 id 와 함께 나온 횟수를 질문별로 센다. slug 질문에서 함께 나온 것을 먼저 치고, 나머지는 가장 많이 함께 나온 질문을 남긴다.
  function mates(said, id, slug) {
    const out = {};
    for (const [s, q] of Object.entries((said && said.questions) || {})) {
      const n = {}, own = s === slug;
      for (const set of q.together) if (set.includes(id)) for (const p of set) if (p !== id) n[p] = (n[p] || 0) + 1;
      for (const p in n) if (n[p] >= 2 && said.places[p] && (!out[p] || own > out[p].own || (own === out[p].own && n[p] > out[p].n))) out[p] = { id: p, n: n[p], slug: s, q, own };
    }
    return Object.values(out).sort((a, b) => b.own - a.own || b.n - a.n);
  }
  // a 길보다 b 길의 졸음이 짧은지. 졸리기 쉬운 시간이 15분 이상 줄어야 한다.
  // same: 가는 시간이 20분 안쪽으로 비슷하다. 가까워서 줄어든 만큼(짧아진 분)을 빼고도 15분 이상 줄어야 한다.
  // 아니면 더 가까운 곳이고, 이때는 절반 이하로 줄어야 한다. 기준값은 앱이 정했다.
  const NEAR = 20, SAVE = 15;
  function better(a, b, who) {
    const sum = strain(a, who), left = strain(b, who), closer = a.min - b.min, extra = sum - left - Math.max(0, closer);
    if (closer < -NEAR || sum - left < SAVE) return null;
    const same = closer <= NEAR && extra >= SAVE;
    return same || left <= sum / 2 ? { same, extra, left } : null;
  }
  // 같은 질문, 가는 시간이 비슷한 곳, 조심할 시간이 짧은 곳, 자주 함께 나온 곳 순으로 하나를 고른다.
  function easier(said, id, slug, routeOf, who) {
    const me = routeOf(id);
    return (me && mates(said, id, slug).map((m) => { const r = routeOf(m.id), b = r && better(me, r, who); return b && { ...m, ...b, r }; }).filter(Boolean)
      .sort((a, b) => b.own - a.own || b.same - a.same || a.left - b.left || b.n - a.n || b.r.min - a.r.min)[0]) || null;
  }
  // 이번 주에 새로 나온 목적지. 없는 주에는 지난주보다 추천이 많이 는 3곳. count: 그 가운데 길을 계산해 둔 곳의 수
  // 앱과 미리 적는 글(tools/pages.js)이 함께 쓰는 말
  const oclock = (at, t = ((at % 1440) + 1440) % 1440) => `${t % 1440 < 720 ? '오전' : '오후'} ${Math.floor(t / 60) % 12 || 12}시${t % 60 ? ` ${t % 60}분` : ''}`;
  const leaveWhen = ({ by, after }) => (after === null ? `${oclock(by)}까지` : after === by ? `${oclock(by)}에` : `${oclock(after)}~${after < 720 && by >= 720 ? oclock(by) : oclock(by).replace(/^\S+ /, '')}에`);
  const picked = (said, id) => { const { group, n, total } = said.places[id]; return `, ${group} AI 답 ${total}편 ${n === total ? '모두' : `중 ${n}편`} 추천${(said.fresh || []).includes(id) ? ', 이번 주 새로 추천' : ''}`; };
  function newcomers(said, data) {
    const road = (p) => data.routes[`${data.places[p] && data.places[p].jeju ? 'jeju' : 'seoul'}-${p}`], up = said.risen || {}, more = (p) => said.places[p].n - up[p];
    const count = (said.fresh || []).filter(road).length;
    if (count) return { ids: said.fresh, count, fresh: true };
    const ids = Object.keys(up).filter((p) => road(p) && said.places[p]).sort((p, q) => more(q) - more(p)).slice(0, 3);
    return { ids, count: ids.length, fresh: false };
  }
  global.Engine = { oclock, leaveWhen, picked, newcomers, mates, easier, plan, leaveBy, VIA, WORTH, LEFT, score, analyze, osrmUrl, fanUrl, fan, dist, debt, REST, LONG_UP, TOO_LONG, drowsyCut, dayPart, drowsy, long, total, strain };
})(window);
