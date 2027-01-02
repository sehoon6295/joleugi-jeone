// 졸음 지도: 오늘 잔 시간과 떠날 시각으로, 쉬지 않고 달릴 수 있는 만큼을 노랗게 켠다.
//   눈 붙이면 더 갈 수 있는 길은 하얗게 잇는다. 추천한 곳에 들러도 졸음이 REST분 넘게 남는 길은 잇지 않는다.
//   길 모양은 data/lines-*.json(30초마다 한 점), 땅은 data/relief.json 에서 온다.
//   졸음도 눈 붙일 곳도 그래프와 같은 식(engine.js)으로 계산한다.
window.Reach = ({ data, said, news, load, points, dur, go }) => {
  const $ = (id) => document.getElementById(id), box = $('reachmap'), cv = box.querySelector('canvas'), k = cv.getContext('2d');
  if (!k) return { draw() {} };
  const MAIN = [125.95, 34.3, 129.68, 38.42], JEJU = [126.12, 33.18, 126.98, 33.6];
  const C = { road: '#3d9c7b', far: '#b9dccd', go: '#f6c631', dot: '#8fc8b2', ink: '#fff', halo: '#0a5a40', nap: '#d9efe5', fresh: '#ff8a5c' };
  const FONT = '"Pretendard Variable", Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let list = [], from = '', seen = false, pick = null, mine = false, land = null, base = null, shape = null, W = 0, H = 0, D = 1, X, Y, raf = 0, near = false, shown = false, job = 0, last = null;

  // 눈 붙일 곳을 골라 본다. 길마다 수십 ms가 걸려 화면이 멈추지 않게 나눠서 하고, 한 번 구한 것은 다시 쓴다
  const known = new Map(), NUM = ['', '한', '두', '세', '네', '다섯'];
  const keyOf = (t) => [from, t.id, last.dep, last.up, last.sleep].join();
  function napOf(t) {
    if (last.no || t.ok) return { n: 0, left: 0 };
    const key = keyOf(t);
    if (!known.has(key)) { const at = Engine.plan(t.r, last); known.set(key, { n: at.length, left: Engine.score(t.r, last, at) }); }
    return known.get(key);
  }
  const napped = (t) => !last.no && !t.ok && last.up + t.min < Engine.TOO_LONG && napOf(t).n > 0 && napOf(t).left <= Engine.REST;
  let turn = 0, counted = false;
  async function sort() {
    const id = ++turn; counted = false; count();
    for (const t of list) t.by = t.to;
    let t0 = performance.now();
    for (const t of list) {
      t.nap = napped(t); if (t.nap) t.by = 1;
      if (performance.now() - t0 > 12) { await new Promise((ok) => setTimeout(ok)); if (id !== turn) return; t0 = performance.now(); }
    }
    counted = true; count(); card();
    if (list[0].p) run();
  }
  function count() {
    const a = list.filter((t) => t.ok).length, b = list.filter((t) => t.nap).length;
    $('reachn1').textContent = `${a}곳`; $('reachn2').textContent = counted ? `${b}곳` : ''; $('reachn3').textContent = counted ? `${list.length - a - b}곳` : '';
  }

  const fit = () => {
    W = box.clientWidth; H = box.clientHeight; D = Math.min(3, devicePixelRatio || 1);
    cv.width = Math.round(W * D); cv.height = Math.round(H * D);
    const [x0, y0, x1, y1] = last.jeju ? JEJU : MAIN, c = Math.cos(((y0 + y1) / 2) * Math.PI / 180), pad = 14;
    const s = Math.min((W - 2 * pad) / ((x1 - x0) * c), (H - 2 * pad) / (y1 - y0));
    X = (x) => W / 2 + (x - (x0 + x1) / 2) * c * s; Y = (y) => H / 2 - (y - (y0 + y1) / 2) * s;
    base = null;
  };
  // 작은 그림을 늘리는 방법이 브라우저마다 달라, 아이폰에서는 해안선이 계단처럼 나왔다. 어디서나 같게 둘레 네 칸씩의 값을 섞어 직접 늘린다
  const near4 = (x) => ((x = Math.abs(x)) < 1 ? 7 * x ** 3 - 12 * x * x + 16 / 3 : x < 2 ? -7 / 3 * x ** 3 + 12 * x * x - 20 * x + 32 / 3 : 0) / 6;
  function stretch(v, cols, rows, w, h, at, size) { // v: 칸의 값, at과 size: 그림이 놓이는 자리(화면 px)
    const axis = (n, from, long, count) => Array.from({ length: n }, (_, i) => { const p = (((i + 0.5) / D - from) / long) * count - 0.5, k = Math.floor(p); return p < -0.5 || p > count - 0.5 ? null : [-1, 0, 1, 2].map((j) => [Math.max(0, Math.min(count - 1, k + j)), near4(p - k - j)]); });
    const ax = axis(w, at[0], size[0], cols), out = new Float32Array(w * h), row = new Float32Array(cols);
    axis(h, at[1], size[1], rows).forEach((ys, y) => {
      if (!ys) return;
      for (let c = 0; c < cols; c++) { row[c] = 0; for (const [r, k] of ys) row[c] += v[r * cols + c] * k; }
      for (let x = 0; x < w; x++) if (ax[x]) { const [a, b, c, d] = ax[x]; out[y * w + x] = row[a[0]] * a[1] + row[b[0]] * b[1] + row[c[0]] * c[1] + row[d[0]] * d[1]; }
    });
    return out;
  }
  // 땅: 2km 칸을 부드럽게 늘린 뒤 바다와 땅의 경계만 또렷하게 자른다. 41보다 작은 값은 칸에 땅이 일부만 있다는 뜻이다
  function ground() {
    const v = [...atob(land.v)].map((c, i) => (land.x0 + (i % land.cols) * land.dx > 129.15 && land.y1 - Math.floor(i / land.cols) * land.dy < 34.85 ? 0 : c.charCodeAt(0))), small = (paint) => { const c = document.createElement('canvas'); c.width = land.cols; c.height = land.rows; const q = c.getContext('2d'), im = q.createImageData(land.cols, land.rows); for (let i = 0; i < v.length; i++) paint(im.data, i * 4, v[i]); q.putImageData(im, 0, 0); return c; };
    const at = [X(land.x0 - land.dx / 2), Y(land.y1 + land.dy / 2)], size = [X(land.x0 + (land.cols - 0.5) * land.dx) - at[0], Y(land.y1 - (land.rows - 0.5) * land.dy) - at[1]];
    const big = document.createElement('canvas'); big.width = cv.width; big.height = cv.height;
    const q = big.getContext('2d'); q.imageSmoothingQuality = 'high'; q.scale(D, D);
    const im = q.createImageData(big.width, big.height), d = im.data, part = stretch(v.map((h) => Math.min(41, h)), land.cols, land.rows, big.width, big.height, at, size);
    for (let i = 0; i < part.length; i++) { const k = i * 4; d[k] = 17; d[k + 1] = 122; d[k + 2] = 88; d[k + 3] = Math.max(0, Math.min(255, (part[i] - 19) * 75)); }
    q.putImageData(im, 0, 0);
    q.globalCompositeOperation = 'source-atop';
    q.drawImage(small((e, i, h) => { e[i] = 6; e[i + 1] = 70; e[i + 2] = 50; e[i + 3] = Math.max(0, Math.min(120, (h - 60) * 1.1)); }), ...at, ...size);
    return big;
  }
  function stroke(c, p, a, b, color, width) {
    if (b - a < 0.5) return;
    c.beginPath();
    for (let i = Math.floor(a); i <= Math.min(p.length - 1, Math.round(b)); i++) c.lineTo(X(p[i][0]), Y(p[i][1]));
    c.strokeStyle = color; c.lineWidth = width; c.stroke();
  }
  function ready() {
    base = document.createElement('canvas'); base.width = cv.width; base.height = cv.height;
    const c = base.getContext('2d');
    c.drawImage(ground(), 0, 0);
    c.scale(D, D); c.lineCap = c.lineJoin = 'round';
    for (const t of list) stroke(c, t.p, 0, t.p.length, C.road, 2);
  }
  function paint() {
    if (!land || !W || (!list.length && !last.own) || list.some((t) => !t.p)) return;
    if (!base) ready();
    k.setTransform(1, 0, 0, 1, 0, 0); k.clearRect(0, 0, cv.width, cv.height); k.drawImage(base, 0, 0);
    k.scale(D, D); k.lineCap = k.lineJoin = 'round';
    const on = list.find((t) => t.id === pick), s = W > 560 ? 1.25 : 1;
    for (const t of list) stroke(k, t.p, 0, (t.p.length - 1) * t.w, C.nap, 2 * s);
    if (on) stroke(k, on.p, 0, on.p.length, on.w > 0.985 ? '#fff' : C.far, 4 * s);
    for (const t of list) stroke(k, t.p, 0, (t.p.length - 1) * t.f, C.go, 3.5 * s);
    if (on) { stroke(k, on.p, 0, (on.p.length - 1) * on.f, '#fff', 7 * s); stroke(k, on.p, 0, (on.p.length - 1) * on.f, C.go, 4.5 * s); }
    const dot = (x, y, r, fill, line, w) => { k.beginPath(); k.arc(x, y, r, 0, 7); k.fillStyle = fill; k.fill(); k.strokeStyle = line; k.lineWidth = w; k.stroke(); };
    const lit = (t) => t.ok && t.f > 0.985, half = (t) => t.nap && t.w > 0.985;
    for (const t of [...list].sort((a, b) => lit(a) - lit(b) || !!half(a) - !!half(b) || a.fresh - b.fresh || (a === on) - (b === on))) {
      [t.x, t.y] = [X(t.p[t.p.length - 1][0]), Y(t.p[t.p.length - 1][1])];
      if (t === on) dot(t.x, t.y, 11 * s, 'rgba(255,255,255,.25)', '#fff', 2);
      if (t.fresh) dot(t.x, t.y, (lit(t) ? 7.5 : 6) * s, lit(t) ? C.go : half(t) ? '#fff' : C.halo, C.fresh, 2.5 * s);
      else if (lit(t)) dot(t.x, t.y, 6 * s, C.go, '#fff', 2 * s);
      else if (half(t)) dot(t.x, t.y, 4 * s, '#fff', C.halo, 1.5 * s);
      else dot(t.x, t.y, 3 * s, C.halo, C.dot, 1.5);
    }
    const o = last.own ? last.own.at : list[0].p[0], ox = X(o[0]), oy = Y(o[1]);
    dot(ox, oy, 6 * s, '#fff', C.halo, 3);
    // 이름: 고른 곳, 새로 나온 곳, 졸음 없이 가는 곳 가운데 먼 곳부터. 겹치면 적지 않는다
    const used = [], hit = (a, m = 0) => used.some((b) => a[0] - m < b[2] && a[2] + m > b[0] && a[1] - m < b[3] && a[3] + m > b[1]);
    const write = (text, x, y, size, color, force, room = 0) => {
      k.font = `700 ${size}px ${FONT}`;
      const w = k.measureText(text).width, h = size + 2, g = 11 * s;
      const ways = [[x + g, y - h / 2], [x - g - w, y - h / 2], [x - w / 2, y - g - h], [x - w / 2, y + g], [x + g - 2, y - g - h + 4], [x + g - 2, y + g - 4], [x - g - w + 2, y - g - h + 4], [x - g - w + 2, y + g - 4]].map(([a, b]) => [a, b, a + w, b + h]);
      const r = ways.find((q) => q[0] > 4 && q[2] < W - 4 && q[1] > 4 && q[3] < H - 4 && !hit(q, room)) || (force && [Math.max(4, Math.min(W - w - 4, x - w / 2)), y - g - h, 0, 0].map((q, i, a) => (i === 2 ? a[0] + w : i === 3 ? a[1] + h : q)));
      if (!r) return;
      used.push(r);
      k.textBaseline = 'middle'; k.lineJoin = 'round'; k.lineWidth = 4; k.strokeStyle = C.halo; k.strokeText(text, r[0], r[1] + h / 2); k.fillStyle = color; k.fillText(text, r[0], r[1] + h / 2);
    };
    for (const t of list) { const e = lit(t) || t.fresh || t === on ? 6 : 3; used.push([t.x - e, t.y - e, t.x + e, t.y + e]); }
    used.push([ox - 7, oy - 7, ox + 7, oy + 7]);
    const size = W > 560 ? 15 : 13;
    if (on) write(on.short, on.x, on.y, size + 1, C.ink, true);
    write(last.name, ox, oy, size + 2, C.ink, true);
    for (const t of list.filter((q) => q !== on && (q.fresh || lit(q))).sort((a, b) => lit(b) - lit(a) || b.fresh - a.fresh || b.min - a.min)) write(t.short, t.x, t.y, size, lit(t) ? C.ink : '#d5ebe1');
    for (const t of list.filter((q) => q !== on && !q.fresh && half(q)).sort((a, b) => b.ai - a.ai)) write(t.short, t.x, t.y, size - 1, '#d5ebe1', false, W > 560 ? 2 : 7); // 눈 붙이고 가는 곳은 AI가 많이 추천한 곳부터, 자리가 넉넉할 때만
  }
  function run() {
    cancelAnimationFrame(raf);
    if (!near) return;
    if (!list.length) { paint(); return; } // 내 위치에서 가는 길을 기다리는 동안에는 땅과 내 위치만 그린다
    if (list.some((t) => !t.p)) return;
    const ms = still.matches ? 0 : shown ? 700 : 1500, was = list.map((t) => [t.f, t.w]), t0 = performance.now(), far = Math.max(...list.map((t) => t.min));
    shown = true;
    const step = (now) => {
      const u = ms ? Math.min(1, (now - t0) / ms) : 1, e = 1 - (1 - u) ** 3;
      // 처음에는 출발지에서 모든 길이 같은 빠르기로 뻗어 나간다
      list.forEach((t, i) => { const go = (e * far) / t.min; t.f = ms === 1500 ? Math.min(t.to, go) : was[i][0] + (t.to - was[i][0]) * e; t.w = ms === 1500 ? Math.min(t.by, go) : was[i][1] + (t.by - was[i][1]) * e; if (u === 1) { t.f = t.to; t.w = t.by; } });
      paint();
      if (u < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }

  // 쉬지 않고 가장 멀리 갈 수 있는 곳. 걸리는 시간이 같으면 AI가 더 많이 추천한 곳
  const farthest = () => list.filter((q) => q.ok).sort((a, b) => b.min - a.min || said.places[b.id].n - said.places[a.id].n)[0];
  function tell(t) {
    const { n, left } = napOf(t);
    return last.up + t.min >= Engine.TOO_LONG ? '자고 나서 출발하세요' : !left ? `${NUM[n]} 번 눈 붙이면 갈 수 있어요` : `${n ? `${NUM[n]} 번 눈 붙여도 ` : ''}${dur(left)}은 졸릴 수 있어요`;
  }
  function card() {
    const t = list.find((q) => q.id === pick), best = farthest();
    $('reachgo').hidden = !t;
    if (!t) return;
    const put = (id, v) => { $(id).textContent = v; $(id).hidden = !v; };
    put('reachtag', t === best ? '쉬지 않고 가장 멀리 갈 수 있는 곳' : t.fresh ? (news.fresh ? '이번 주에 새로 나온 곳' : '지난주보다 추천이 는 곳') : '');
    put('reachname', t.name);
    put('reachtime', dur(t.min));
    const ai = said.places[t.id];
    const how = last.no ? '자고 나서 출발하세요' : t.ok ? '쉬지 않고 갈 수 있어요' : tell(t);
    put('reachwhen', t === best ? '' : how);
    put('reachai', `${ai.group}, AI 답 ${ai.total}편 중 ${ai.n}편 추천`);
    $('reachsrc').textContent = `GenRank.com ${t.name}`; $('reachsrc').href = `https://www.genrank.com/ko-kr/e/${encodeURIComponent(ai.e)}`;
    const i = list.indexOf(t); $('reachpos').value = i; $('reachpos').setAttribute('aria-valuetext', `${t.name}, ${dur(t.min)}, ${how}`);
  }
  const choose = (id) => { pick = id; mine = true; card(); paint(); };

  // 지도나 길을 받지 못했을 때만 까닭과 단추를 적는다
  function fell(on, why = '지도를 불러오지 못했어요. ', again = shapes) {
    const p = $('reachfail'), b = document.createElement('button');
    b.type = 'button'; b.className = 'again'; b.textContent = '다시 불러오기'; b.onclick = again;
    p.replaceChildren(...(on ? [why, b] : []));
    p.hidden = !on; box.hidden = on && again === shapes;
  }
  async function shapes() {
    const id = ++job, city = from;
    try {
      const [l, r] = await Promise.all([last.own ? null : shape && shape.city === city ? shape : load.lines(city).then((v) => ({ city, v })), land || load.land()]);
      if (id !== job) return;
      if (l) shape = l;
      land = r;
      for (const t of list) t.p ??= points(l ? l.v[t.id][0] : t.r.line);
      if (!last.own || !last.own.bad) fell(false); else box.hidden = false;
      fit();
      try { await document.fonts.load(`700 14px ${FONT}`, list.map((t) => t.short).join('') + last.name); } catch (e) { /* 기본 글꼴로 적는다 */ }
      if (id === job) run();
    } catch (e) { if (id === job) fell(true); }
  }

  // who: { from, name, jeju, road, dep, up, sleep }, no: 잠이 모자라 운전을 말리는 때
  // own: 내 위치에서 떠날 때만 있다. 길을 그때그때 받으므로 wait인 동안 draw를 여러 번 부르고, 그때마다 새로 받은 길을 더한다
  function draw(who) {
    last = who;
    const swap = who.from !== from;
    if (swap) { from = who.from; shown = false; mine = false; list = []; turn++; job++; cancelAnimationFrame(raf); box.toggleAttribute('data-jeju', who.jeju); }
    const add = Object.keys(said.places).filter((id) => who.road(id) && !list.some((t) => t.id === id));
    if (add.length) {
      list = list.concat(add.map((id) => {
        const r = who.road(id), name = data.places[id].name;
        return { id, r, name, short: name.replace(/ 야영장$/, '').replace(/^(부산|인천|태안|거제|여수|단양|강릉|고성|보령|울산) /, ''), min: r.min, fresh: news.ids.includes(id), ai: said.places[id].n, f: 0, w: 0, by: 0, nap: false };
      })).sort((a, b) => a.min - b.min);
      $('reachpos').max = list.length - 1;
    }
    $('reach').toggleAttribute('data-wait', !list.length); $('reachgo').inert = !list.length;
    if (who.own) {
      if (seen && who.own.wait) who.own.ask();
      fell(who.own.bad, `${list.length ? '더 먼 곳까지' : '내 위치에서'} 가는 길을 불러오지 못했어요. `, () => { fell(false); who.own.ask(); });
      if (!list.length) { $('reachsay').textContent = who.own.bad ? '' : '내 위치에서 가는 길을 계산하고 있어요'; if (near) shapes(); return; }
    }
    for (const t of list) {
      const h = Engine.long(Engine.drowsy(t.r, who), Engine.drowsyCut, 5)[0], awake = Engine.TOO_LONG - who.up; // 20시간 넘게 깨어 있게 되는 자리
      t.a = who.no ? 0 : Math.max(0, Math.min(h ? h.a : t.min, awake)); t.ok = !who.no && !h && awake > t.min; t.to = t.ok ? 1 : t.a / t.min;
    }
    $('reachsay').textContent = who.no ? '오늘은 운전하지 마세요. 자고 나서 출발하세요' : who.own && who.own.wait ? `내 위치에서 가는 길 ${list.length}곳, 더 계산하고 있어요`
      : `${who.name}에서 ${who.when}에 떠날 때, AI 추천 여행지 ${list.length}곳`;
    for (const t of list) { t.nap = false; if (t.w > t.to) t.by = t.w; }
    for (const b of $('reachsleep').children) b.setAttribute('aria-pressed', +b.value === who.sleep);
    if (!mine || !list.some((t) => t.id === pick)) pick = (farthest() || list[0]).id;
    if (add.length) {
      const all = list.filter((t) => t.fresh).sort((a, b) => b.ai - a.ai);
      $('reachfresh').hidden = !all.length;
      $('reachnew').replaceChildren(...all.flatMap((t, i) => { const a = document.createElement('a'); a.href = `https://www.genrank.com/ko-kr/e/${encodeURIComponent(said.places[t.id].e)}`; a.textContent = t.name; return i ? [', ', a] : [a]; }));
    }
    card();
    count();
    if (near) { if (swap || list.some((t) => !t.p)) shapes(); else run(); sort(); }
  }

  $('reachlead').textContent = news.fresh ? '이번 주 새로 나온 곳' : '지난주보다 추천이 는 곳';
  cv.onclick = (e) => {
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, far = (t) => Math.hypot(t.x - x, t.y - y);
    const at = list.filter((t) => t.x !== undefined && far(t) < 32).sort((a, b) => far(a) - far(b));
    if (!at.length) return;
    const next = at[0].id === pick && at[1] && far(at[1]) < 18 ? at[1] : at[0]; // 겹친 점은 다시 누르면 옆의 곳으로 넘어간다
    choose(next.id);
  };
  $('reachpos').oninput = () => choose(list[+$('reachpos').value].id);
  $('reachgo').onclick = () => go(pick);
  new IntersectionObserver(([e], me) => { if (e.isIntersecting) { me.disconnect(); load.soon(); } }, { rootMargin: '900px' }).observe($('reach'));
  new IntersectionObserver(([e], me) => { if (e.isIntersecting) { me.disconnect(); near = true; if (last) { shapes(); if (list.length) sort(); } } }, { threshold: 0.25 }).observe($('reachframe'));
  new IntersectionObserver(([e], me) => { if (e.isIntersecting) { me.disconnect(); seen = true; if (last && last.own && last.own.wait) last.own.ask(); } }).observe($('reach')); // 길은 지도가 보일 때 묻는다
  new ResizeObserver(() => { if (land && box.clientWidth && Math.abs(box.clientWidth - W) > 1) { fit(); paint(); } }).observe(box);
  return { draw };
};
