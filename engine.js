// 길 하나를 받아 분 단위로 "옆자리 멀미"와 "운전자 졸음"의 바탕값을 계산한다.
// 미리 계산할 때(tools/build.html)와 앱에서 바로 계산할 때 같은 코드를 쓴다.
(function (global) {
  const R = 6371000, rad = (x) => (x * Math.PI) / 180;
  const dist = (a, b) => Math.hypot(rd(b[0] - a[0], a[1], b[1]), rad(b[1] - a[1])) * R;
  function rd(dLon, la1, la2) { return rad(dLon) * Math.cos(rad((la1 + la2) / 2)); }
  const heading = (a, b) => Math.atan2(rad(b[0] - a[0]) * Math.cos(rad(a[1])), rad(b[1] - a[1]));
  const wrap = (t) => Math.atan2(Math.sin(t), Math.cos(t));
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

  // 옆으로 번갈아 쏠리는 세기(1초 간격, 제곱값). 교차로 회전은 뺀다.
  function swaySquares(route) {
    const STEP = 10, CAP = 3; // 10m 간격, 옆 쏠림은 3m/s²까지 감속한다고 본다
    const g = route.geometry.coordinates, an = route.legs[0].annotation;
    const turns = route.legs[0].steps
      .filter((s) => (!/new name|continue|notification|depart/.test(s.maneuver.type) || /left|right|uturn/.test(s.maneuver.modifier || '')) && !/slight/.test(s.maneuver.modifier || ''))
      .map((s) => s.maneuver.location);
    const cum = [0];
    for (let i = 1; i < g.length; i++) cum.push(cum[i - 1] + dist(g[i - 1], g[i]));
    const n = Math.floor(cum[cum.length - 1] / STEP), P = [], V = [];
    let j = 0;
    for (let k = 0; k <= n; k++) {
      const s = k * STEP;
      while (j < g.length - 2 && cum[j + 1] < s) j++;
      const seg = cum[j + 1] - cum[j] || 1, t = clamp((s - cum[j]) / seg, 0, 1);
      P.push([g[j][0] + (g[j + 1][0] - g[j][0]) * t, g[j][1] + (g[j + 1][1] - g[j][1]) * t]);
      V.push(clamp((an.distance[j] || seg) / (an.duration[j] || 1), 2, 33));
    }
    const skip = new Uint8Array(n + 1);
    let from = 0;
    for (const m of turns) {
      let bi = from, bd = 1e9;
      for (let k = from; k <= n; k++) {
        const d = Math.abs(P[k][0] - m[0]) + Math.abs(P[k][1] - m[1]);
        if (d < bd) { bd = d; bi = k; }
        if (bd < 2e-4 && d > 5e-3) break;
      }
      for (let k = Math.max(0, bi - 6); k <= Math.min(n, bi + 6); k++) skip[k] = 1;
      from = bi;
    }
    const sec = [];
    let T = 0;
    for (let k = 0; k <= n; k++) {
      const w = Math.max(3, Math.round((V[k] * 2) / STEP));
      let v = V[k], a = 0;
      if (k >= w && k + w <= n) {
        const th = wrap(heading(P[k], P[k + w]) - heading(P[k - w], P[k])), q = Math.abs(th) / (w * STEP);
        if (v * v * q > CAP) v = Math.sqrt(CAP / q);
        v = Math.max(v, 4);
        a = skip[k] ? 0 : Math.min(CAP, v * v * q) * Math.sign(th);
      }
      const e = T + STEP / v;
      for (let u = Math.ceil(T); u < e; u++) sec[u] = a;
      T = e;
    }
    const N = sec.length, ps = [0], out = [];
    for (let i = 0; i < N; i++) ps.push(ps[i] + (sec[i] || 0));
    for (let i = 0; i < N; i++) {
      const lo = Math.max(0, i - 15), hi = Math.min(N, i + 16), h = (sec[i] || 0) - (ps[hi] - ps[lo]) / (hi - lo);
      out.push(h * h);
    }
    return out;
  }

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
    const q = swaySquares(route), sway = [];
    for (let i = 0; i < M; i++) {
      const s = q.slice(Math.floor((i / M) * q.length), Math.floor(((i + 1) / M) * q.length));
      sway.push(Math.round(10 * Math.sqrt(s.reduce((x, y) => x + y, 0) / (s.length || 1))));
    }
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
    return { min: M, km: Math.round(route.distance / 1000), sway, mono, roads, rests: r.kept.map((x) => [x.min, x.name, +x.p[0].toFixed(5), +x.p[1].toFixed(5)]), line: lineOf(route, M), debug: r };
  }

  const osrmUrl = (a, b) => `https://router.project-osrm.org/route/v1/driving/${a};${b}?overview=full&geometries=geojson&annotations=duration,distance&alternatives=2&steps=true`;

  // ---- 졸음과 멀미의 높이 ----
  const REST = 20; // 한 번 멈추는 시간(분). 15분 눈 붙이고, 잠들고 깨는 데 5분을 더 둔다
  // 운전 실험에서 가만히 쉬기만 한 것은 효과가 없었고(Horne & Reyner 1996), 15분이 안 되는 낮잠은 한 시간쯤 졸음을 줄였다(Reyner & Horne 1997).
  // 그래서 눈을 붙여도 달린 시간이 0으로 돌아가지 않고 30분은 남는 것으로 본다. 30분은 이 앱이 정했다.
  const LEFT = 30;
  // 수면 시간. 사고 운전자 6,845명 연구(Tefft 2018)에서 사고 책임이 있을 오즈비는 7~9시간에 견주어
  // 6시간 1.3, 5시간 1.9, 4시간 2.9, 4시간 미만 15.1이었다. 10시간 이상은 1.3이지만 뚜렷한 차이가 아니어서 1로 둔다.
  const ODDS = (h) => (h < 4 ? 15.1 : h < 5 ? 2.9 : h < 6 ? 1.9 : h < 7 ? 1.3 : 1);
  // 같은 연구에서 3시간 넘게 이어 달린 운전자도 2.9였다. 그래서 모자란 잠을 "이미 달린 시간(분)"으로 바꾼다.
  // 6시간 44분, 5시간 109분, 4시간 180분. 바꾸는 방법은 이 앱이 정한 것이다.
  const debt = (h) => (180 * Math.log(ODDS(h))) / Math.log(2.9);
  // 적게 자면 달리는 동안 졸음도 더 빨리 쌓인다. 2시간 운전에서는 막판에 차이가 났고(Zeller 2020),
  // 50분 운전에서는 뚜렷하지 않았다(Cellini 2023). 그래서 작게 잡는다: 6시간 1.07배, 5시간 1.18배, 4시간 이하 1.3배. 이 값은 앱이 정했다.
  const speed = (h) => 1 + 0.3 * Math.min(1, debt(h) / 180);
  // 깨어 있은 시간(분). 16시간쯤(15.84)을 넘으면 넘은 만큼 거의 곧게 집중이 끊긴다(Van Dongen 2003).
  // 졸음 사고 조사(Stutts 1999)에서 15~20시간 깨어 있은 사람은 9.4로 4~6시간 잔 사람(10.4)과 비슷했고, 20시간 이상은 56.6이었다.
  // 그래서 20시간에 4시간 잔 것과 같은 180분이 되게 한다. 이 조사는 밤 시간대를 따로 빼지 않았고 앱은 밤을 따로 더하므로 낮춰 잡았다.
  const LONG_UP = 960, TOO_LONG = 1200;
  const worn = (up) => (Math.max(0, up - LONG_UP) * 180) / (TOO_LONG - LONG_UP);
  const SWAY_MIN = 7, SWAY_BIG = 10, SWAY_TOP = 26, DROWSY = 0.75;
  const drowsyCut = DROWSY / 1.25, bigCut = SWAY_BIG / SWAY_TOP; // 조심할 기준
  // 0~1 높이
  function sway(r) {
    return r.sway.map((_, i) => {
      const s = r.sway.slice(Math.max(0, i - 1), i + 2), m = s.reduce((x, y) => x + y, 0) / s.length;
      return m < SWAY_MIN ? 0 : Math.min(1, m / SWAY_TOP);
    });
  }
  // 하루 중 더 졸린 때. 한국도로공사 고속도로 사고 4,458건(2023~2025년) 가운데 졸음이 원인인 비율(%)을
  // 2시간 단위로 센 것이다. 세 해 모두 모양이 같았다. 난 사고 가운데 졸음의 몫이지 사고가 날 확률은 아니다.
  const CRASH = [27.0, 30.2, 29.9, 21.6, 13.1, 6.8, 14.0, 13.7, 10.9, 10.6, 12.5, 15.1];
  const CRASH_LOW = 6.8, CRASH_TOP = 30.2, DAY_TOP = 0.36; // 가장 낮은 10~12시를 0으로 두고 꼭대기를 DAY_TOP에 맞춘다
  // 각 칸의 가운데 시각에 값을 두고 사이를 잇는다. 자정을 넘어가도 이어지게 양 끝에 하나씩 더 둔다.
  const DAY = [...CRASH.map((v, i) => [i * 2 + 1, (DAY_TOP * (v - CRASH_LOW)) / (CRASH_TOP - CRASH_LOW)])];
  DAY.unshift([DAY[11][0] - 24, DAY[11][1]]);
  DAY.push([DAY[1][0] + 24, DAY[1][1]]);
  // 눈을 붙여도 없어지지 않으므로 달린 시간과 따로 더한다.
  function dayPart(min) {
    const h = (((min % 1440) + 1440) % 1440) / 60, k = DAY.findIndex((d) => d[0] > h), [a, x] = DAY[k - 1], [b, y] = DAY[k];
    return x + ((y - x) * (h - a)) / (b - a);
  }
  // dep 출발 시각(분), up 출발할 때 깨어 있은 시간(분), sleep 수면 시간, at 눈 붙일 곳
  function drowsy(r, { dep, up, sleep, at = new Set() }) {
    let last = 0, rested = 0;
    const short = (debt(sleep) / 150) * drowsyCut; // 모자란 잠은 눈을 붙여도 없어지지 않는다
    return r.mono.map((_, i) => {
      const near = r.mono.slice(Math.max(0, i - 6), i + 7), m = near.reduce((x, y) => x + y, 0) / near.length;
      const day = dayPart(dep + i + rested);
      if (at.has(i)) { last = i - Math.min(LEFT, i - last); rested += REST; }
      const since = (i - last) * speed(sleep), long = (worn(up + i + rested) / 150) * drowsyCut; // 오래 깨어 있은 것도 눈을 붙여서는 풀리지 않는다
      const dull = ((m / 100) * Math.min(1.25, since / 120)) / 1.25;
      // 굽은 길이라도 멈추지 않고 2시간 반을 넘기면 졸리기 쉬운 것으로 본다
      const tired = Math.min(drowsyCut * 1.2, (since / 150) * drowsyCut);
      return Math.min(1, short + long + day + Math.max(dull, tired));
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
  // 눈 붙이지 않고 갈 때 조심할 시간(분)
  const strain = (r, who) => ({ drive: total(long(drowsy(r, { ...who, at: undefined }), drowsyCut, 5)), side: total(long(sway(r), bigCut, 3)) });

  // 졸리기 전에 눈 붙일 곳. 졸리기 쉬운 구간마다 그 앞의 마지막 눈 붙일 곳을 고르고, 없으면 구간 안의 첫 눈 붙일 곳을 고른다.
  // 눈 붙일 곳끼리는 60분 이상 떼고, 눈 붙이고 나서 덜 졸릴 구간이 5분도 안 남으면 고르지 않는다. 카카오맵에 담을 수 있는 5곳까지. 60분과 5분은 앱이 정했다.
  const GAP = 60, VIA = 5;
  const score = (r, who, at) => total(long(drowsy(r, { ...who, at: new Set(at) }), drowsyCut, 5));
  function plan(r, who, picked = []) {
    const R = r.rests.map((x) => x[0]), out = [];
    while (picked.length + out.length < VIA) {
      const taken = [...picked, ...out], hard = long(drowsy(r, { ...who, at: new Set(taken) }), drowsyCut, 5);
      const free = R.filter((x) => x >= 20 && taken.every((t) => Math.abs(t - x) >= GAP));
      // x에서 눈 붙이고 나서 다음 눈 붙일 곳까지 남은 졸린 시간
      const after = (x) => { const to = Math.min(...taken.filter((t) => t > x)); return hard.reduce((n, s) => n + Math.max(0, Math.min(s.b, to) - Math.max(s.a, x)), 0); };
      let at;
      for (const s of hard) {
        const last = Math.max(0, ...taken.filter((t) => t <= s.a));
        at = [free.filter((x) => x > last && x <= s.a).pop(), free.find((x) => x > s.a && x < s.b)].find((x) => x !== undefined && after(x) >= 5);
        if (at !== undefined) break;
      }
      if (at === undefined) break;
      // 눈을 붙여도 졸린 시간이 줄지 않으면 담지 않는다. 잠이 많이 모자라거나 한밤중이면 이렇게 된다.
      if (score(r, who, [...taken, at]) >= score(r, who, taken)) break;
      out.push(at);
    }
    return out.sort((a, b) => a - b);
  }

  // ---- 함께 추천된 곳 중 길이 더 편한 한 곳 ----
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
  // a 길보다 b 길이 편한지. 졸음과 멀미 어느 쪽도 5분 넘게 늘지 않고, 조심할 시간이 15분 이상 줄어야 한다.
  // same: 가는 시간이 20분 안쪽으로 비슷하다. 가까워서 줄어든 만큼(짧아진 분)을 빼고도 15분 이상 줄어야 한다.
  // 아니면 더 가까운 곳이고, 이때는 절반 이하로 줄어야 한다. 기준값은 앱이 정했다.
  const NEAR = 20, SAVE = 15;
  function better(a, b, who) {
    const x = strain(a, who), y = strain(b, who), sum = x.drive + x.side, left = y.drive + y.side, closer = a.min - b.min, extra = sum - left - Math.max(0, closer);
    if (closer < -NEAR || y.drive > x.drive + 5 || y.side > x.side + 5 || sum - left < SAVE) return null;
    const same = closer <= NEAR && extra >= SAVE;
    return same || left <= sum / 2 ? { same, extra, left } : null;
  }
  // 같은 질문, 가는 시간이 비슷한 곳, 조심할 시간이 짧은 곳, 자주 함께 나온 곳 순으로 하나를 고른다.
  function easier(said, id, slug, routeOf, who) {
    const me = routeOf(id);
    return (me && mates(said, id, slug).map((m) => { const r = routeOf(m.id), b = r && better(me, r, who); return b && { ...m, ...b, r }; }).filter(Boolean)
      .sort((a, b) => b.own - a.own || b.same - a.same || a.left - b.left || b.n - a.n || b.r.min - a.r.min)[0]) || null;
  }
  // 100분 넘게 달린 뒤에 길이 얼마나 단조로운지(0~100)
  const dullLate = (r) => { const m = r.mono.slice(100); return m.length ? m.reduce((x, y) => x + y, 0) / m.length : 0; };

  global.Engine = { mates, easier, dullLate, plan, VIA, LEFT, analyze, osrmUrl, dist, debt, REST, LONG_UP, TOO_LONG, drowsyCut, bigCut, dayPart, CRASH, CRASH_TOP, sway, drowsy, long, total, strain };
})(window);
