// 화면. 길 자료(data/routes.json)는 tools/build.html 이 만든다.
(() => {
  const $ = (id) => document.getElementById(id);
  const REST = 15; // 한 번 쉬는 시간(분)
  const SLEEP = [1, 1.3, 1.7]; // 잠이 모자랄수록 졸음이 빨리 쌓인다고 본 임시값
  const SWAY_MIN = 7, SWAY_BIG = 10, SWAY_TOP = 26, DROWSY = 0.75;

  let data, said = null, route, seat = 'side', sleep = 0, alt = 0, showAll = false;
  const stops = new Set();

  const dur = (m) => (m < 60 ? `${m}분` : `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}`);
  const depMin = () => { const [h, m] = ($('dep').value || '09:00').split(':').map(Number); return h * 60 + m; };
  // 주행 m분 지점의 시각. 그 전에 쉰 시간을 더한다.
  function clock(m) {
    let t = depMin() + m;
    stops.forEach((s) => { if (s < m) t += REST; });
    t = ((t % 1440) + 1440) % 1440;
    const h = Math.floor(t / 60);
    return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${String(t % 60).padStart(2, '0')}`;
  }
  // 받침에 맞는 조사
  const josa = (w, a, b) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return w + (c >= 0 && c < 11172 && c % 28 ? a : b); };

  // 0~1 높이
  function swayLine(r) {
    return r.sway.map((_, i) => {
      const s = r.sway.slice(Math.max(0, i - 1), i + 2), m = s.reduce((x, y) => x + y, 0) / s.length;
      return m < SWAY_MIN ? 0 : Math.min(1, m / SWAY_TOP);
    });
  }
  // 하루 중 더 졸린 때. 새벽 2시·아침 6시·오후 4시 무렵에 졸음 사고가 몰린다는 연구(Horne & Reyner 1995)를 따랐고,
  // 높이는 임시값이다. 쉬어도 없어지지 않으므로 달린 시간과 따로 더한다.
  const DAY = [[0, 0.24], [2, 0.36], [6, 0.36], [8, 0.06], [9, 0], [13, 0], [15, 0.15], [16, 0.15], [18, 0], [22, 0], [24, 0.24]];
  function dayPart(min) {
    const h = (((min % 1440) + 1440) % 1440) / 60, k = DAY.findIndex((d) => d[0] > h), [a, x] = DAY[k - 1], [b, y] = DAY[k];
    return x + ((y - x) * (h - a)) / (b - a);
  }
  function drowsyLine(r, at = stops) {
    let last = 0, rested = 0;
    const dep = depMin();
    return r.mono.map((_, i) => {
      const near = r.mono.slice(Math.max(0, i - 6), i + 7), m = near.reduce((x, y) => x + y, 0) / near.length;
      const day = dayPart(dep + i + rested);
      if (at.has(i)) { last = i; rested += REST; }
      const since = (i - last) * SLEEP[sleep];
      const dull = ((m / 100) * Math.min(1.25, since / 120)) / 1.25;
      // 굽은 길이라도 쉬지 않고 2시간 반을 넘기면 졸리기 쉬운 것으로 본다
      const tired = Math.min(drowsyCut * 1.2, (since / 150) * drowsyCut);
      return Math.min(1, day + Math.max(dull, tired));
    });
  }
  const drowsyCut = DROWSY / 1.25, bigCut = SWAY_BIG / SWAY_TOP;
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
  const isShelter = (name) => /쉼터$/.test(name);
  const restAt = (m) => route.rests.filter((r) => Math.abs(r[0] - m) <= 1).sort((a, b) => Math.abs(a[0] - m) - Math.abs(b[0] - m))[0];
  const roadAt = (m) => { let n = ''; for (const [t, name] of route.roads) { if (t > m) break; n = name; } return n; };
  const lines = () => ({ side: swayLine(route), drive: drowsyLine(route) });
  const hard = (l) => (seat === 'side' ? spans(l.side, bigCut, 6).filter((s) => s.n >= 3) : spans(l.drive, drowsyCut, 6).filter((s) => s.n >= 5));

  // ---- 그림: 아래는 곧은 도로, 위는 졸음 선과 멀미 선 ----
  // 폭은 화면에 맞춰 잰다. 글자와 점이 휴대폰에서도 같은 크기로 보인다.
  const L = 30, TOP = 30, BASE = 176, ROAD = 226, STOP = 250, H = 290;
  let W = 720, view = null;
  const X = (m) => L + (m / Math.max(1, route.min - 1)) * (W - 2 * L);
  const Y = (v) => BASE - 3 - v * (BASE - TOP - 14);
  // 두 선을 한 그래프에 놓으려고, 조심할 기준이 둘 다 가운데 높이에 오게 맞춘다.
  const level = (v, cut) => (v < cut ? (v / cut) * 0.5 : 0.5 + ((v - cut) / (1 - cut)) * 0.5);
  // 그림에서만 앞뒤 몇 분을 섞어 매끈하게 한다. 구간 계산에는 쓰지 않는다.
  function soft(line, cut) {
    return line.map((_, i) => {
      let sum = 0, all = 0;
      for (let k = Math.max(0, i - 6); k <= Math.min(line.length - 1, i + 6); k++) { const w = Math.exp(-((k - i) ** 2) / 10); sum += level(line[k], cut) * w; all += w; }
      return sum / all;
    });
  }
  const path = (line) => line.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join('');
  function drawScene() {
    W = Math.max(280, $('scene').clientWidth);
    const l = lines(), h = hard(l), other = seat === 'side' ? 'drive' : 'side';
    view = { me: l[seat], drive: soft(l.drive, drowsyCut), side: soft(l.side, bigCut) };
    const peak = h.length ? h.reduce((x, y) => (y.n > x.n ? y : x)) : null;
    const bands = h.map((s) => `<rect x="${X(s.a).toFixed(1)}" y="${TOP}" width="${Math.max(6, X(Math.min(s.b, route.min - 1)) - X(s.a)).toFixed(1)}" height="${BASE - TOP}" rx="6" fill="var(--${seat})" opacity=".13"/>`).join('');
    const label = peak ? `<text x="${X(peak.a) > W - 170 ? W - L : X(peak.a).toFixed(1)}" y="20" text-anchor="${X(peak.a) > W - 170 ? 'end' : 'start'}" class="strong">${clock(peak.a)}부터 조심</text>` : '';
    const line = (k, w) => `<path d="${path(view[k])}" fill="none" stroke="var(--${k})" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
    const spots = route.rests.map(([m, name]) => { const x = X(m).toFixed(1); return stops.has(m)
      ? `<circle cx="${x}" cy="${STOP}" r="10" fill="var(--mark)"/><text x="${x}" y="${STOP + 4.5}" text-anchor="middle" class="p">P</text>`
      : isShelter(name) ? `<circle cx="${x}" cy="${STOP}" r="3.5" fill="var(--bg)" stroke="var(--soft)" stroke-width="1.5"/>` : `<circle cx="${x}" cy="${STOP}" r="4.5" fill="var(--soft)"/>`; });
    // 고른 쉴 곳을 맨 위에 그린다
    const order = route.rests.map((r, i) => [stops.has(r[0]), spots[i]]).sort((x, y) => x[0] - y[0]).map((x) => x[1]).join('');
    $('scene').innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${$('say').textContent}">
      ${bands}${label}
      <line x1="${L}" x2="${W - L}" y1="${BASE}" y2="${BASE}" stroke="var(--line)"/>
      <path d="${path(view[seat])}L${X(route.min - 1).toFixed(1)} ${BASE}L${L} ${BASE}Z" fill="var(--${seat})" opacity=".14"/>
      ${line(other, 2)}${line(seat, 3.5)}
      <rect x="0" y="${ROAD - 9}" width="${W}" height="18" rx="${innerWidth > W + 40 ? 9 : 0}" fill="var(--road)"/>
      <line x1="10" x2="${W - 10}" y1="${ROAD}" y2="${ROAD}" stroke="var(--mark)" stroke-width="2" stroke-dasharray="12 10"/>
      ${order}
      <text x="20" y="${H - 8}">${clock(0)} 출발</text><text x="${W - 20}" y="${H - 8}" text-anchor="end">${clock(route.min)} 도착</text>
      <line id="now" y2="${ROAD - 30}" stroke="var(--ink)" stroke-width="1" opacity=".45"/>
      <circle id="dot-${other}" fill="var(--${other})" stroke="var(--bg)" stroke-width="2"/>
      <circle id="dot-${seat}" r="7" fill="var(--${seat})" stroke="var(--bg)" stroke-width="2"/>
      <g id="car"><circle class="ring" cy="-14" r="30" fill="none" stroke="var(--mark)" stroke-width="3"/><path d="M-14 -15L-9 -25Q-8 -27 -5.5 -27H5Q7.5 -27 9 -25L15 -15Z" fill="var(--glass)" stroke="var(--edge)" stroke-width="2" stroke-linejoin="round"/><path d="M0 -26V-15" stroke="var(--edge)" stroke-width="2"/><rect x="-22" y="-16" width="44" height="13" rx="5.5" fill="var(--car)" stroke="var(--edge)" stroke-width="2"/><g fill="var(--edge)" stroke="var(--glass)" stroke-width="2"><circle cx="-12" cy="-3" r="5"/><circle cx="12" cy="-3" r="5"/></g></g>
    </svg>`;
    moveCar();
  }
  // 지금 보는 위치에 자동차와 두 선의 점을 옮긴다
  function moveCar() {
    const m = Math.min(+$('pos').value, route.min - 1), x = X(m).toFixed(1), other = seat === 'side' ? 'drive' : 'side';
    const y1 = Y(view[seat][m]), y2 = Y(view[other][m]);
    $('car').setAttribute('transform', `translate(${x} ${ROAD})`);
    const now = $('now'); now.setAttribute('x1', x); now.setAttribute('x2', x); now.setAttribute('y1', Math.min(y1, y2).toFixed(1));
    for (const [k, y] of [[seat, y1], [other, y2]]) { $(`dot-${k}`).setAttribute('cx', x); $(`dot-${k}`).setAttribute('cy', y.toFixed(1)); }
    // 두 점이 겹치면 뒤의 점을 키워 둘 다 보이게 한다
    $(`dot-${other}`).setAttribute('r', Math.abs(y1 - y2) < 11 ? 11 : 6);
    $('pos').setAttribute('aria-valuetext', `${clock(m)}, 출발 ${dur(m)} 뒤`);
    const rest = restAt(m), btn = $('herebtn');
    btn.classList.toggle('off', !rest);
    btn.disabled = !rest;
    if (rest) { btn.dataset.at = rest[0]; btn.textContent = stops.has(rest[0]) ? '안 쉬기' : '여기서 쉬기'; }
    const v = view.me[m], where = rest ? rest[1] : roadAt(m), at = `${clock(m)}${where ? `, ${where}` : ''}. `;
    const next = hard(lines()).find((s) => s.a > m);
    let t;
    if (seat === 'side') t = v >= bigCut ? '많이 흔들려요. 휴대폰을 내려놓고 멀리 앞을 보세요.' : v > 0 ? '조금 흔들려요.' : next ? `앞으로 ${dur(next.a - m)}은 편한 길이에요.` : '도착할 때까지 편한 길이에요.';
    else t = v >= drowsyCut ? '졸리기 쉬워요. 옆에서 말을 걸어 주세요.' : next ? `${dur(next.a - m)} 뒤부터 졸리기 쉬워요.` : '남은 길은 졸음이 덜 쌓여요.';
    if (seat === 'drive') {
      let c = depMin() + m;
      stops.forEach((s) => { if (s < m) c += REST; });
      c %= 1440;
      if (dayPart(c) >= 0.1) t += ` ${c >= 1260 || c < 120 ? '밤이라' : c < 360 ? '새벽이라' : c < 600 ? '이른 아침이라' : '오후 이맘때는'} 더 졸린 때예요.`;
    }
    $('here').textContent = at + t + (m ? '' : ' 자동차를 끌면 가는 길을 미리 볼 수 있어요.');
  }
  // ---- 말 ----
  function sentence(h) {
    const some = seat === 'side' ? swayLine(route).filter((v) => v > 0).length : 0;
    if (!h.length) return seat === 'side' ? `크게 흔들리는 곳이 없어요. ${some >= 5 ? `조금 굽은 길만 ${dur(some)} 있어요.` : '끝까지 편한 길이에요.'}` : stops.size ? '이렇게 쉬면 졸리기 쉬운 구간이 거의 없어요.' : '졸음이 많이 쌓이기 전에 도착해요.';
    const n = h.reduce((x, s) => x + s.n, 0), big = h.reduce((x, y) => (y.n > x.n ? y : x));
    if (seat === 'side') return `${dur(route.min)} 중 ${dur(n)}만 조심하면 돼요. ${big.b >= route.min - 8 ? '도착 직전이 고비예요.' : `${clock(big.a)}쯤이 고비예요.`}`;
    return `${clock(h[0].a)}부터 졸리기 쉬워요. 모두 ${dur(n)}이에요.`;
  }
  // 옆자리: 첫 고비 전 마지막 쉴 곳. 운전석: 두 시간을 넘기기 전 마지막 쉴 곳들.
  function suggest(h) {
    const R = route.rests.map((r) => r[0]);
    if (seat === 'side') { const m = h.length ? R.filter((r) => r <= h[0].a).pop() : undefined; return m === undefined ? [] : [m]; }
    // 추천대로 쉬었다고 치고, 다음에 졸리기 시작하는 때를 찾아 그 앞 쉴 곳을 고른다.
    const out = [];
    for (;;) {
      const taken = new Set([...stops, ...out]); // 이미 고른 쉴 곳도 함께 셈한다
      let at;
      for (const next of spans(drowsyLine(route, taken), drowsyCut, 6).filter((s) => s.n >= 5)) {
        const last = Math.max(0, ...[...taken].filter((r) => r <= next.a));
        at = R.filter((r) => r > last + 20 && r <= next.a).pop() ?? R.find((r) => r > Math.max(last + 20, next.a) && r < next.b && !taken.has(r));
        if (at !== undefined) break;
      }
      if (at === undefined) return out;
      out.push(at);
    }
  }
  // 추천한 곳에서 모두 쉬어도 졸리기 쉬운 구간이 남으면 알린다.
  function leftover(good) {
    const n = spans(drowsyLine(route, new Set([...good, ...stops])), drowsyCut, 6).filter((s) => s.n >= 5).reduce((x, s) => x + s.n, 0);
    return n ? ` 다 쉬어도 졸리기 쉬운 구간이 ${dur(n)} 남으니, 출발 시각을 옮겨 보세요.` : '';
  }
  function drawRests(h) {
    const good = suggest(h), box = $('rests');
    const list = route.rests.filter(([m]) => showAll || good.includes(m) || stops.has(m));
    const focus = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.stop : null;
    $('resth').textContent = seat === 'side' ? '흔들리기 전에 쉴 곳' : '졸리기 전에 쉴 곳';
    $('restmsg').textContent = !route.rests.length ? '이 길에서는 휴게소를 찾지 못했어요. 출발 전에 쉬고 가세요.'
      : seat === 'side' ? (good.length ? '고비 전에 마지막으로 쉴 수 있는 곳이에요. 먹는 멀미약은 보통 타기 30분에서 1시간 전에 먹습니다.' : h.length ? '고비 전에는 쉴 곳이 없어요. 출발 전에 준비하세요.' : '꼭 쉬지 않아도 되는 길이에요.')
      : (good.length ? '누르면 그곳에서 15분 쉬는 것으로 계산해 선이 내려가요.' : h.length ? '졸리기 전에 알맞은 쉴 곳이 없어요.' : '꼭 쉬지 않아도 되지만, 졸리면 바로 쉬세요.') + leftover(good);
    box.innerHTML = '';
    for (const [m, name] of list) {
      const li = document.createElement('li'), b = document.createElement('button'), on = stops.has(m);
      b.type = 'button'; b.dataset.stop = m; b.setAttribute('aria-pressed', on);
      b.innerHTML = '<span class="t"></span><span class="n"><b></b><small></small></span><span class="s"></span>';
      b.querySelector('.t').textContent = clock(m);
      b.querySelector('b').textContent = name;
      const gap = seat === 'side' && h.length && good.includes(m) ? `고비 ${dur(Math.max(0, h[0].a - m))} 전` : good.includes(m) ? '여기서 쉬면 좋아요' : `출발 ${dur(m)} 뒤`;
      b.querySelector('small').textContent = gap;
      b.querySelector('.s').textContent = on ? '쉬어 감' : '쉬기';
      b.onclick = () => { on ? stops.delete(m) : stops.add(m); render(); };
      li.append(b); box.append(li);
    }
    if (focus) { const f = box.querySelector(`[data-stop="${focus}"]`); if (f) f.focus({ preventScroll: true }); }
    const more = $('more');
    more.hidden = route.rests.length <= good.length;
    more.textContent = showAll ? '추천한 곳만 보기' : `가는 길 쉴 곳 ${route.rests.length}곳 모두 보기`;
    more.setAttribute('aria-expanded', showAll);
  }
  function drawAlt() {
    const all = current(), box = $('alt');
    const bad = (r) => swayLine(r).filter((v) => v >= bigCut).length;
    box.hidden = true;
    if (seat !== 'side' || all.length < 2) return;
    const o = all[1 - alt], diff = o.min - route.min, a = bad(route), b = bad(o);
    // 앞뒤가 뚜렷이 다를 때만 보여 준다
    if (alt === 0 && !(a - b >= 5 && diff <= 40)) return;
    box.hidden = false;
    const time = diff === 0 ? '걸리는 시간이 같고' : `${dur(Math.abs(diff))} ${diff > 0 ? '더 걸리고' : '덜 걸리고'}`;
    $('altbtn').textContent = alt === 0 ? `${time} 크게 흔들리는 시간이 ${dur(a)}에서 ${b ? `${dur(b)}으로 줄어드는` : '없어지는'} 길 보기` : `빠른 길로 돌아가기 (${time} 크게 흔들리는 시간 ${b ? dur(b) : '없음'})`;
  }
  // 이번 주 AI 답을 센 값(data/genrank.json, tools/genrank.ps1이 만든다)
  function drawAI() {
    const id = $('to').value, s = said && said.places[id];
    $('aisrc').hidden = !s;
    if (!s) { $('aih').textContent = 'AI가 한 답'; $('aimsg').textContent = 'AI 답 자료를 불러오지 못했어요. 길 계산은 그대로 볼 수 있어요.'; return; }
    const name = data.places[id].name, w = said.words, road = w.sick - w.ship;
    const drowsy = w.drowsy ? `졸음을 말한 답은 ${w.drowsy}편` : '졸음을 말한 답은 없고';
    const sick = !w.sick ? '멀미를 말한 답도 없었어요.' : road ? `멀미를 말한 답은 ${w.sick}편이었어요.` : `멀미를 말한 답은 배 이야기 ${w.ship}편뿐이었어요.`;
    $('aih').textContent = w.drowsy || road ? 'AI 답은 뭐라고 할까' : 'AI 답에는 없던 말';
    $('aimsg').textContent = `“${s.title}”에 AI가 한 답 ${s.total}편 중 ${s.n}편이 ${josa(name, '을', '를')} 추천했어요. 그런데 국내 여행지를 묻는 답 ${w.total}편에서 가는 길의 ${drowsy}${w.drowsy ? ', ' : ' '}${sick}`;
    $('ailink').href = `https://www.genrank.com/ko-kr/q/${s.slug}`;
    const [y, m, d] = said.week.split('-').map(Number);
    $('aiweek').textContent = `${y}년 ${m}월 ${d}일 주 측정`;
  }
  const current = () => ($('from').value === 'here' ? here.routes[$('to').value] : data.routes[`${$('from').value}-${$('to').value}`]) || [];

  // ---- 내 위치에서 출발 ----
  let here = null, rests = null, job = 0, lastFrom = 'seoul';
  const NOTE = '내 위치는 약 100m 단위로 뭉뚱그려 길찾기 서버(OSRM)에 보내고, 이 앱에는 저장하지 않아요.';
  function note(text, bad) { const n = $('note'); n.hidden = !text; n.textContent = text || ''; n.classList.toggle('bad', !!bad); }
  function busy(on, text) {
    document.querySelectorAll('.seats, .road, .near, #sleep, #alt').forEach((e) => { e.inert = on; });
    document.documentElement.toggleAttribute('data-busy', on);
    if (on) $('say').textContent = text;
  }
  const fail = (text) => Object.assign(new Error(text), { say: text });
  async function getJson(url, ms, text) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
    try {
      const r = await fetch(url, { signal: c.signal });
      if (!r.ok) throw fail(r.status === 429 ? '길찾기 서버가 붐벼요. 잠시 뒤 다시 해 주세요.' : text);
      return await r.json();
    } catch (e) { throw e.say ? e : fail(c.signal.aborted ? '답이 너무 늦어요. 잠시 뒤 다시 해 주세요.' : text); } finally { clearTimeout(t); }
  }
  const locate = () => new Promise((ok, no) => {
    if (!navigator.geolocation) { no(fail('이 브라우저에서는 위치를 쓸 수 없어요.')); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => ok([+p.coords.longitude.toFixed(3), +p.coords.latitude.toFixed(3)]),
      (e) => no(fail(e.code === 1 ? '위치 사용이 꺼져 있어요. 브라우저에서 허용한 뒤 ‘내 위치’를 다시 골라 주세요.' : '지금 위치를 찾지 못했어요. 창가나 밖에서 다시 해 보거나 도시를 골라 주세요.')),
      { timeout: 15000, maximumAge: 60000 });
  });
  async function routeHere(to) {
    if (here.routes[to]) return;
    const spot = here, j = await getJson(Engine.osrmUrl(spot.at, data.places[to].at), 20000, '길을 계산하지 못했어요. 인터넷을 확인하고 다시 해 주세요.');
    if (!j.routes || !j.routes.length || j.waypoints[0].distance > 3000) throw fail('가까운 도로를 찾지 못했어요. 도시를 골라 주세요.');
    if (!rests) {
      // 쉴 곳 목록이 없어도 길은 보여 준다
      try { rests = (await getJson('data/rests.json', 10000, '')).map(([n, x, y]) => ({ n, p: [x, y] })); } catch (e) { rests = null; }
    }
    spot.routes[to] = j.routes.slice(0, 2).map((r) => { const a = Engine.analyze(r, rests || []); delete a.debug; return a; });
  }
  async function choose(relocate) {
    const id = ++job, from = $('from').value;
    if (from !== 'here') { lastFrom = from; if (relocate) fillTo(); busy(false); note(''); pickRoute(0); return; }
    note(NOTE);
    try {
      if (relocate || !here) {
        here = null;
        busy(true, '지금 있는 곳을 찾고 있어요.');
        const at = await locate();
        if (id !== job) return;
        if (at[0] < 124.5 || at[0] > 131 || at[1] < 33 || at[1] > 38.7) throw fail('한국 안에서만 쓸 수 있어요. 도시를 골라 주세요.');
        here = { at, jeju: at[1] < 33.7 ? 1 : 0, routes: {} };
        fillTo();
      }
      busy(true, '지금 있는 곳에서 가는 길을 계산하고 있어요.');
      await routeHere($('to').value);
      if (id !== job) return;
      busy(false);
      pickRoute(0);
    } catch (e) {
      if (id !== job) return;
      busy(false);
      $('from').value = lastFrom;
      fillTo();
      pickRoute(0);
      note(e.say || '길을 계산하지 못했어요. 도시를 골라 주세요.', true);
    }
  }

  function render() {
    const h = hard(lines());
    document.documentElement.dataset.seat = seat;
    $('seat-drive').setAttribute('aria-pressed', seat === 'drive');
    $('seat-side').setAttribute('aria-pressed', seat === 'side');
    $('sleep').hidden = seat !== 'drive';
    document.querySelectorAll('[data-sleep]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.sleep === sleep));
    $('sleepmsg').textContent = sleep === 2 ? '오늘은 다른 사람이 운전하거나, 자고 나서 출발하세요. 쉬어 가는 것만으로는 부족해요.' : '';
    const s = seat === 'drive' && sleep === 2 ? '오늘은 운전대를 잡지 않는 게 좋아요.' : sentence(h);
    if ($('say').textContent !== s) $('say').textContent = s;
    drawScene(); drawAlt(); drawRests(h); drawAI();
  }
  function pickRoute(i) {
    alt = i; route = current()[i]; stops.clear(); showAll = false;
    $('pos').max = route.min - 1; $('pos').value = 0;
    render();
  }
  function fillTo() {
    const from = $('from').value, keep = $('to').value, ids = Object.keys(data.places).filter((p) => (from === 'here'
      ? data.places[p].jeju === here.jeju && Engine.dist(here.at, data.places[p].at) > 3000
      : data.routes[`${from}-${p}`]));
    // 이번 주 AI가 추천한 곳만, 물어본 질문별로 묶는다. 자료를 못 받았으면 모두 보여 준다.
    const picked = said ? Object.keys(said.places).filter((p) => ids.includes(p)) : ids, groups = new Map();
    for (const p of picked) {
      const g = said ? said.places[p].group : '여행지';
      if (!groups.has(g)) { groups.set(g, document.createElement('optgroup')); groups.get(g).label = g; }
      groups.get(g).append(new Option(data.places[p].name, p));
    }
    $('to').replaceChildren(...groups.values());
    if (picked.includes(keep)) $('to').value = keep;
  }

  async function start() {
    const now = new Date();
    $('dep').value = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    try {
      const r = await fetch('data/routes.json');
      if (!r.ok) throw new Error(r.status);
      data = await r.json();
    } catch (e) {
      $('say').textContent = '길 자료를 불러오지 못했어요. 인터넷을 확인하고 새로고침해 주세요.';
      return;
    }
    try { said = await getJson('data/genrank.json', 8000, ''); } catch (e) { said = null; }
    $('from').replaceChildren(new Option('내 위치', 'here'), ...Object.entries(data.origins).map(([k, v]) => new Option(v, k)));
    $('from').value = lastFrom;
    fillTo();
    if ($('to').querySelector('[value="jirisan"]')) $('to').value = 'jirisan';
    $('from').onchange = () => choose(true);
    $('to').onchange = () => choose(false);
    $('dep').onchange = () => { if (!document.documentElement.hasAttribute('data-busy')) render(); };
    $('seat-drive').onclick = () => { seat = 'drive'; render(); };
    $('seat-side').onclick = () => { seat = 'side'; render(); };
    $('altbtn').onclick = () => pickRoute(1 - alt);
    $('more').onclick = () => { showAll = !showAll; render(); };
    $('pos').oninput = () => moveCar();
    document.querySelectorAll('[data-sleep]').forEach((b) => { b.onclick = () => { sleep = +b.dataset.sleep; render(); }; });
    $('herebtn').onclick = () => { const m = +$('herebtn').dataset.at; stops.has(m) ? stops.delete(m) : stops.add(m); render(); };
    let downX = 0;
    const drag = (e) => {
      const press = e.type === 'pointerdown';
      if (press) { downX = e.clientX; $('scene').setPointerCapture(e.pointerId); }
      else if (!(e.buttons & 1) || Math.abs(e.clientX - downX) < 5) return;
      const box = $('scene').getBoundingClientRect(), x = ((e.clientX - box.left) / box.width) * W;
      let m = Math.round(((x - L) / (W - 2 * L)) * (route.min - 1));
      // 점을 누르면 그 쉴 곳에 딱 맞춘다
      const px = (r) => (Math.abs(X(r[0]) - x) * box.width) / W;
      const hit = press && [...route.rests].sort((a, b) => px(a) - px(b))[0];
      if (hit && px(hit) <= 12) m = hit[0];
      $('pos').value = m;
      moveCar();
    };
    $('scene').addEventListener('pointerdown', drag);
    $('scene').addEventListener('pointermove', drag);
    pickRoute(0);
    new ResizeObserver(() => { if (route && Math.abs($('scene').clientWidth - W) > 1) drawScene(); }).observe($('scene'));
  }
  start();
})();
