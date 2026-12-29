// 화면. 길 자료(data/routes.json)는 tools/build.html 이 만든다.
(() => {
  const ROOT = new URL('.', document.currentScript.src).href; // 질문 페이지(q/)에서도 같은 자료를 읽는다
  const $ = (id) => document.getElementById(id);
  const { debt, REST, sway: swayLine, long, total, drowsyCut, bigCut, CRASH, CRASH_TOP } = Engine;
  const TOO_LITTLE = 5; // 이보다 적게 자면 운전하지 말라고 한다(연구 61편을 모은 Sprajcer 2023이 짚은 경계)
  const { LONG_UP, TOO_LONG } = Engine;
  const NAP = 15; // 멈춘 REST분 가운데 눈 붙이는 시간

  let data, said = null, route, sleep = 7, wake = null, alt = 0, showAll = false;
  const stops = new Set();
  let auto = true; // 눈 붙일 곳을 앱이 골라 담는 중인지. 직접 넣거나 빼면 그 뒤로는 고른 대로 둔다

  const dur = (m) => (m < 60 ? `${m}분` : `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}`);
  const depMin = () => { const [h, m] = ($('dep').value || '09:00').split(':').map(Number); return h * 60 + m; };
  // 일어난 시각. 고르기 전에는 짐작한다: 새벽 3시부터 아침 8시 전 출발이면 한 시간 전, 아니면 오전 7시.
  const wakeMin = () => { const d = depMin(); return wake ?? (d >= 180 && d < 480 ? d - 60 : 420); };
  const upAt = () => (depMin() - wakeMin() + 1440) % 1440; // 출발할 때 깨어 있은 시간(분)
  const upTooLong = () => upAt() + route.min >= TOO_LONG;
  const noGo = () => sleep < TOO_LITTLE || upTooLong(); // 눈을 붙여도 풀 수 없어 운전을 말리는 때
  function hm(t) {
    t = ((t % 1440) + 1440) % 1440;
    const h = Math.floor(t / 60);
    return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${String(t % 60).padStart(2, '0')}`;
  }
  // 주행 m분 지점의 시각. 그 전에 멈춘 시간을 더한다.
  function clock(m, more = 0) {
    let t = depMin() + m + more;
    stops.forEach((s) => { if (s < m) t += REST; });
    return hm(t);
  }
  // 받침에 맞는 조사
  const josa = (w, a, b) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return w + (c >= 0 && c < 11172 && c % 28 ? a : b); };

  const dayPart = Engine.dayPart;
  const drowsyLine = (r, at = stops) => Engine.drowsy(r, { dep: depMin(), up: upAt(), sleep, at });
  const isShelter = (name) => /쉼터$/.test(name);
  const restAt = (m) => route.rests.filter((r) => Math.abs(r[0] - m) <= 1).sort((a, b) => Math.abs(a[0] - m) - Math.abs(b[0] - m))[0];
  const roadAt = (m) => { let n = ''; for (const [t, name] of route.roads) { if (t > m) break; n = name; } return n; };
  const lines = () => ({ side: swayLine(route), drive: drowsyLine(route) });
  const hard = (l) => ({ side: long(l.side, bigCut, 3), drive: long(l.drive, drowsyCut, 5) });

  // ---- 그림: 아래는 곧은 도로, 위는 졸음 선과 멀미 선 ----
  // 폭은 화면에 맞춰 잰다. 글자와 점이 휴대폰에서도 같은 크기로 보인다.
  let cur = 0, stage = null, run = 0, turn = 0, nap = -1; // cur: 지금 보는 위치(분, 소수 가능), nap: 눈 붙이는 중이면 0~1
  let seen = 'ride'; // 지금 보는 장면
  let bays = []; // 달리는 장면에 나오는 눈 붙일 곳. 촘촘하면 서로 겹치므로 솎고, 고른 곳은 늘 남긴다.
  const EXIT = 60; // 옆길로 빠지기 시작하는 거리. 이보다 가까운 곳은 지금 골라도 들어갈 수 없다.
  const ahead = (m) => (m - cur) * pace();
  function pickBays() {
    const end = route.min - 1, out = route.rests.filter((r) => stops.has(r[0]));
    for (const r of route.rests) if (!out.includes(r) && (end - r[0]) * pace() > 70 && out.every((o) => Math.abs(o[0] - r[0]) * pace() > 115)) out.push(r);
    return out.sort((x, y) => x[0] - y[0]);
  }
  const lineFiles = {}, spotFiles = {};
  const L = 30, TOP = 30, BASE = 176, ROAD = 232, STOP = 256, H = 292;
  let touched = false; // 자동차를 한 번이라도 움직였는지. 그 전에는 끌 수 있다고 알려 준다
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
  const path = (line, a = 0, b = line.length) => line.slice(a, b).map((v, i) => `${i ? 'L' : 'M'}${X(a + i).toFixed(1)} ${Y(v).toFixed(1)}`).join('');
  function drawScene(l, h) {
    W = Math.max(280, $('scene').clientWidth);
    bays = pickBays();
    view = { l, h, drive: soft(l.drive, drowsyCut), side: soft(l.side, bigCut) };
    // 눈 붙일 곳을 골랐으면 눈 붙이지 않을 때의 졸음 선을 점선으로 겹쳐, 붙이면 얼마나 내려가는지 보여 준다
    const first = noGo() || !stops.size ? route.min : Math.max(0, Math.min(...stops) - 1), plain = first < route.min - 1 ? `<path d="${path(soft(drowsyLine(route, new Set()), drowsyCut), first)}" stroke="var(--drive)" stroke-width="2" stroke-dasharray="1 6" stroke-linecap="round" fill="none"/>` : '';
    $('keyplain').hidden = !plain;
    // 지나는 시각마다 실제 졸음 사고 비율을 옅은 막대로 깐다. 2시간 단위라 칸이 바뀌는 자리에서 끊는다.
    const bars = [];
    for (let m = 0, a = 0, was = -1; m <= route.min - 1; m++) {
      let t = depMin() + m;
      stops.forEach((s) => { if (s < m) t += REST; });
      const k = Math.floor((((t % 1440) + 1440) % 1440) / 120);
      if (was < 0) was = k;
      if (k !== was || m === route.min - 1) { bars.push([a, m, CRASH[was]]); a = m; was = k; }
    }
    // 졸음 선과 다른 자료이므로 색을 달리하고, 조심 기준선을 넘지 않게 낮게 둔다
    const barY = (v) => BASE - (v / CRASH_TOP) * (BASE - TOP - 14) * 0.45;
    const crash = bars.map(([a, b, v]) => `<rect x="${X(a).toFixed(1)}" y="${barY(v).toFixed(1)}" width="${Math.max(0.5, X(b) - X(a)).toFixed(1)}" height="${(BASE - barY(v)).toFixed(1)}" fill="var(--dot)" opacity=".16"/>`).join('');
    // 온 길은 옅게, 조심할 구간만 진하게 그린다
    const draw = (k) => `<g stroke="var(--${k})" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${path(view[k])}" stroke-width="2.5" opacity=".5"/>${h[k].map((s) => `<path d="${path(view[k], s.a, s.b)}L${X(s.b - 1).toFixed(1)} ${BASE}L${X(s.a).toFixed(1)} ${BASE}Z" fill="var(--${k})" stroke="none" opacity=".12"/><path d="${path(view[k], s.a, s.b)}" stroke-width="4.5"/>`).join('')}</g>`;
    const spot = ([m, name]) => { const x = X(m).toFixed(1); return stops.has(m)
      ? `<circle cx="${x}" cy="${STOP}" r="10" fill="var(--mark)"/><text x="${x}" y="${STOP + 4.5}" text-anchor="middle" class="p">P</text>`
      : isShelter(name) ? `<circle cx="${x}" cy="${STOP}" r="3.5" fill="var(--bg)" stroke="var(--dot)" stroke-width="1.5"/>` : `<circle cx="${x}" cy="${STOP}" r="4.5" fill="var(--dot)"/>`; };
    // 고른 눈 붙일 곳을 맨 위에 그린다
    const order = [...route.rests].sort((x, y) => stops.has(x[0]) - stops.has(y[0])).map(spot).join('');
    const wide = innerWidth > W + 40, cut = Y(0.5).toFixed(1);
    // 정각마다 시각을 적는다. 멈춘 동안 지난 정각은 그 자리에 적는다. 칸이 좁으면 두 시간마다.
    const ticks = [], gap = (60 * (W - 2 * L)) / Math.max(1, route.min) < 42 ? 2 : 1;
    for (let m = 1, was = Math.floor(depMin() / 60); m < route.min; m++) {
      let t = depMin() + m;
      stops.forEach((s) => { if (s < m) t += REST; });
      const now = Math.floor(t / 60);
      if (now !== was && now % gap === 0 && X(m) > L + 16 && X(m) < W - L - 4) ticks.push([X(m).toFixed(1), now % 12 || 12]);
      was = now;
    }
    // 고른 눈 붙일 곳의 이름. 서로 겹치면 뒤의 것은 적지 않는다.
    let edge = 0;
    const named = route.rests.filter((r) => stops.has(r[0])).map(([m, name]) => {
      const half = name.length * 6.5 + 4, x = Math.max(half + 6, Math.min(W - half - 6, X(m)));
      if (x - half < edge) return '';
      edge = x + half + 6;
      return `<text x="${x.toFixed(1)}" y="${STOP + 28}" text-anchor="middle" class="stop">${name}</text>`;
    }).join('');
    $('scene').innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${$('say').textContent}. ${$('answer').textContent}. 졸음 조심 ${$('sumdrive').textContent}. 멀미 조심 ${$('sumside').textContent}">
      <line x1="${L}" x2="${W - L}" y1="${BASE}" y2="${BASE}" stroke="var(--line)"/>
      <line x1="${L}" x2="${W - L}" y1="${cut}" y2="${cut}" stroke="var(--dot)" stroke-dasharray="3 5" opacity=".7"/>
      ${ticks.map(([x, h]) => `<line x1="${x}" x2="${x}" y1="${BASE}" y2="${BASE + 4}" stroke="var(--dot)"/><text x="${x}" y="${BASE + 18}" text-anchor="middle">${h}시</text>`).join('')}
      ${crash}${plain}${draw('drive')}${draw('side')}
      <text x="${L + 10}" y="${(Y(0.5) - 7).toFixed(1)}" class="halo">여기부터 조심</text>
      <rect x="0" y="${ROAD - 9}" width="${W}" height="18" rx="${wide ? 9 : 0}" fill="var(--road)"/>
      <line x1="10" x2="${W - 10}" y1="${ROAD}" y2="${ROAD}" stroke="var(--lane)" stroke-width="2" stroke-dasharray="12 10"/>
      ${order}
      ${named}
      ${touched ? '' : `<text id="hint" x="${L + 30}" y="${ROAD - 14}">자동차를 끌어 보세요</text>`}
      <line id="now" y1="${TOP - 6}" y2="${ROAD - 30}" stroke="var(--ink)" opacity=".3"/>
      <text id="nowt" y="16" text-anchor="middle" class="strong"></text>
      <circle id="dot-side" fill="var(--side)" stroke="var(--bg)" stroke-width="2.5"/>
      <circle id="dot-drive" r="7" fill="var(--drive)" stroke="var(--bg)" stroke-width="2.5"/>
      <g id="car"><circle class="ring" cy="-14" r="30" fill="none" stroke="var(--ink)" stroke-width="2.5"/><path d="M-14 -15L-9 -25Q-8 -27 -5.5 -27H5Q7.5 -27 9 -25L15 -15Z" fill="var(--glass)" stroke="var(--edge)" stroke-width="2" stroke-linejoin="round"/><path d="M0 -26V-15" stroke="var(--edge)" stroke-width="2"/><rect x="-22" y="-16" width="44" height="13" rx="5.5" fill="var(--mark)" stroke="var(--edge)" stroke-width="2"/><g fill="var(--edge)" stroke="var(--glass)" stroke-width="2"><circle cx="-12" cy="-3" r="5"/><circle cx="12" cy="-3" r="5"/></g></g>
    </svg>`;
    moveCar();
  }
  // 지금 보는 위치에 자동차와 두 선의 점을 옮기고, 그곳의 상태를 말한다
  function moveCar() {
    cur = Math.max(0, Math.min(route.min - 1, cur));
    const { l, h } = view, m = Math.round(cur), x = X(cur).toFixed(1);
    if (cur > 0 && !touched) { touched = true; $('hint')?.remove(); }
    const between = (a) => { const i = Math.floor(cur), j = Math.min(a.length - 1, i + 1); return a[i] + (a[j] - a[i]) * (cur - i); };
    const y1 = Y(between(view.drive)), y2 = Y(between(view.side));
    $('pos').value = m;
    $('car').setAttribute('transform', `translate(${x} ${ROAD})`);
    $('now').setAttribute('x1', x); $('now').setAttribute('x2', x);
    $('nowt').setAttribute('x', Math.max(54, Math.min(W - 54, X(cur))).toFixed(1)); $('nowt').textContent = clock(m, nap < 0 ? 0 : Math.floor(REST * nap));
    for (const [k, y] of [['drive', y1], ['side', y2]]) { $(`dot-${k}`).setAttribute('cx', x); $(`dot-${k}`).setAttribute('cy', y.toFixed(1)); }
    // 두 점이 겹치면 뒤의 점을 키워 둘 다 보이게 한다
    $('dot-side').setAttribute('r', Math.abs(y1 - y2) < 12 ? 11.5 : 7);
    const put = (id, s) => { if ($(id).textContent !== s) $(id).textContent = s; };
    const rest = nap >= 0 || !run ? restAt(m) : null, btn = $('herebtn');
    // 단추는 달리는 동안 늘 떠 있고, 차로를 옮길 거리가 남은 다음 눈 붙일 곳을 고른다
    const into = run && nap < 0 && bays.find((b) => stops.has(b[0]) && ahead(b[0]) >= 0 && ahead(b[0]) <= EXIT);
    const goal = nap >= 0 || into ? null : bays.find((b) => ahead(b[0]) > EXIT);
    btn.classList.toggle('off', !goal);
    btn.disabled = !goal;
    if (goal) { const on = stops.has(goal[0]); btn.dataset.at = goal[0]; put('heretop', goal[1].replace(/\s*\(.*\)$/, '')); put('heredo', on ? '빼기' : '담기'); }
    let c = depMin() + cur;
    stops.forEach((s) => { if (s < cur) c += REST; });
    if (seen === 'end') c = depMin() + route.min + stops.size * REST; // 도착지는 도착하는 시각의 하늘로
    c = (c + (nap < 0 ? 0 : REST * nap)) % 1440;
    const nod = l.drive[m] >= drowsyCut, sway = l.side[m] >= bigCut;
    const late = dayPart(c) < 0.1 ? '' : c >= 1260 || c < 120 ? '밤이라 더 졸려요.' : c < 360 ? '새벽이라 더 졸려요.' : c < 600 ? '이른 아침이라 더 졸려요.' : '오후 이맘때는 더 졸려요.';
    const next = [...h.drive, ...h.side].map((s) => s.a).filter((a) => a > m).sort((p, q) => p - q)[0];
    const say = nap >= 0 ? (nap < 0.8 ? `${NAP}분 눈 붙이는 중이에요.` : noGo() ? '아직 졸려요. 더 자야 해요.' : '잠이 좀 깼어요. 다시 출발해요.')
      : into ? `${into[1]}에 들어가고 있어요.`
      : !run && stops.has(m) ? `여기서 ${NAP}분 눈 붙이고 가요.`
      : nod && sway ? '졸리고 많이 흔들려요. 먼 곳을 보세요.'
      : sway ? '많이 흔들려요. 먼 곳을 보세요.'
      : nod && noGo() ? (sleep < TOO_LITTLE ? '잠이 모자라 계속 졸려요.' : '너무 오래 깨어 있어 졸려요.')
      : nod ? `${late || '졸리기 쉬워요.'} 말을 걸어 주세요.`
      : l.side[m] > 0 ? '조금 흔들려요.'
      : noGo() ? '자고 나서 출발하세요.'
      : next === undefined ? '도착할 때까지 편한 길이에요.' : `${dur(next - m)}은 편한 길이에요.`;
    if (seen === 'end') { btn.classList.add('off'); btn.disabled = true; }
    put('where', seen === 'end' ? data.places[$('to').value].name : rest ? rest[1] : roadAt(m) || (m ? '이름 없는 길' : '출발'));
    put('here', seen === 'end' ? `${clock(route.min)}에 도착해요.` : say);
    // 졸린 구간에서는 눈꺼풀이 내려온다. 달리는 동안에는 깜빡인다.
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    $('stage').style.setProperty('--lid', nap >= 0 && !still ? 1.8 * Math.min(1, Math.max(0, Math.min((nap - 0.15) / 0.2, (0.8 - nap) / 0.15))) : !nod ? 0 : run && !still ? 0.45 + 0.55 * Math.max(0, Math.sin(performance.now() / 420)) ** 3 : 0.5);
    if (stage) stage.set(cur, c / 60);
    $('pos').setAttribute('aria-valuetext', `${clock(m)}, 출발 ${dur(m)} 뒤`);
  }

  // ---- 입체 장면 (scene.js) ----
  const points = (d) => { const out = []; let x = 0, y = 0; for (let i = 0; i < d.length; i += 2) { x += d[i]; y += d[i + 1]; out.push([x / 1e4, y / 1e4]); } return out; };
  const seconds = () => Math.max(14, Math.min(32, route.min / 7)); // 주행에 걸리는 시간
  const pace = () => (24 * seconds()) / route.min; // 1분에 해당하는 장면 속 거리
  async function feed() {
    if (!stage) return;
    const id = ++turn, from = $('from').value, to = $('to').value, r = route, v = view;
    $('v-end').disabled = !stage.hasSpot(to);
    let pts = null;
    try {
      if (r.line) pts = points(r.line);
      else pts = points((await (lineFiles[from] ??= getJson(`data/lines-${from}.json`, 15000, '')))[to][alt]);
    } catch (e) { delete lineFiles[from]; }
    if (id !== turn) return;
    const name = data.places[to].name;
    stage.setRoute({
      min: r.min, pts, side: v.side, hard: v.h, spot: to, name,
      fast: Array.from({ length: r.min }, (_, i) => (/고속(도로|국도|화도로)/.test(roadAt(i)) ? 1 : 0)), city: from !== 'here' && from !== 'jeju', pace: pace(),
      signs: [...bays.map(([m, n]) => ({ at: m, name: n, kind: isShelter(n) ? 'nap' : 'rest', stop: stops.has(m) })), { at: r.min - 1, name, kind: 'end' }],
    });
    $('tagfrom').textContent = $('from').selectedOptions[0].text;
    $('tagto').textContent = name;
    $('v-map').disabled = !stage.hasMap();
    if ((seen === 'map' && !stage.hasMap()) || (seen === 'end' && !stage.hasSpot(to))) look('ride');
    moveCar();
    // 도착지의 실제 땅 모양. 못 받으면 그 단추만 쓰지 못한다.
    if (stage.hasSpot(to)) return;
    try {
      const j = await (spotFiles[to] ??= getJson(`data/spot-${to}.json`, 15000, ''));
      if (id === turn || $('to').value === to) await stage.setSpot(to, j);
    } catch (e) { delete spotFiles[to]; }
    $('v-end').disabled = !stage.hasSpot($('to').value);
  }
  function look(mode) {
    const now = seen = stage ? stage.mode(mode) : 'ride';
    $('v-end').setAttribute('aria-pressed', now === 'end');
    $('v-ride').setAttribute('aria-pressed', now === 'ride');
    $('v-map').setAttribute('aria-pressed', now === 'map');
  }
  function halt() { cancelAnimationFrame(run); run = 0; nap = -1; $('play').textContent = cur >= route.min - 1 ? '다시 주행' : '주행 시작'; }
  const back = () => { if (seen === 'end') look('ride'); }; // 자동차를 움직이면 길로 돌아온다
  function play() {
    if (run) { halt(); moveCar(); return; }
    back();
    if (cur >= route.min - 1) cur = 0;
    $('play').textContent = '정지';
    let last = performance.now();
    const step = (t) => {
      const dt = Math.min(0.1, Math.max(0, (t - last) / 1000));
      last = t;
      if (nap >= 0) { // 고른 눈 붙일 곳에서 잠깐 멈춰 쉰다
        nap += dt / 3.4;
        if (nap >= 1) { nap = -1; cur += 0.001; }
        run = requestAnimationFrame(step);
        moveCar();
        return;
      }
      const near = Math.min(...[...stops].map((s) => Math.abs(s - cur) * pace())); // 눈 붙일 곳 앞뒤에서는 천천히
      const goal = Math.min(...[...stops].filter((s) => s >= cur)); // 달리는 중에 고르거나 취소해도 바로 따른다
      cur += (dt * route.min * Math.min(1, 0.28 + near / 75)) / seconds();
      if (cur >= goal) { cur = goal; nap = 0; }
      const end = cur >= route.min - 1;
      if (end) { halt(); if (seen === 'ride' && stage && stage.hasSpot($('to').value)) look('end'); } else run = requestAnimationFrame(step);
      moveCar();
    };
    run = requestAnimationFrame(step);
  }
  async function openStage() {
    try {
      const { createStage } = await import('./scene.js');
      stage = await createStage($('stage'), $('view3d'), ['tagfrom', 'tagto', 'tagp1', 'tagp2'].map($));
      $('stage').classList.remove('wait');
      await feed();
    } catch (e) { stage = null; $('stage').className = 'flat'; } // 입체 장면을 못 쓰는 기기에서는 글만 보여 준다
  }

  // ---- 말 ----
  function drawSummary(l, h) {
    const from = $('from').selectedOptions[0].text, to = data.places[$('to').value].name;
    const s = `${from}에서 ${to}까지 ${dur(route.min)}`;
    if ($('say').textContent !== s) $('say').textContent = s;
    const some = l.side.filter((v) => v > 0).length;
    const put = (id, strong, more) => { const b = document.createElement('b'), e = document.createElement('span'); b.textContent = strong; e.textContent = more; $(id).replaceChildren(b, ' ', e); };
    const plain = stops.size ? strain(route).drive : 0, left = total(h.drive), sway = total(h.side); // 눈 붙이지 않을 때와 붙일 때의 졸음, 멀미
    const names = route.rests.filter((r) => stops.has(r[0])).map((r) => r[1]), n = names.length;
    // 결론 한 문장
    const times = ['', '한 번', '두 번', '세 번', '네 번', '다섯 번'][n] || `${n}번`;
    const answer = sleep < TOO_LITTLE ? '오늘은 운전하지 마세요'
      : upTooLong() ? '자고 나서 출발하세요'
      : left ? `${n ? `${times} 눈 붙여도` : '눈을 붙이지 않으면'} ${dur(left).replace(' ', '\u00a0')}은 졸릴 수 있어요`
      : plain ? (n === 1 ? `${names[0]}에서 ${NAP}분 눈 붙이세요` : `${names[0]}부터 ${times} 눈 붙이세요`)
      : sway ? '졸음보다 멀미를 조심하세요' : '편하게 갈 수 있는 길이에요';
    if ($('answer').textContent !== answer) $('answer').textContent = answer;
    $('answer').classList.toggle('warn', noGo());
    put('sumdrive', left ? dur(left) : '없음', sleep < TOO_LITTLE ? '잠이 모자라요' : upTooLong() ? '너무 오래 깼어요' : plain ? `안 붙이면 ${dur(plain).replace(' ', '\u00a0')}` : left ? `${clock(h.drive[0].a)}부터` : '눈 안 붙여도 돼요');
    put('sumside', sway ? dur(sway) : '없음', sway ? `${clock(h.side[0].a)}부터` : some >= 5 ? '조금 굽은 길' : '흔들림 거의 없음');
    put('sumend', clock(route.min), n ? `멈춤 ${dur(n * REST)} 포함` : '멈춤 없음');
  }
  // 멀미: 첫 고비 전 마지막 눈 붙일 곳
  function beforeSway(h) { return h.side.length ? route.rests.map((r) => r[0]).filter((r) => r <= h.side[0].a).pop() : undefined; }
  // 졸음: 수면 시간과 출발 시각에 맞춰 졸리기 전에 눈 붙일 곳을 고른다. 눈을 붙여도 풀 수 없을 때는 고르지 않는다.
  const planned = (picked = []) => (noGo() ? [] : Engine.plan(route, { dep: depMin(), up: upAt(), sleep }, picked));
  // 추천한 곳에 모두 들러도 졸리기 쉬운 구간이 남으면 알린다.
  function leftover(good) {
    const n = total(long(drowsyLine(route, new Set([...good, ...stops])), drowsyCut, 5));
    return n ? ` ${debt(sleep) || upAt() + route.min > LONG_UP ? '더 자고 출발하거나 ' : ''}출발 시각을 옮기면 더 줄어요.` : '';
  }
  // 눈 붙일 곳은 있는데 어디서 눈을 붙여도 졸음이 줄지 않는 때(잠이 모자라거나 한밤중)
  const noWay = () => route.rests.some(([m]) => m >= 20);
  function drawRests(h) {
    const best = planned(), nap = auto ? best : planned([...stops]), sway = beforeSway(h), good = new Set([...nap, ...(sway === undefined ? [] : [sway])]), box = $('rests');
    const list = route.rests.filter(([m]) => showAll || good.has(m) || stops.has(m));
    const focus = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.stop : null;
    const any = h.drive.length || h.side.length;
    $('resth').textContent = auto && stops.size ? `눈 붙일 곳 ${stops.size}곳을 담았어요` : '눈 붙이기 좋은 곳';
    $('restmsg').textContent = auto && stops.size ? `수면 ${sleep}시간에 맞춰, 한 곳에서 ${REST}분씩 멈추는 것으로 골랐어요.${leftover(nap)}`
      : !route.rests.length ? '이 길에서는 휴게소를 찾지 못했어요. 떠나기 전에 눈 붙이고 가세요.'
      : sleep < TOO_LITTLE ? '잠이 모자라면 눈을 붙여도 풀리지 않아요.'
      : upTooLong() ? '너무 오래 깨어 있으면 눈을 붙여도 풀리지 않아요.'
      : nap.length || stops.size ? `고르면 한 곳에서 ${REST}분 멈추는 것으로 쳐서 졸음 선이 내려가요.${leftover(nap)}`
      : !h.drive.length ? '꼭 멈추지 않아도 되지만, 졸리면 바로 멈추세요.'
      : noWay() ? `어디서 눈을 붙여도 졸음이 가시지 않아요. ${debt(sleep) ? '더 자고 출발하거나 ' : ''}출발 시각을 옮겨 보세요.`
      : `조심할 구간 앞에 눈 붙일 곳이 없어요. 떠나기 전에 눈 붙이고 가세요.${leftover(nap)}`;
    $('pill').hidden = !h.side.length;
    box.innerHTML = '';
    for (const [m, name] of list) {
      const li = document.createElement('li'), b = document.createElement('button'), on = stops.has(m);
      b.type = 'button'; b.dataset.stop = m; b.setAttribute('aria-pressed', on);
      b.innerHTML = '<span class="t"></span><span class="n"><b></b><small></small></span><span class="s"></span>';
      b.querySelector('.t').textContent = clock(m);
      b.querySelector('b').textContent = name;
      const why = [];
      if (nap.includes(m)) why.push(view.l.drive[Math.max(0, m - 1)] < drowsyCut ? '졸리기 전에 눈 붙이기 좋아요' : '졸릴 때라 눈 붙이고 가야 해요');
      if (m === sway) why.push(`멀미 고비 ${dur(Math.max(0, h.side[0].a - m))} 전`);
      b.querySelector('small').textContent = why.join(', ') || `출발 ${dur(m)} 뒤`;
      b.querySelector('.s').textContent = on ? '빼기' : '담기';
      b.onclick = () => {
        // 달리는 중이고 아직 멀었으면 그대로 달려서 들른다. 아니면 그곳을 바로 보여 준다.
        const go = run && ahead(m) > EXIT;
        if (!go) { halt(); back(); }
        auto = false;
        if (on) stops.delete(m); else { stops.add(m); if (!go) cur = m; }
        render();
      };
      li.append(b); box.append(li);
    }
    if (focus) { const f = box.querySelector(`[data-stop="${focus}"]`); if (f) f.focus({ preventScroll: true }); }
    const more = $('more');
    more.hidden = !showAll && route.rests.length <= list.length;
    more.textContent = showAll ? '추천한 곳만 보기' : `눈 붙일 곳 ${route.rests.length}곳 모두 보기`;
    more.setAttribute('aria-expanded', showAll);
    $('auto').hidden = !best.length || (!auto && best.length === stops.size && best.every((m) => stops.has(m)));
    $('auto').textContent = auto ? '모두 빼기' : '추천대로 다시 담기';
    drawGo();
  }
  // 고른 눈 붙일 곳을 경유지로 담아 카카오맵 길찾기를 연다. 키는 필요 없고, 앱이 없으면 웹으로 열린다. 경유지는 5곳까지 받는다.
  const VIA = Engine.VIA;
  function drawGo() {
    const from = $('from').value, to = data.places[$('to').value], at = from === 'here' ? here && here.at : (data.starts || {})[from];
    $('go').hidden = !at;
    $('go').classList.toggle('quiet', noGo()); // 운전을 말리는 때는 단추를 앞세우지 않는다
    if (!at) return;
    const picked = route.rests.filter((r) => stops.has(r[0]) && r.length > 3), via = picked.slice(0, VIA);
    const spot = (name, [x, y]) => `${encodeURIComponent(name.replace(/[,/]/g, ' '))},${y},${x}`;
    $('golink').href = `https://map.kakao.com/link/by/car/${[spot(from === 'here' ? '출발' : data.origins[from], at), ...via.map((r) => spot(r[1], [r[2], r[3]])), spot(to.name, to.at)].join('/')}`;
    $('golink').textContent = via.length ? `${via.length}곳 들러 카카오맵에서 열기` : '카카오맵에서 열기';
    const names = via.length > 2 ? `${via[0][1]} 등 ${via.length}곳` : via.map((r) => r[1]).join(', ');
    $('gomsg').textContent = `${noGo() ? '자고 나서 출발할 때 여세요. ' : ''}${via.length ? `${names}에 들러 ${to.name}까지 가는 길을 엽니다.` : `눈 붙일 곳을 고르면 들르는 길로 엽니다.`}${picked.length > VIA ? ` 앞의 ${VIA}곳까지만 담겨요.` : ''} 카카오맵이 그때 교통 상황으로 길을 다시 잡아요.${from === 'here' ? ' 누르면 100m 단위로 줄인 내 위치도 카카오맵에 전해져요.' : ''}`;
  }
  function drawAlt() {
    const all = current(), box = $('alt');
    const bad = (r) => swayLine(r).filter((v) => v >= bigCut).length;
    box.hidden = true;
    if (all.length < 2) return;
    const o = all[1 - alt], diff = o.min - route.min, a = bad(route), b = bad(o);
    // 앞뒤가 뚜렷이 다를 때만 보여 준다
    if (alt === 0 && !(a - b >= 5 && diff <= 40)) return;
    box.hidden = false;
    const time = diff === 0 ? '걸리는 시간은 같아요' : `${dur(Math.abs(diff))} ${diff > 0 ? '더 걸려요' : '덜 걸려요'}`;
    $('alth').textContent = alt === 0 ? '덜 흔들리는 길이 있어요' : '덜 흔들리는 길을 보고 있어요';
    $('altmsg').textContent = alt === 0 ? `크게 흔들리는 시간이 ${dur(a)}에서 ${b ? `${dur(b)}으로 줄고` : '없어지고'}, ${time}.` : `빠른 길은 ${time}. 크게 흔들리는 시간은 ${b ? dur(b) : '없음'}.`;
    $('altbtn').textContent = alt === 0 ? '이 길로 보기' : '빠른 길로 돌아가기';
  }
  // ---- 함께 추천된 곳 중 길이 더 편한 한 곳 ----
  // 고르는 방법은 engine.js 의 easier. 질문별 페이지와 첫 화면의 비교도 같은 것을 쓴다.
  const strain = (r) => Engine.strain(r, { dep: depMin(), up: upAt(), sleep });
  const askOf = (id) => said && said.places[id] && said.places[id].slug;
  const mates = (id) => Engine.mates(said, id, askOf(id));
  const easier = (id) => (noGo() ? null : Engine.easier(said, id, askOf(id), (p) => (p === id ? route : (routesOf(p) || [])[0]), { dep: depMin(), up: upAt(), sleep }));
  let cameFrom = null; // 권한 곳으로 옮겨 왔을 때 원래 보던 곳
  function drawMate() {
    const id = $('to').value, box = $('mate'), name = (p) => data.places[p].name;
    const old = cameFrom && (routesOf(cameFrom) || [])[0], m = old ? mates(cameFrom).find((x) => x.id === id) : easier(id);
    box.hidden = !m;
    if (!m) return;
    const ra = old || route, rb = old ? route : m.r, a = strain(ra), b = strain(rb), first = old ? cameFrom : id, other = old ? id : m.id, d = rb.min - ra.min;
    const far = !d ? '가는 시간은 같아요.' : Math.abs(d) <= 20 ? `가는 시간은 ${dur(Math.abs(d))} 차이예요.` : `가는 시간은 ${dur(Math.abs(d))} ${d < 0 ? '짧아요' : '길어요'}.`;
    $('mateh').textContent = old ? `${name(first)}${!noGo() && b.drive + b.side < a.drive + a.side ? '보다 편한 길이에요' : '에서 옮겨 왔어요'}` : `${name(first)} 대신 ${josa(name(other), '은', '는')} 어때요?`;
    $('matesub').textContent = `${far}${stops.size && !noGo() ? ' 눈 붙이지 않고 갈 때로 견줬어요.' : ''}`;
    // 조심할 시간을 막대로 견준다. 파랑은 졸음, 빨강은 멀미
    const max = Math.max(a.drive + a.side, b.drive + b.side, 1), el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
    $('matemsg').hidden = noGo();
    $('matemsg').replaceChildren(...[[first, a], [other, b]].flatMap(([p, s]) => {
      const bar = el('span', 'bar'), em = el('em');
      for (const k of ['drive', 'side']) if (s[k]) { const i = el('i', k); i.style.width = `${(100 * s[k]) / max}%`; bar.append(i); }
      em.append(...(s.drive || s.side ? [s.drive && `졸음 ${dur(s.drive)}`, s.side && `멀미 ${dur(s.side)}`].filter(Boolean).flatMap((x, i) => (i ? [el('br'), x] : [x])) : ['편한 길']));
      return [el('b', '', name(p)), bar, em];
    }));
    $('matewhy').textContent = `AI 답 ${m.q.total}편 중 ${m.n}편이 두 곳을 함께 추천했어요. `;
    $('matelink').textContent = `GenRank.com, ${+said.week.slice(5, 7)}월 ${+said.week.slice(8)}일 주`;
    $('matelink').href = `https://www.genrank.com/ko-kr/q/${m.slug}`;
    $('matebtn').textContent = old ? '돌아가기' : '길 보기';
    $('matebtn').onclick = () => { cameFrom = old ? null : id; $('to').value = old ? first : other; choose(false); goTop('trip'); };
  }
  // 내 위치에서 출발하면 미리 계산한 길이 없다. 함께 나온 곳 중 거리가 비슷한 한 곳과 가장 가까운 두 곳만 천천히 물어본다.
  async function askMates(id) {
    const to = $('to').value, far = Engine.dist(here.at, data.places[to].at);
    if (cameFrom || noGo() || Object.values(strain(route)).reduce((x, y) => x + y) < 15) return;
    const all = mates(to).map((m) => ({ ...m, x: Engine.dist(here.at, data.places[m.id].at) })).filter((m) => data.places[m.id].jeju === here.jeju && m.x > 3000 && m.x < far * 1.1);
    const own = all.some((m) => m.own) ? all.filter((m) => m.own) : all, like = [...own].sort((p, q) => Math.abs(p.x - far) - Math.abs(q.x - far))[0];
    const list = like ? [like, ...own.filter((m) => m !== like).sort((p, q) => p.x - q.x).slice(0, 2)] : [];
    for (const m of list) {
      if (here.routes[m.id]) continue;
      await new Promise((ok) => setTimeout(ok, 1200));
      if (id !== job) return;
      try { await routeHere(m.id); } catch (e) { break; }
      if (id !== job) return;
    }
    drawMate();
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
  const routesOf = (p) => ($('from').value === 'here' ? here && here.routes[p] : data.routes[`${$('from').value}-${p}`]);
  const current = () => routesOf($('to').value) || [];

  // ---- 내 위치에서 출발 ----
  let here = null, rests = null, job = 0, lastFrom = 'seoul';
  const NOTE = '내 위치는 약 100m 단위로 뭉뚱그려 길찾기 서버(OSRM)에 보내고, 이 앱에는 저장하지 않아요.';
  function note(text, bad) { const n = $('note'); n.hidden = !text; n.textContent = text || ''; n.classList.toggle('bad', !!bad); }
  function busy(on, text) {
    document.querySelectorAll('.road, .show, .near, #go, #mate, #alt').forEach((e) => { e.inert = on; });
    document.documentElement.toggleAttribute('data-busy', on);
    if (on) $('say').textContent = text;
  }
  const fail = (text) => Object.assign(new Error(text), { say: text });
  async function getJson(url, ms, text) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
    try {
      const r = await fetch(new URL(url, ROOT), { signal: c.signal });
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
      // 눈 붙일 곳 목록이 없어도 길은 보여 준다
      try { rests = (await getJson('data/rests.json', 10000, '')).map(([n, x, y, on, hw]) => ({ n, p: [x, y], on, hw })); } catch (e) { rests = null; }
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
      askMates(id);
    } catch (e) {
      if (id !== job) return;
      busy(false);
      $('from').value = lastFrom;
      cameFrom = null;
      fillTo();
      pickRoute(0);
      note(e.say || '길을 계산하지 못했어요. 도시를 골라 주세요.', true);
    }
  }

  function render() {
    if (auto) { stops.clear(); planned().forEach((m) => stops.add(m)); }
    const l = lines(), h = hard(l);
    const early = Math.round(debt(sleep) / 5) * 5;
    $('sleepmsg').hidden = sleep >= 7 && sleep <= 9;
    $('sleepmsg').classList.toggle('warn', sleep <= TOO_LITTLE); // 5시간도 4시간과 크게 다르지 않아(Stutts 2003) 빨갛게 알린다
    $('sleepmsg').textContent = sleep < TOO_LITTLE ? `${sleep ? `${sleep}시간만` : '못'} 잤다면 다른 사람이 운전하거나, 자고 나서 출발하세요.`
      : sleep === TOO_LITTLE ? `되도록 더 자고 출발하세요. ${sleep}시간 잤다면 ${dur(early)}쯤 달린 것처럼 졸리고, 졸음도 더 빨리 쌓여요.`
      : sleep < 7 ? `${sleep}시간 잤다면 ${dur(early)}쯤 달린 것처럼 졸린 채로 출발하고, 졸음도 더 빨리 쌓여요.`
      : '10시간 넘게 자도 7~9시간과 같게 계산해요.';
    if (auto && stops.size && sleep < 7) $('sleepmsg').textContent += ` ${sleep === TOO_LITTLE ? '그래도 가야 한다면 눈 붙일' : '그래서 눈 붙일'} ${stops.size}곳을 담아 두었어요.`;
    // 짐작한 시각일 수 있으므로 몇 시에 일어났다고 본 것인지 늘 말한다
    if (wake === null) $('wake').value = `${String(Math.floor(wakeMin() / 60)).padStart(2, '0')}:${String(wakeMin() % 60).padStart(2, '0')}`;
    const up = upAt(), woke = `${hm(wakeMin())}에 일어났다면`;
    $('wakemsg').hidden = sleep < TOO_LITTLE || up + route.min <= LONG_UP;
    $('wakemsg').classList.toggle('warn', upTooLong() || up >= LONG_UP);
    $('wakemsg').textContent = up >= TOO_LONG ? `${woke} 벌써 ${Math.floor(up / 60)}시간째 깨어 있어요. 자고 나서 출발하세요.`
      : upTooLong() ? `${woke} 가는 길에 20시간 넘게 깨어 있게 돼요. 자고 나서 출발하세요.`
      : up >= LONG_UP ? `되도록 자고 출발하세요. ${woke} 벌써 ${Math.floor(up / 60)}시간째 깨어 있어 졸리고, 눈을 붙여도 이만큼은 남아요.`
      : `${woke} ${hm(wakeMin() + LONG_UP)}부터 깨어 있은 지 16시간이 넘어 더 졸려요.`;
    $('tobtn').textContent = $('to').selectedOptions[0].text;
    $('tobtn').classList.toggle('long', $('tobtn').textContent.length > 7);
    drawSummary(l, h); drawMate(); drawScene(l, h); drawAlt(); drawRests(h); drawAI(); feed();
  }
  function pickRoute(i) {
    alt = i; route = current()[i]; stops.clear(); auto = true; showAll = false;
    $('pos').max = route.min - 1; cur = 0; halt();
    render();
  }
  // 질문 페이지에 적힌 곳이나 주소에 붙은 곳(?to=)을 연다. 못 찾으면 그대로 둔다.
  function open(to, from) {
    const start = [from, $('from').value, ...Object.keys(data.origins)].find((f) => f && data.routes[`${f}-${to}`]);
    if (!start || (said && !said.places[to])) return false;
    $('from').value = lastFrom = start;
    fillTo();
    $('to').value = to;
    return true;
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

  // 바뀐 결과가 화면 밖에 있으면 그쪽으로 옮긴다
  function goTop(id) {
    const y = $(id).getBoundingClientRect().top;
    if (y < 0 || y > innerHeight * 0.6) $(id).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  // ---- 여행지 고르기 창: AI에게 물은 질문별로 묶고, 지금 고른 시각과 수면 시간으로 계산해 편한 길부터 ----
  function pickList(g) {
    const now = $('to').value;
    const rows = [...g.children].map((o) => {
      const r = (routesOf(o.value) || [])[0], s = r && sleep >= TOO_LITTLE ? strain(r) : null;
      return { id: o.value, name: o.text, r, s, all: s ? s.drive + s.side : 0, ai: said && said.places[o.value] };
    });
    const known = rows.every((x) => x.s), max = Math.max(1, ...rows.map((x) => x.all)), ai = rows[0].ai;
    // 내 위치에서 출발하면 아직 계산하지 않은 길이 있어, 가까운 곳부터 직선거리로 보여 준다
    const near = !known && $('from').value === 'here' && here;
    if (near) for (const x of rows) x.km = Math.round(Engine.dist(here.at, data.places[x.id].at) / 1000);
    rows.sort((a, b) => (known ? a.all - b.all || a.r.min - b.r.min : near ? a.km - b.km : 0));
    $('pickai').hidden = !ai;
    if (ai) { $('pickai').href = `https://www.genrank.com/ko-kr/q/${ai.slug}`; $('pickai').textContent = `GenRank.com “${ai.title}”`; }
    $('pickhow').textContent = known ? `${ai ? '에서 추천한 곳. ' : ''}눈 붙이지 않고 갈 때 조심할 시간이 짧은 길부터예요.` : `${ai ? '에서 추천한 곳. ' : ''}${near ? '가까운 곳부터예요.' : ''}`;
    $('picklist').replaceChildren(...rows.map((x) => {
      const li = document.createElement('li'), b = document.createElement('button');
      const put = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; e.textContent = text; b.append(e); return e; };
      b.type = 'button';
      if (x.id === now) b.setAttribute('aria-current', 'true');
      put('b', '', x.name);
      if (x.s) {
        put('span', 'care', [x.s.drive && `졸음 ${dur(x.s.drive)}`, x.s.side && `멀미 ${dur(x.s.side)}`].filter(Boolean).join(', ') || '편한 길');
        const bar = known && put('span', 'bar', '');
        if (bar) for (const k of ['drive', 'side']) if (x.s[k]) { const i = document.createElement('i'); i.className = k; i.style.width = `${(100 * x.s[k]) / max}%`; bar.append(i); }
      }
      put('small', '', [near ? `직선거리 ${x.km}km` : x.r && dur(x.r.min), x.ai && `AI 답 ${x.ai.total}편 중 ${x.ai.n}편 추천`].filter(Boolean).join(', '));
      b.onclick = () => { $('pick').close(); if (x.id !== now) { cameFrom = null; $('to').value = x.id; choose(false); } };
      li.append(b);
      return li;
    }));
    $('picklist').scrollTop = 0;
  }
  function openPick() {
    const groups = [...$('to').querySelectorAll('optgroup')], now = $('to').value;
    if (!groups.length) return;
    const show = (g) => { [...$('picktabs').children].forEach((b, i) => b.setAttribute('aria-pressed', groups[i] === g)); pickList(g); };
    $('picktabs').replaceChildren(...groups.map((g) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = g.label; b.onclick = () => show(g); return b; }));
    $('picktabs').hidden = groups.length < 2;
    show(groups.find((g) => [...g.children].some((o) => o.value === now)) || groups[0]);
    $('pick').showModal();
    const on = $('picklist').querySelector('[aria-current]');
    if (on) { on.focus({ preventScroll: true }); on.scrollIntoView({ block: 'nearest' }); }
  }

  async function start() {
    const now = new Date();
    $('dep').value = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    try {
      const r = await fetch(ROOT + 'data/routes.json');
      if (!r.ok) throw new Error(r.status);
      data = await r.json();
    } catch (e) {
      $('answer').textContent = '길 자료를 불러오지 못했어요';
      $('say').textContent = '인터넷을 확인하고 새로고침해 주세요.';
      $('trip').inert = true;
      document.documentElement.toggleAttribute('data-fail', true); // 빈 칸들은 숨긴다
      return;
    }
    try { said = await getJson('data/genrank.json', 8000, ''); } catch (e) { said = null; }
    $('sleep').replaceChildren(...Array.from({ length: 13 }, (_, h) => new Option(`${h}시간`, h, h === sleep, h === sleep)));
    $('from').replaceChildren(new Option('내 위치', 'here'), ...Object.entries(data.origins).map(([k, v]) => new Option(v, k)));
    $('from').value = lastFrom;
    fillTo();
    const ask = new URLSearchParams(location.search);
    open(ask.get('to'), ask.get('from')) || open(document.documentElement.dataset.to) || open('jirisan');
    document.querySelectorAll('#fact a[data-to], #picks a[data-to]').forEach((a) => {
      a.onclick = (e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey) return;
        e.preventDefault();
        cameFrom = null;
        if (!open(a.dataset.to, a.dataset.from)) return;
        if (!ownTime) $('dep').value = '10:00'; // 목록은 오전 10시 출발로 계산한 값이다. 시각을 고르지 않았으면 같은 조건으로 보여 준다
        choose(false);
        goTop('trip');
        $('tobtn').focus({ preventScroll: true });
      };
    });
    $('from').onchange = () => { cameFrom = null; choose(true); };
    $('to').onchange = () => { cameFrom = null; choose(false); };
    let ownTime = false;
    for (const id of ['dep', 'wake', 'sleep']) $(id).addEventListener('change', () => { ownTime = true; });
    $('dep').onchange = () => { if (!document.documentElement.hasAttribute('data-busy')) render(); };
    $('wake').onchange = () => {
      const [h, m] = $('wake').value.split(':').map(Number);
      wake = $('wake').value ? h * 60 + m : null; // 지우면 다시 짐작한다
      if (!document.documentElement.hasAttribute('data-busy')) render();
    };
    $('altbtn').onclick = () => { pickRoute(1 - alt); goTop('answer'); };
    $('tobtn').onclick = openPick;
    $('pickx').onclick = () => $('pick').close();
    $('pick').onclick = (e) => { if (e.target === $('pick')) $('pick').close(); }; // 창 바깥을 누르면 닫는다
    $('more').onclick = () => { showAll = !showAll; render(); };
    $('auto').onclick = () => { halt(); auto = !auto; stops.clear(); render(); };
    $('pos').oninput = () => { halt(); back(); cur = +$('pos').value; moveCar(); };
    $('play').onclick = play;
    for (const k of ['ride', 'map', 'end']) $(`v-${k}`).onclick = () => { if (k === 'end' && run) halt(); look(k); moveCar(); };
    $('sleep').onchange = () => { sleep = +$('sleep').value; if (!document.documentElement.hasAttribute('data-busy')) render(); };
    $('herebtn').onclick = () => { const m = +$('herebtn').dataset.at; auto = false; stops.has(m) ? stops.delete(m) : stops.add(m); render(); };
    let downX = 0;
    const drag = (e) => {
      const press = e.type === 'pointerdown';
      if (press) { downX = e.clientX; $('scene').setPointerCapture(e.pointerId); }
      else if (!(e.buttons & 1) || Math.abs(e.clientX - downX) < 5) return;
      const box = $('scene').getBoundingClientRect(), x = ((e.clientX - box.left) / box.width) * W;
      let m = Math.round(((x - L) / (W - 2 * L)) * (route.min - 1));
      // 점을 누르면 그 눈 붙일 곳에 딱 맞춘다
      const px = (r) => (Math.abs(X(r[0]) - x) * box.width) / W;
      const hit = press && [...route.rests].sort((a, b) => px(a) - px(b))[0];
      if (hit && px(hit) <= 12) m = hit[0];
      halt(); back(); cur = m;
      moveCar();
    };
    $('scene').addEventListener('pointerdown', drag);
    $('scene').addEventListener('pointermove', drag);
    pickRoute(0);
    openStage();
    new ResizeObserver(() => { if (route && Math.abs($('scene').clientWidth - W) > 1) drawScene(view.l, view.h); }).observe($('scene'));
  }
  start();
})();
