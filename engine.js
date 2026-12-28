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

  // 진행 방향 오른쪽, 300m 안에 있는 휴게소·졸음쉼터만 남긴다.
  function restsOn(route, rests, minutes) {
    const g = route.geometry.coordinates, du = route.legs[0].annotation.duration, t = [0];
    for (const d of du) t.push(t[t.length - 1] + d);
    const found = [], dropped = [];
    for (const r of rests) {
      let best = 1e9, at = 0;
      for (let i = 0; i < g.length; i++) {
        if (Math.abs(g[i][1] - r.p[1]) > 0.004 || Math.abs(g[i][0] - r.p[0]) > 0.005) continue;
        const d = dist(g[i], r.p);
        if (d < best) { best = d; at = i; }
      }
      if (best > 300) continue;
      const a = g[Math.max(0, at - 2)], b = g[Math.min(g.length - 1, at + 2)];
      const hx = (b[0] - a[0]) * Math.cos(rad(a[1])), hy = b[1] - a[1];
      const dx = (r.p[0] - g[at][0]) * Math.cos(rad(a[1])), dy = r.p[1] - g[at][1];
      const min = Math.round(t[at] / 60), row = { min, raw: r.n, name: cleanName(r.n) };
      if (min < 5 || min > minutes - 5) continue;
      (hx * dy - hy * dx < 0 ? found : dropped).push(row);
    }
    found.sort((a, b) => a.min - b.min);
    const seen = new Set();
    const kept = thin(found.filter((r) => !seen.has(r.name) && seen.add(r.name)));
    return { kept, dropped };
  }
  // 1분 안에 붙어 있는 것은 같은 자리로 보고 하나만 남긴다(뒤쪽, 같은 시각이면 긴 이름).
  function thin(list) {
    const out = [];
    for (const r of list) {
      const l = out[out.length - 1];
      if (!l || r.min - l.min > 1) out.push(r);
      else if (r.min > l.min || r.name.length > l.name.length) out[out.length - 1] = r;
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
    return { min: M, km: Math.round(route.distance / 1000), sway, mono, roads, rests: r.kept.map((x) => [x.min, x.name]), line: lineOf(route, M), debug: r };
  }

  const osrmUrl = (a, b) => `https://router.project-osrm.org/route/v1/driving/${a};${b}?overview=full&geometries=geojson&annotations=duration,distance&alternatives=2&steps=true`;

  global.Engine = { analyze, osrmUrl, dist };
})(window);
