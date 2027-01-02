// 화면. 두 자료를 읽어 그린다.
//   data/genrank.json  이번 주 AI 답. api/genrank.js 가 GenRank.com API 응답으로 매주 만든다
//   data/routes.json   길. tools/build.html 이 만든다. 돌아오는 길은 data/back-*.json
(() => {
  const ROOT = new URL('.', document.currentScript.src).href; // 질문 페이지(q/)에서도 같은 자료를 읽는다
  const $ = (id) => document.getElementById(id);

  // ---- 자료 받기: 늦거나, 받지 못하거나, 비어 있으면 화면에 이 말이 뜬다 ----
  const SAY = {
    slow: '연결이 느려요. 길 자료를 계속 받고 있어요.', // 4초가 넘으면
    routes: '길 자료를 불러오지 못했어요', // 아래에 '다시 불러오기' 단추가 함께 뜬다
    retry: '인터넷을 확인하고 다시 불러와 주세요.',
    late: '응답이 늦어지고 있어요. 잠시 뒤 다시 해 주세요.',
    crowded: '길찾기 서버가 붐벼요. 잠시 뒤 다시 해 주세요.',
    ai: 'AI 답 자료를 불러오지 못했어요. 길 계산은 그대로 볼 수 있어요.', // 아래에 '다시 불러오기' 단추가 함께 뜬다
    aiAgain: 'AI 답 자료를 다시 받고 있어요.',
    back: '돌아오는 길을 불러오지 못했어요', // 누르면 다시 받는다
    cal: '파일을 열어 저장하면 끝나요', // 캘린더에 담기를 누른 뒤
    noRestsOk: '이 길에서는 휴게소를 찾지 못했어요. 졸리면 안전한 곳에 세우고 쉬세요.', // 졸리기 쉬운 구간이 없는 길
    noRests: '이 길에서는 휴게소를 찾지 못했어요. 떠나기 전에 눈 붙이고 가세요.',
    noRoad: '가까운 도로를 찾지 못했어요. 도시를 골라 주세요.',
    noRoute: '길을 계산하지 못했어요. 인터넷을 확인하고 다시 해 주세요.',
    noPlace: '지금 위치를 찾지 못했어요. 창가나 밖에서 다시 해 보거나 도시를 골라 주세요.',
    denied: '위치 사용이 꺼져 있어요. 브라우저에서 허용한 뒤 ‘내 위치’를 다시 골라 주세요.',
  };
  const fail = (text) => Object.assign(new Error(text), { say: text });
  // ms 안에 받지 못하면 그만두고, 화면에 띄울 말을 담아 던진다
  async function getJson(url, ms, text) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
    try {
      const r = await fetch(new URL(url, ROOT), { signal: c.signal });
      if (!r.ok) throw fail(r.status === 429 ? SAY.crowded : text);
      return await r.json();
    } catch (e) { throw e.say ? e : fail(c.signal.aborted ? SAY.late : text); } finally { clearTimeout(t); }
  }

  const { debt, REST, long, total, drowsyCut } = Engine;
  const TOO_LITTLE = 5; // 이보다 적게 자면 운전하지 말라고 한다(연구 61편을 모은 Sprajcer 2023이 짚은 경계)
  const { LONG_UP, TOO_LONG } = Engine;
  const FULL = 7; // 충분히 잔 것. 사고 연구에서 7~9시간이 기준이고 10시간 이상도 뚜렷한 차이가 없어 하나로 묶는다
  const NAP = 15; // 멈춘 REST분 가운데 눈 붙이는 시간

  let data, said = null, route, sleep = FULL, wake = null, wakeDay = null, showAll = false;
  const stops = new Set();
  let auto = true; // 눈 붙일 곳을 앱이 골라 담는 중인지. 직접 넣거나 빼면 그 뒤로는 고른 대로 둔다

  const dur = (m) => (m < 60 ? `${m}분` : `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}`);
  const depMin = () => { const [h, m] = ($('dep').value || '09:00').split(':').map(Number); return h * 60 + m; };
  // 일어난 시각. 오늘 0시부터 센 분이고, 어제면 0보다 작다. 떠난 뒤의 시각이 되면 어제로 본다. 출발은 늘 오늘이다.
  // 고르기 전에는 짐작한다: 새벽 3시부터 아침 8시 전 출발이면 한 시간 전, 아니면 오전 7시.
  const wakeMin = () => {
    const d = depMin(), t = wake ?? (d >= 180 && d < 480 ? d - 60 : 420);
    return wakeDay === -1 || t > d ? t - 1440 : t;
  };
  const upAt = () => depMin() - wakeMin(); // 출발할 때 깨어 있은 시간(분). 밤을 새우면 24시간을 넘는다
  function showWake() {
    const w = wakeMin(), t = (w + 1440) % 1440;
    $('wakeday').value = w < 0 ? -1 : 0;
    $('wake').value = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
  }
  const upTooLong = () => upAt() + route.min >= TOO_LONG;
  const noGo = () => sleep < TOO_LITTLE || upTooLong(); // 눈을 붙여도 풀 수 없어 운전을 말리는 때
  function hm(t) {
    t = ((t % 1440) + 1440) % 1440;
    const h = Math.floor(t / 60);
    return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${String(t % 60).padStart(2, '0')}`;
  }
  // 주행 m분 지점의 시각. 그 전에 멈춘 시간을 더한다.
  // at은 멈춘 곳을 지났는지 가리는 자리다. 주행 중에는 소수점까지 있는 지금 위치를 넘겨야
  // 눈 붙이기가 끝나는 순간 더한 시간이 잠깐 사라지지 않는다.
  function clock(m, more = 0, at = m) {
    let t = depMin() + m + more;
    stops.forEach((s) => { if (s < at) t += REST; });
    return hm(t);
  }
  // 받침에 맞는 조사
  const josa = (w, a, b) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return w + (c >= 0 && c < 11172 && c % 28 ? a : b); };
  const toward = (w) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return w + (c >= 0 && c < 11172 && c % 28 && c % 28 !== 8 ? '으로' : '로'); }; // 받침 ㄹ 뒤에는 '로'

  const dayPart = Engine.dayPart;
  const drowsyLine = (r, at = stops) => Engine.drowsy(r, { dep: depMin(), up: upAt(), sleep, at });
  // 가는 길에서는 도시에서 여행지로, 돌아오는 길에서는 여행지에서 도시로
  const placeName = () => data.places[$('to').value].name, cityName = () => $('from').selectedOptions[0].text;
  const startName = () => (home ? placeName() : cityName()), endName = () => (home ? cityName() : placeName());
  const isShelter = (name) => /쉼터$/.test(name);
  const restAt = (m) => route.rests.filter((r) => Math.abs(r[0] - m) <= 1).sort((a, b) => Math.abs(a[0] - m) - Math.abs(b[0] - m))[0];
  const roadAt = (m) => { let n = ''; for (const [t, name] of route.roads) { if (t > m) break; n = name; } return n; };
  const lines = () => ({ drive: drowsyLine(route) });
  const hard = (l) => ({ drive: long(l.drive, drowsyCut, 5) });

  // ---- 그림: 아래는 곧은 도로, 위는 졸음 선 ----
  // 폭은 화면에 맞춰 잰다. 글자와 점이 휴대폰에서도 같은 크기로 보인다.
  let cur = 0, stage = null, run = 0, turn = 0, nap = -1; // cur: 지금 보는 위치(분, 소수 가능), nap: 눈 붙이는 중이면 0~1
  let doom = null, wreck = -1; // doom: 이대로 달리면 사고가 날 자리(분), wreck: 부딪힌 뒤 0~1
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
  const narrow = matchMedia('(max-width: 999px)'); // 한 칸으로 놓는 폭. layout.css 와 같다
  const L = 30, TOP = 30;
  let BASE, ROAD, STOP, H;
  let touched = false; // 자동차를 한 번이라도 움직였는지. 그 전에는 끌 수 있다고 알려 준다
  let W = 720, view = null;
  const X = (m) => L + (m / Math.max(1, route.min - 1)) * (W - 2 * L);
  const Y = (v) => BASE - 3 - v * (BASE - TOP - 14);
  // 두 선을 한 그래프에 놓으려고, 조심할 기준이 둘 다 가운데 높이에 오게 맞춘다.
  // 1을 넘는 밤에는 위쪽 절반을 top까지로 넓힌다. 1에서 자르면 눈을 붙여 내려간 만큼이 보이지 않는다.
  const level = (v, cut, top) => (v < cut ? (v / cut) * 0.5 : 0.5 + ((v - cut) / (top - cut)) * 0.5);
  // 그림에서만 앞뒤 몇 분을 섞어 매끈하게 한다. 구간 계산에는 쓰지 않는다.
  function soft(line, cut, top) {
    return line.map((_, i) => {
      let sum = 0, all = 0;
      for (let k = Math.max(0, i - 6); k <= Math.min(line.length - 1, i + 6); k++) { const w = Math.exp(-((k - i) ** 2) / 10); sum += level(line[k], cut, top) * w; all += w; }
      return sum / all;
    });
  }
  const path = (line, a = 0, b = line.length) => line.slice(a, b).map((v, i) => `${i ? 'L' : 'M'}${X(a + i).toFixed(1)} ${Y(v).toFixed(1)}`).join('');
  function drawScene(l, h) {
    W = Math.max(280, $('scene').clientWidth);
    // 휴대폰에서는 장면, 그래프, 쉼터 카드가 한 화면에 들어오게 그래프를 조금 낮춘다
    [BASE, ROAD, STOP, H] = [176, 232, 256, 292].map((y) => y - (narrow.matches ? 26 : 0));
    bays = pickBays();
    const bare = drowsyLine(route, new Set()), top = Math.max(1, ...bare); // 눈 붙이지 않은 선이 늘 더 높다
    view = { l, h, drive: soft(l.drive, drowsyCut, top) };
    // 눈 붙일 곳을 골랐으면 눈 붙이지 않을 때의 졸음 선을 점선으로 겹쳐, 붙이면 얼마나 내려가는지 보여 준다
    const first = !stops.size ? route.min : Math.max(0, Math.min(...stops) - 1), plain = first < route.min - 1 ? `<path d="${path(soft(bare, drowsyCut, top), first)}" stroke="var(--drive)" stroke-width="2" stroke-dasharray="1 6" stroke-linecap="round" fill="none"/>` : '';
    $('keyplain').hidden = !plain; $('keyrests').hidden = !route.rests.length;
    // 온 길은 옅게, 조심할 구간만 진하게 그린다
    const draw = (k) => `<g stroke="var(--${k})" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${path(view[k])}" stroke-width="2.5" opacity=".5"/>${h[k].map((s) => `<path d="${path(view[k], s.a, s.b)}L${X(s.b - 1).toFixed(1)} ${BASE}L${X(s.a).toFixed(1)} ${BASE}Z" fill="var(--${k})" stroke="none" opacity=".12"/><path d="${path(view[k], s.a, s.b)}" stroke-width="4.5"/>`).join('')}</g>`;
    const spot = ([m, name]) => { const x = X(m).toFixed(1); return stops.has(m)
      ? `<circle cx="${x}" cy="${STOP}" r="10" fill="var(--mark)"/><text x="${x}" y="${STOP + 4.5}" text-anchor="middle" class="p">P</text>`
      : isShelter(name) ? `<circle cx="${x}" cy="${STOP}" r="3.5" fill="var(--bg)" stroke="var(--dot)" stroke-width="1.5"/>` : `<circle cx="${x}" cy="${STOP}" r="4.5" fill="var(--dot)"/>`; };
    // 고른 눈 붙일 곳을 맨 위에 그린다
    const order = [...route.rests].sort((x, y) => stops.has(x[0]) - stops.has(y[0])).map(spot).join('');
    const wide = innerWidth > W + 40, cut = Y(0.5).toFixed(1); // cut: 여기를 넘으면 졸리기 쉬운 높이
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
    $('scene').innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${$('say').textContent}. ${$('answer').textContent}. 졸음 조심 ${$('sumdrive').textContent}">
      <line x1="${L}" x2="${W - L}" y1="${BASE}" y2="${BASE}" stroke="var(--line)"/>
      <line x1="${L}" x2="${W - L}" y1="${cut}" y2="${cut}" stroke="var(--dot)" stroke-dasharray="3 5" opacity=".7"/>
      ${ticks.map(([x, h]) => `<line x1="${x}" x2="${x}" y1="${BASE}" y2="${BASE + 4}" stroke="var(--dot)"/><text x="${x}" y="${BASE + 18}" text-anchor="middle">${h}시</text>`).join('')}
      ${plain}${draw('drive')}
      <rect x="0" y="${ROAD - 9}" width="${W}" height="18" rx="${wide ? 9 : 0}" fill="var(--road)"/>
      <line x1="10" x2="${W - 10}" y1="${ROAD}" y2="${ROAD}" stroke="var(--lane)" stroke-width="2" stroke-dasharray="12 10"/>
      ${order}
      ${named}
      ${touched ? '' : `<text id="hint" x="${L + 30}" y="${ROAD - 14}">자동차를 끌어 보세요</text>`}
      <line id="now" y1="${TOP - 6}" y2="${ROAD - 30}" stroke="var(--ink)" opacity=".3"/>
      <text id="nowt" y="16" text-anchor="middle" class="strong"></text>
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
    const y = Y(between(view.drive));
    $('pos').value = m;
    $('car').setAttribute('transform', `translate(${x} ${ROAD})`);
    $('now').setAttribute('x1', x); $('now').setAttribute('x2', x);
    $('nowt').setAttribute('x', Math.max(54, Math.min(W - 54, X(cur))).toFixed(1)); $('nowt').textContent = clock(m, nap < 0 ? 0 : Math.floor(REST * nap), cur);
    $('dot-drive').setAttribute('cx', x); $('dot-drive').setAttribute('cy', y.toFixed(1));
    const put = (id, s) => { if ($(id).textContent !== s) $(id).textContent = s; };
    const rest = nap >= 0 || !run ? restAt(m) : null;
    const into = run && nap < 0 && bays.find((b) => stops.has(b[0]) && ahead(b[0]) >= 0 && ahead(b[0]) <= EXIT);
    const gone = doom !== null && ahead(doom) < 44; // 눈이 감겨 차로를 벗어나는 중
    let c = depMin() + cur;
    stops.forEach((s) => { if (s < cur) c += REST; });
    if (seen === 'end') c = depMin() + route.min + stops.size * REST; // 도착지는 도착하는 시각의 하늘로
    c += nap < 0 ? 0 : REST * nap;
    const awake = upAt() + c - depMin();
    c %= 1440;
    const nod = l.drive[m] >= drowsyCut;
    const late = dayPart(c, awake) < 0.1 ? '' : c >= 1260 || c < 120 ? '밤이라 더 졸려요.' : c < 360 ? '새벽이라 더 졸려요.' : c < 600 ? '이른 아침이라 더 졸려요.' : '오후 이맘때는 더 졸려요.';
    const next = h.drive.map((s) => s.a).filter((a) => a > m).sort((p, q) => p - q)[0], stop = route.rests.find((r) => stops.has(r[0]) && r[0] > m);
    const away = (at) => dur(run && at - m >= 10 ? Math.floor((at - m) / 10) * 10 : at - m); // 달리는 동안에는 숫자가 어지럽게 바뀌지 않게 10분 단위로 적는다
    const say = wreck >= 0 ? '사고가 났어요.' : gone ? '눈이 감겼어요.'
      : nap >= 0 ? (nap < 0.8 ? `${NAP}분 눈 붙이는 중이에요.` : noGo() ? '아직 졸려요. 더 자야 해요.' : '잠이 좀 깼어요. 다시 출발해요.')
      : into ? `${into[1]}에 들어가고 있어요.`
      : !run && stops.has(m) ? `여기서 ${NAP}분 눈 붙이고 가요.`
     : nod && noGo() ? (sleep < TOO_LITTLE ? '잠이 모자라 계속 졸려요.' : '너무 오래 깨어 있어 졸려요.')
      : nod ? `${late || '졸리기 쉬워요.'} 말을 걸어 주세요.`
     : noGo() ? '자고 나서 출발하세요.'
      : stop && !(next < stop[0]) ? `${stop[1]}까지 ${away(stop[0])}`
      : next !== undefined ? `졸리기 쉬운 구간까지 ${away(next)}` : '남은 길에 졸리기 쉬운 구간은 없어요.';
    put('where', seen === 'end' ? data.places[$('to').value].name : rest ? rest[1] : roadAt(m) || (m ? '이름 없는 길' : '출발'));
    put('here', seen === 'end' ? `${clock(route.min)}에 도착해요.` : say);
    // 졸린 구간에서는 눈꺼풀이 내려온다. 달리는 동안에는 깜빡인다.
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    $('stage').style.setProperty('--lid', nap >= 0 && !still ? 1.8 * Math.min(1, Math.max(0, Math.min((nap - 0.15) / 0.2, (0.8 - nap) / 0.15))) : wreck >= 0 || !nod ? 0 : gone && !still ? 1.15 : run && !still ? 0.45 + 0.55 * Math.max(0, Math.sin(performance.now() / 420)) ** 3 : 0.5);
    if (stage) stage.set(cur, c / 60, doom === null ? null : { at: doom, t: Math.max(0, wreck) });
    $('pos').setAttribute('aria-valuetext', `${clock(m)}, 출발 ${dur(m)} 뒤`);
  }

  // ---- 입체 장면 (scene.js) ----
  const points = (d) => { const out = []; let x = 0, y = 0; for (let i = 0; i < d.length; i += 2) { x += d[i]; y += d[i + 1]; out.push([x / 1e4, y / 1e4]); } return out; };
  const seconds = () => Math.max(14, Math.min(32, route.min / 7)); // 주행에 걸리는 시간
  const pace = () => (24 * seconds()) / route.min; // 1분에 해당하는 장면 속 거리
  async function feed() {
    if (!stage) return;
    const id = ++turn, from = $('from').value, to = home ? null : $('to').value, r = route, v = view; // 돌아오는 길에는 도착지 장면이 없다
    let pts = null;
    try {
      if (r.line) pts = points(r.line);
      else pts = points((await (lineFiles[from] ??= getJson(`data/lines-${from}.json`, 15000, '')))[to][0]);
    } catch (e) { delete lineFiles[from]; }
    if (id !== turn) return;
    const name = endName();
    stage.setRoute({
      // 길이 휘는 정도는 scene.js가 pts에서 바로 낸다
      min: r.min, pts, hard: v.h, spot: to, name,
      fast: Array.from({ length: r.min }, (_, i) => (/고속(도로|국도|화도로)/.test(roadAt(i)) ? 1 : 0)), city: !home && from !== 'here' && from !== 'jeju', pace: pace(),
      signs: [...bays.map(([m, n]) => ({ at: m, name: n, kind: isShelter(n) ? 'nap' : 'rest', stop: stops.has(m) })), { at: r.min - 1, name, kind: 'end' }],
    });
    $('tagfrom').textContent = startName();
    $('tagto').textContent = name;
    $('v-map').disabled = !stage.hasMap();
    if ((seen === 'map' && !stage.hasMap()) || (seen === 'end' && !stage.hasSpot(to))) look('ride');
    moveCar();
    // 도착지의 실제 땅 모양. 못 받으면 그 단추만 쓰지 못한다.
    if (!to || stage.hasSpot(to)) return;
    try {
      const j = await (spotFiles[to] ??= getJson(`data/spot-${to}.json`, 15000, ''));
      if (!home && $('to').value === to) await stage.setSpot(to, j);
    } catch (e) { delete spotFiles[to]; }
  }
  function look(mode) {
    const now = seen = stage ? stage.mode(mode) : 'ride';
    $('v-ride').setAttribute('aria-pressed', now === 'ride');
    $('v-map').setAttribute('aria-pressed', now === 'map');
  }
  function halt() { cancelAnimationFrame(run); run = 0; nap = wreck = -1; doom = null; $('crash').hidden = true; $('stage').classList.remove('crashed'); $('play').textContent = cur >= route.min - 1 ? '다시 주행' : '주행 시작'; }
  const back = () => { if (seen === 'end') look('ride'); }; // 자동차를 움직이면 길로 돌아온다
  // 눈 붙일 곳을 담지 않고 달리면 졸린 구간에서 사고가 난다. 새벽처럼 권할 곳이 없는 때도 같다. 자리는 경고하려고 꾸민 것이다.
  // 졸리기 시작하고 4초쯤 달린 곳으로 하되, 옆길로 빠지는 데는 난간이 없으므로 피한다.
  function doomFrom(from) {
    if (stops.size) return null;
    const sec = route.min / seconds(), last = route.min - 1 - 30 / pace(), s = view.h.drive.find((x) => Math.min(x.b, last) > from + 2 * sec);
    if (!s) return null;
    const lo = Math.max(s.a, from + 2 * sec), hi = Math.max(lo, Math.min(s.b - 3, last)), want = Math.max(lo, Math.min(hi, s.a + 4.5 * sec));
    // 옆길 바로 앞의 표지판도 사고를 가리므로 되도록 피한다
    const pick = (front) => Array.from({ length: Math.floor(hi - lo) + 1 }, (_, i) => lo + i).filter((m) => bays.every((b) => { const x = (b[0] - m) * pace(); return x < -EXIT || x > front; }) && Math.abs(m - want) < (front === EXIT ? 3 : 1.5) * sec).sort((a, b) => Math.abs(a - want) - Math.abs(b - want))[0];
    return pick(EXIT + 35) ?? pick(EXIT) ?? want;
  }
  // 어디서 달리기 시작해도 사고 자리는 같다. 이미 지난 뒤라면 남은 길에서 다시 찾는다.
  function findDoom() { const first = doomFrom(0); return first !== null && first > cur ? first : doomFrom(cur); }
  // 손으로 자동차를 옮긴다. 사고 자리를 넘어가려고 하면 그 조금 앞에서부터 저절로 달려 사고가 난다.
  let caught = false; // 끄는 중에 사고가 시작됐으면 손을 뗄 때까지 더 끌리지 않는다
  function seek(m) {
    if (caught) return;
    const was = cur;
    halt(); back();
    const trap = doomFrom(0), edge = trap === null ? Infinity : trap - 32 / pace();
    cur = Math.min(m, edge);
    if (m <= edge || (m < was && was <= trap)) { moveCar(); return; } // 사고 뒤에 되돌아가는 것은 막지 않는다
    caught = true;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !stage) { cur = doom = trap; crashed(); moveCar(); } else play();
  }
  const runup = () => Math.max(0, Math.round(view.h.drive[0].a - 45 / pace())); // 졸리기 조금 전
  function crashed() {
    run = 0; wreck = 1;
    $('play').textContent = '다시 주행';
    $('crashh').textContent = `${endName()}에 도착하지 못했어요`;
    const at = planned(), cut = strain(route) - total(long(drowsyLine(route, new Set(at)), drowsyCut, 5));
    $('crashp').textContent = noGo() ? '오늘은 자고 나서 출발하세요.' : !at.length ? noStop() : slight() ? noHelp() : `${restAt(at[0])[1]}${at.length > 1 ? `부터 ${at.length}곳` : ''}에서 ${NAP}분${at.length > 1 ? '씩' : ''} 자고 가면 졸린 시간이 ${dur(cut)} 줄어요.`;
    $('crashbtn').hidden = !at.length;
    $('crash').hidden = false; $('stage').classList.add('crashed');
  }
  function play() {
    if (run) { halt(); moveCar(); return; }
    if (wreck >= 0) { halt(); cur = runup(); }
    back();
    if (cur >= route.min - 1) cur = 0;
    $('play').textContent = '정지';
    doom = findDoom();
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
      if (wreck >= 0) { // 부딪힌 뒤
        wreck = Math.min(1, wreck + dt / 2.6);
        if (wreck >= 1) crashed(); else run = requestAnimationFrame(step);
        moveCar();
        return;
      }
      const near = Math.min(...[...stops].map((s) => Math.abs(s - cur) * pace())); // 눈 붙일 곳 앞뒤에서는 천천히
      const goal = Math.min(...[...stops].filter((s) => s >= cur)); // 달리는 중에 고르거나 취소해도 바로 따른다
      cur += (dt * route.min * Math.min(1, 0.28 + near / 75)) / seconds();
      if (cur >= goal) { cur = goal; nap = 0; }
      if (doom !== null && ahead(doom) < 60 && seen !== 'ride') look('ride'); // 지도를 보고 있었으면 길로 돌아와 보여 준다
      if (doom !== null && cur >= doom) { cur = doom; wreck = 0; if (navigator.vibrate && !matchMedia('(prefers-reduced-motion: reduce)').matches) navigator.vibrate([160, 60, 90]); }
      const end = cur >= route.min - 1;
      if (end) { halt(); if (!home && seen === 'ride' && stage && stage.hasSpot($('to').value)) look('end'); } else run = requestAnimationFrame(step);
      moveCar();
    };
    run = requestAnimationFrame(step);
  }
  // 눈 붙이고 갈 때와 안 붙이고 갈 때를 바꿔 본다. 달라지는 곳 조금 앞에서 바로 달린다.
  let aside = null; // 안 붙이고 가 보는 동안 치워 둔, 고른 곳
  function compare(rest) {
    halt(); look('ride');
    if (rest) { auto = aside ? aside.auto : true; stops.clear(); if (aside) aside.at.forEach((m) => stops.add(m)); aside = null; }
    else { if (stops.size) aside = { auto, at: [...stops] }; auto = false; stops.clear(); }
    render();
    cur = rest ? Math.max(0, Math.round(Math.min(...stops) - 100 / pace())) : runup();
    goTop('stage');
    if (stage && !matchMedia('(prefers-reduced-motion: reduce)').matches) play();
    else { cur = rest ? Math.min(...stops) : view.h.drive[0].a; moveCar(); }
  }
  function drawCompare() {
    if (stops.size) aside = null;
    $('both').hidden = noGo() || !strain(route) || !(stops.size || aside || planned().length);
    $('withnap').setAttribute('aria-pressed', stops.size > 0);
    $('nonap').setAttribute('aria-pressed', !stops.size);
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
  // 결론 위의 한 줄. 출발지와 목적지는 위의 칸에, 걸리는 시간은 도착 밑에 있어 평소에는 화면 읽어 주는 기능에만 들린다. 늦거나 실패했을 때는 보인다
  function tell(text, quiet) { const e = $('say'); if (e.textContent !== text) e.textContent = text; e.classList.toggle('hide', !!quiet); }
  // 고른 목적지를 이번 주 AI 답 몇 편이 추천했는지와 그 장소의 GenRank 페이지(tools/pages.js 의 pickedOf 와 같은 말)
  function drawPicked() {
    const id = $('to').value, ai = said && said.places[id], a = document.createElement('a');
    $('picked').hidden = home || !ai;
    if (!ai) return;
    a.href = `https://www.genrank.com/ko-kr/e/${encodeURIComponent(ai.e)}`; a.textContent = placeName();
    $('picked').replaceChildren(a, Engine.picked(said, id));
  }
  function drawSummary(l, h) {
    const s = `${startName()}에서 ${endName()}까지 ${dur(route.min)}`;
    tell(s, true);
   const put = (id, strong, more) => { const b = document.createElement('b'), e = document.createElement('span'); b.textContent = strong; e.textContent = more; $(id).replaceChildren(b, ' ', e); };
    const plain = stops.size ? strain(route) : 0, left = total(h.drive); // 눈 붙이지 않을 때와 붙일 때의 졸음
    const names = route.rests.filter((r) => stops.has(r[0])).map((r) => r[1]), n = names.length;
    // 결론 한 문장
    const times = ['', '한 번', '두 번', '세 번', '네 번', '다섯 번'][n] || `${n}번`;
    const still = `${n ? `${times} 눈 붙여도` : planned().length ? '그냥 가면' : '가는 길에'} ${dur(left).replace(' ', '\u00a0')}은 졸릴 수 있어요`, short = falls(h);
    const answer = sleep < TOO_LITTLE ? '오늘은 운전하지 마세요'
      : upTooLong() ? '자고 나서 출발하세요'
      : short ? '쉼터로는 부족해요. 푹\u00a0자고\u00a0떠나세요'
      : left ? still
      : plain ? (n === 1 ? `${names[0]}에서 ${NAP}분 눈 붙이세요` : `${names[0]}부터 ${times} 눈 붙이세요`)
      : '졸리기 쉬운 구간이 없어요';
    if ($('answer').textContent !== answer) $('answer').textContent = answer;
    $('answer').classList.toggle('warn', noGo() || short);
    $('why').hidden = noGo() || !short;
    $('why').textContent = still;
    put('sumdrive', left ? dur(left) : '없음', sleep < TOO_LITTLE ? '잠이 모자라요' : upTooLong() ? '너무 오래 깨어 있어요' : plain ? `그냥 가면 ${dur(plain).replace(' ', '\u00a0')}` : left ? `${clock(h.drive[0].a)}부터` : '눈 안 붙여도 돼요');
   put('sumend', clock(route.min), `${dur(route.min)}${n ? ` + 멈춤 ${dur(n * REST)}` : ', 멈춤 없음'}`);
  }
 // 졸음: 수면 시간과 출발 시각에 맞춰 졸리기 전에 눈 붙일 곳을 고른다. 눈을 붙여도 풀 수 없을 때는 고르지 않는다.
  // 한 번 그릴 때 여러 번 묻는다. 같은 길과 시각이면 앞서 구한 것을 쓴다.
  let plans = { route: null, at: {} };
  const planned = (picked = []) => {
    if (noGo()) return [];
    if (plans.route !== route) plans = { route, at: {} };
    return (plans.at[[depMin(), upAt(), sleep, ...picked].join()] ??= Engine.plan(route, { dep: depMin(), up: upAt(), sleep }, picked));
  };
  // 쉼터로는 부족한 때: 추천대로 들러도 줄어드는 졸음이 멈추는 시간보다 짧고, 졸음이 한 번 멈추는 시간보다 길게 남는다.
  // 권할 곳이 없으면 도착 직전에 있는 곳까지 넣어 본다. 쉼터가 없는 길은 뺀다.
  const lacking = () => {
    const best = planned().length ? planned() : lastStops(), rest = total(long(drowsyLine(route, new Set(best)), drowsyCut, 5));
    return !noGo() && rest > REST && strain(route) - rest < REST * Math.max(1, best.length) && noWay();
  };
  // 결론에서 푹 자고 떠나라고 말하는 때. 위쪽 안내에서는 같은 말을 되풀이하지 않는다
  const falls = (h) => total(h.drive) > REST && lacking();
  // 추천한 곳에 모두 들러도 졸리기 쉬운 구간이 남으면 알린다.
  function leftover(good) {
    const n = total(long(drowsyLine(route, new Set([...good, ...stops])), drowsyCut, 5));
    return n ? ` ${debt(sleep) || upAt() + route.min > LONG_UP ? '더 자고 출발하거나 ' : ''}출발 시각을 바꾸면 졸음이 더 줄 수 있어요.` : '';
  }
  // 눈 붙일 곳은 있는데 어디서 눈을 붙여도 졸음이 줄지 않는 때(잠이 모자라거나 한밤중)
  const noWay = () => route.rests.some(([m]) => m >= 20);
  // 도착 직전에 눈 붙일 곳만 있어서 담지 않은 때
  const lastStops = () => (noGo() ? [] : Engine.plan(route, { dep: depMin(), up: upAt(), sleep }, [], 0));
  const nearEnd = () => lastStops().length > 0;
  // 추천한 곳에 들러도 졸린 시간이 5분도 줄지 않는 때. 그래도 쉬어 갈 곳은 한 곳 담아 둔다
  const slight = () => { const at = planned(); return at.length > 0 && strain(route) - Engine.score(route, { dep: depMin(), up: upAt(), sleep }, at) < Engine.WORTH; };
  const noHelp = () => `어디서 눈을 붙여도 졸음이 가시지 않아요. ${debt(sleep) || upAt() + route.min > LONG_UP ? '더 자고 출발하거나 ' : ''}출발 시각을 바꿔 보세요.`;
  // 졸린 구간이 있는데 권할 곳이 없을 때 하는 말
  const noStop = () => (!route.rests.length ? SAY.noRests
    : nearEnd() ? '눈 붙일 곳이 도착할 때쯤에야 나와요. 떠나기 전에 눈 붙이고 가세요.'
    : noWay() ? noHelp()
    : `졸리기 쉬운 구간 앞에 눈 붙일 곳이 없어요. 떠나기 전에 눈 붙이고 가세요.${leftover([])}`);
  let centred = null; // 마지막으로 가운데에 놓은, 알아서 담은 곳
  function drawRests(h) {
    const best = planned(), nap = auto ? best : planned([...stops]), good = new Set(nap), box = $('rests');
    const list = route.rests.filter(([m]) => narrow.matches || showAll || good.has(m) || stops.has(m)); // 휴대폰에서는 옆으로 넘기는 카드라 모두 늘어놓는다
    const focus = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.stop : null, was = box.scrollLeft;
    const who = { dep: depMin(), up: upAt(), sleep }, tell = !noGo() && strain(route) > 0;
    // 결론과 카드에 없는 말이 있을 때만 적는다
    const tip = falls(h) ? '' : leftover(nap).trim();
    $('restmsg').textContent = auto && stops.size && slight() ? `${noHelp()} 꼭 가야 한다면 여기서라도 쉬어 가세요.`
      : auto && stops.size ? tip
      : sleep < TOO_LITTLE ? '잠이 모자라면 눈을 붙여도 졸음이 잠깐 줄 뿐이에요.'
      : upTooLong() ? '너무 오래 깨어 있으면 눈을 붙여도 졸음이 잠깐 줄 뿐이에요.'
      : !route.rests.length ? (h.drive.length ? SAY.noRests : SAY.noRestsOk)
      : !auto && stops.size && h.drive.length && total(h.drive) >= strain(route) ? `담은 곳에서 눈을 붙여도 졸린 시간이 줄지 않아요. ${best.length && !slight() ? '‘추천’이 붙은 곳을 담아 보세요.' : '출발 시각을 바꿔 보세요.'}`
      : nap.length || stops.size ? tip
      : !h.drive.length ? '' : noStop();
    $('restmsg').hidden = !$('restmsg').textContent;
    $('resth').hidden = !list.length && $('restmsg').hidden; // 아래 단추에 같은 말이 있다
    box.innerHTML = '';
    for (const [m, name] of list) {
      const li = document.createElement('li'), b = document.createElement('button'), on = stops.has(m);
      b.type = 'button'; b.dataset.stop = m; b.setAttribute('aria-pressed', on);
      b.innerHTML = '<span class="t"></span><span class="n"><b></b><small></small></span><span class="s"></span>';
      b.querySelector('.t').textContent = clock(m);
      b.querySelector('b').textContent = name;
      if (!on && good.has(m)) b.querySelector('b').insertAdjacentHTML('afterbegin', '<em>추천</em> ');
      // 담기 전에 견줄 수 있게, 그 한 곳에서만 눈 붙일 때 남는 졸음을 적는다
      const n = tell ? Engine.score(route, who, [m]) : 0, small = b.querySelector('small');
      // 직접 담은 곳을 빼도 졸린 시간이 그대로면 그렇게 알린다
      const idle = tell && on && !auto && Engine.score(route, who, [...stops].filter((s) => s !== m)) <= total(h.drive);
      small.textContent = !tell ? `출발 ${dur(m)} 뒤` : idle ? '빼도 졸린 시간은 ' : '여기만 들르면 ';
      if (tell) { const i = document.createElement('i'); i.textContent = idle ? '그대로예요' : n ? `졸음 ${dur(n)}` : '졸음 없음'; small.append(i); }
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
    // 카드를 넘겨 둔 자리는 그대로 둔다. 알아서 담은 곳이 바뀌었을 때만 그 카드를 가운데로 옮긴다.
    const key = auto ? [route.min, route.km, ...stops].join() : centred;
    const first = key !== centred && box.querySelector('[aria-pressed="true"]');
    box.scrollLeft = first ? first.parentElement.offsetLeft - (box.clientWidth - first.parentElement.offsetWidth) / 2 : key !== centred ? 0 : was;
    centred = key;
    if (focus) { const f = box.querySelector(`[data-stop="${focus}"]`); if (f) f.focus({ preventScroll: true }); }
    const more = $('more');
    more.hidden = !showAll && route.rests.length <= list.length;
    more.textContent = showAll ? (best.length || stops.size ? '추천한 곳만 보기' : '접기') : `눈 붙일 곳 ${route.rests.length}곳 ${list.length ? '모두 ' : ''}보기`;
    more.setAttribute('aria-expanded', showAll);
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
    const ends = [spot(from === 'here' ? (home ? '도착' : '출발') : data.origins[from], at), spot(to.name, to.at)];
    if (home) ends.reverse();
    $('golink').href = `https://map.kakao.com/link/by/car/${[ends[0], ...via.map((r) => spot(r[1], [r[2], r[3]])), ends[1]].join('/')}`;
    $('golink').textContent = via.length ? `${via.length}곳 들러 카카오맵에서 열기` : '카카오맵에서 열기';
    // 누르기 전에 꼭 알아야 할 것만 적는다
    $('gomsg').textContent = [noGo() && '자고 나서 출발할 때 여세요.', picked.length > VIA && `카카오맵에는 앞의 ${VIA}곳까지만 담겨요.`, from === 'here' && '누르면 약 100m 단위로 줄인 내 위치도 카카오맵에 전해져요.'].filter(Boolean).join(' ');
    $('gomsg').hidden = !$('gomsg').textContent;
  }
  // ---- 함께 추천된 곳 중 졸음이 짧은 한 곳 ----
  // 고르는 방법은 engine.js 의 easier. 질문별 페이지와 첫 화면의 비교도 같은 것을 쓴다.
  const strain = (r) => Engine.strain(r, { dep: depMin(), up: upAt(), sleep });
  const askOf = (id) => said && said.places[id] && said.places[id].slug;
  const mates = (id) => Engine.mates(said, id, askOf(id));
  const easier = (id) => (noGo() ? null : Engine.easier(said, id, askOf(id), (p) => (p === id ? route : (routesOf(p) || [])[0]), { dep: depMin(), up: upAt(), sleep }));
  // 그 장소의 GenRank 페이지
  function spotLink(p, a = document.createElement('a')) {
    const e = said && said.places[p] && said.places[p].e;
    a.textContent = data.places[p].name;
    if (e) a.href = `https://www.genrank.com/ko-kr/e/${encodeURIComponent(e)}`; else a.removeAttribute('href');
    return a;
  }
  let cameFrom = null; // 권한 곳으로 옮겨 왔을 때 원래 보던 곳
  function drawMate() {
    const id = $('to').value, box = $('mate'), name = (p) => data.places[p].name;
    if (home) { box.hidden = true; return; } // 가는 길끼리 견주는 것이라 돌아오는 길에서는 숨긴다
    const old = cameFrom && (routesOf(cameFrom) || [])[0], m = old ? mates(cameFrom).find((x) => x.id === id) : easier(id);
    box.hidden = !m;
    if (!m) return;
    const ra = old || route, rb = old ? route : m.r, a = strain(ra), b = strain(rb), first = old ? cameFrom : id, other = old ? id : m.id, d = rb.min - ra.min;
    const far = !d ? '가는 시간은 같아요.' : Math.abs(d) <= 20 ? `가는 시간은 ${dur(Math.abs(d))} 차이예요.` : `가는 시간은 ${dur(Math.abs(d))} ${d < 0 ? '짧아요' : '길어요'}.`;
    $('mateh').textContent = old ? `${name(first)}${!noGo() && b < a ? '보다 졸음이 짧아요' : '에서 옮겨 왔어요'}` : `${name(first)} 대신 ${josa(name(other), '은', '는')} 어때요?`;
    $('matesub').textContent = `${far}${stops.size && !noGo() ? ' 눈 붙이지 않고 갈 때를 비교했어요.' : ''}`;
    // 졸리기 쉬운 시간을 막대로 견준다
    const max = Math.max(a, b, 1), el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
    $('matemsg').hidden = noGo();
    $('matemsg').replaceChildren(...[[first, a], [other, b]].flatMap(([p, s]) => {
      const bar = el('span', 'bar'), em = el('em');
      if (s) { const i = el('i', 'drive'); i.style.width = `${(100 * s) / max}%`; bar.append(i); }
      em.append(s ? `졸음 ${dur(s)}` : '졸음 없음');
      return [el('b', '', name(p)), bar, em];
    }));
    $('matewhy').textContent = `AI 답 ${m.q.total}편 중 ${m.n}편이 두 곳을 함께 추천했어요. `;
    $('matelink').textContent = 'GenRank.com 질문';
    $('matelink').href = `https://www.genrank.com/ko-kr/q/${m.slug}`;
    $('matespots').replaceChildren(...[first, other].flatMap((p) => [', ', spotLink(p)]), `, ${+said.week.slice(5, 7)}월 ${+said.week.slice(8)}일 주 측정`);
    $('matebtn').textContent = old ? '돌아가기' : `${toward(name(other))} 바꾸기`;
    $('matebtn').onclick = () => { cameFrom = old ? null : id; $('to').value = old ? first : other; choose(false); goTop('trip'); };
  }
  // 내 위치에서 출발하면 미리 계산한 길이 없다. 함께 나온 곳 중 거리가 비슷한 한 곳과 가장 가까운 두 곳만 천천히 물어본다.
  async function askMates(id) {
    const to = $('to').value, far = Engine.dist(here.at, data.places[to].at);
    if (home || cameFrom || noGo() || strain(route) < 15) return;
    const all = mates(to).map((m) => ({ ...m, x: Engine.dist(here.at, data.places[m.id].at) })).filter((m) => data.places[m.id].jeju === here.jeju && m.x > 3000 && m.x < far * 1.1);
    const own = all.some((m) => m.own) ? all.filter((m) => m.own) : all, like = [...own].sort((p, q) => Math.abs(p.x - far) - Math.abs(q.x - far))[0];
    const list = like ? [like, ...own.filter((m) => m !== like).sort((p, q) => p.x - q.x).slice(0, 2)] : [];
    for (const m of list) {
      if (routesOf(m.id)) continue;
      await new Promise((ok) => setTimeout(ok, 1200));
      if (id !== job) return;
      try { await routeHere(m.id); } catch (e) { break; }
      if (id !== job) return;
    }
    drawMate();
  }
  // 이번 주 AI 답을 센 값(data/genrank.json, api/genrank.js 가 만든다)을 받지 못했을 때만 알린다
  function drawAI() { $('ai').hidden = !!said; $('aimsg').textContent = said ? '' : SAY.ai; $('aire').textContent = said ? '' : '다시 불러오기'; }
  // AI 답만 받지 못했을 때 그것만 다시 받는다
  async function askAgain() {
    const busyNow = () => document.documentElement.hasAttribute('data-busy');
    if (busyNow()) return;
    $('aire').disabled = true;
    $('aimsg').textContent = SAY.aiAgain;
    let got = null;
    try { got = await getJson('data/genrank.json', 8000, ''); } catch (e) { /* 아래에서 다시 알린다 */ }
    $('aire').disabled = false;
    if (!got || busyNow()) { drawAI(); return; }
    said = got;
    const to = $('to').value;
    fillTo();
    if ($('to').value === to) render(); else choose(false);
  }
  const routesOf = (p) => (home ? backOf(p) : $('from').value === 'here' ? here && (here.routes[p] || (here.map[p] && [here.map[p]])) : data.routes[`${$('from').value}-${p}`]);
  const current = () => routesOf($('to').value) || [];

  // ---- 돌아오는 길 ----
  // 가는 길을 볼 때는 몇 시까지 나서면 되는지 한 줄로 알리고, 누르면 화면 전체를 돌아오는 길로 바꾼다.
  let home = false, homeFrom = 0, before = null, lost = false; // homeFrom: 나설 수 있는 가장 이른 시각, before: 바꾸기 전의 시각들, lost: 자료를 받지 못함
  const backs = {}, STAY = 60; // STAY: 도착해서 적어도 머무는 시간(분). 이 앱이 정했다
  const { oclock } = Engine;
  const backOf = (p) => { const b = $('from').value === 'here' ? here && here.back : backs[$('from').value] && backs[$('from').value].got; return b && b[p] ? [b[p]] : null; };
  async function loadBack() {
    const from = $('from').value, to = $('to').value;
    if (backOf(to)) return;
    if (from !== 'here') {
      const b = (backs[from] ??= { ask: getJson(`data/back-${from}.json`, 15000, SAY.back) });
      try { b.got = await b.ask; } catch (e) { delete backs[from]; throw e; }
      return;
    }
    const spot = here, j = await osrm(Engine.osrmUrl(data.places[to].at, spot.at), SAY.back);
    if (!j.routes || !j.routes.length) throw fail(SAY.back);
    const a = Engine.analyze(j.routes[0], rests || []);
    delete a.debug;
    (spot.back ??= {})[to] = a;
  }
  async function askBack() {
    try { await loadBack(); lost = false; } catch (e) { lost = true; }
    if (route) drawBack();
  }
  const arriveMin = () => depMin() + route.min + stops.size * REST;
  const leave = () => Engine.leaveBy(backOf($('to').value)[0], { from: home ? homeFrom : arriveMin() + STAY, wake: wakeMin(), sleep });
  // 졸리지 않게 나설 때를 말로 적는다. 오후 2시쯤 나서면 졸린 길이 있어, 그럴 때는 언제부터인지도 적는다.
  const { leaveWhen } = Engine;
  function drawBack() {
    const ready = backOf($('to').value), say = (b, small) => { $('backh').textContent = b; $('backp').textContent = small; $('backp').hidden = !small; };
    // 길을 받는 동안에는 적혀 있던 값(처음에는 tools/pages.js 가 적은 값)을 흐리게 두어 아래 칸이 들썩이지 않게 한다
    const waiting = !home && !noGo() && !ready && !lost && $('from').value !== 'here';
    $('later').toggleAttribute('data-wait', waiting); $('later').inert = waiting;
    if (waiting) return;
    drawCal();
    $('back').hidden = !home && (noGo() || !(ready || lost));
    if ($('back').hidden) return;
    if (!ready) { say(SAY.back, '다시 불러오기'); return; }
    const when = leave(), { by, best } = when;
    if (home) say(`${placeName()} 가는 길 보기`, by === null || noGo() ? '' : `${leaveWhen(when)} 나서면 덜 졸려요`);
    else if (by !== null) say(`돌아올 땐 ${leaveWhen(when)} 나서면 덜 졸려요`, '잔 시간까지 넣어 어림했어요. 돌아오는 길 보기');
    else if (best !== null) say('같은 날 돌아올 땐 눈 붙이고 오세요', '언제 나서도 졸리기 쉬워요. 돌아오는 길 보기');
    else say('돌아오는 길 보기', '나설 때 다시 열면 그때 시각으로 계산해요');
  }
  // ---- 돌아올 때 캘린더 알림 ----
  // 나설 시각 30분 전에 울리는 일정 파일(.ics)을 이 브라우저에서 만든다. 일정에 적힌 주소(?back=1)를 누르면 돌아오는 길이 바로 열린다.
  const EARLY = 30; // 이 앱이 정했다
  // 담을 시각. 이미 여행지에 있거나 내 위치에서 떠나면 담지 않는다. 오늘 그 시각이 지났으면 내일 떠나는 것으로 본다.
  function calAt() {
    if (!route || noGo() || $('from').value === 'here' || !backOf($('to').value) || (home && !before)) return null;
    const when = leave(), { by, best } = when, t = home ? depMin() : by ?? best, d = new Date(), now = d.getHours() * 60 + d.getMinutes();
    if (t === null || (t > now && t - EARLY <= now)) return null;
    const late = by === null || t > by || (home && strain(route) > 0);
    return { t, day: t > now ? 0 : 1, late, say: late ? '돌아오는 길에 졸리기 쉬워요. 눈 붙일 곳을 정하고 나서세요.' : `${leaveWhen(when)} 나서면 덜 졸려요. 잔 시간과 운전 시간, 시간대로 어림한 시각이에요.` };
  }
  function drawCal() {
    const c = calAt();
    $('cal').hidden = !c;
    if (c) $('calp').textContent = `${c.day ? '내일 ' : ''}${oclock(c.t - EARLY)} 알림`;
  }
  function calFile({ t, day, say }) {
    const at = new Date(), utc = (d) => d.toISOString().replace(/[-:]|\.\d+/g, ''), text = (s) => s.replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n');
    at.setDate(at.getDate() + day);
    at.setHours(0, t, 0, 0);
    const from = $('from').value, to = $('to').value, link = new URL(`${/\/q\/[^/]*$/.test(location.pathname) ? '../' : './'}?to=${to}&from=${from}&back=1`, location.href).href;
    // 한 줄은 75바이트까지라 긴 줄은 접는다
    const fold = (s) => { let out = '', n = 0; for (const c of s) { const b = new TextEncoder().encode(c).length; if (n + b > 74) { out += '\r\n '; n = 1; } out += c; n += b; } return out; };
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//joleugi-jeone//KO', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
      `UID:${utc(at)}-${from}-${to}@joleugi-jeone`, `DTSTAMP:${utc(new Date())}`, `DTSTART:${utc(at)}`, `DTEND:${utc(new Date(+at + 15 * 60000))}`,
      `SUMMARY:${text(`돌아올 시각: ${data.places[to].name}에서 ${data.origins[from]}까지`)}`, `DESCRIPTION:${text(`${say}\n지금 나서면 어떤지 보기: ${link}`)}`, `URL:${link}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${text(say)}`, `TRIGGER:-PT${EARLY}M`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
  }
  function saveCal() {
    const c = calAt();
    if (!c) return;
    const a = document.createElement('a'), day = new Date();
    a.href = URL.createObjectURL(new Blob([calFile(c)], { type: 'text/calendar;charset=utf-8' }));
    if (!/iP(hone|od|ad)/.test(navigator.userAgent)) a.download = 'joleugi-jeone.ics'; // 아이폰은 받지 않고 바로 열어야 캘린더가 뜬다
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    day.setDate(day.getDate() + c.day);
    remember(day);
    $('calp').textContent = SAY.cal;
  }
  // 돌아올 때 칸은 가는 길을 다 본 뒤에 나온다. 돌아오는 길을 볼 때는 되돌아가는 단추라 결론 바로 밑에 둔다
  function showHome() {
    (home ? document.querySelector('.road') : $('later')).append($('back'), $('cal'));
    document.documentElement.toggleAttribute('data-home', home);
    document.querySelector('label[for="from"]').textContent = home ? '목적지' : '출발지';
    $('tolabel').textContent = home ? '출발지' : '목적지';
  }
  const setDep = (t) => { $('dep').value = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
  // now: 이미 여행지에 있어 지금 나선다. 아니면 졸리지 않게 나설 시각으로 맞춘다.
  function goHome(now) {
    const { by, best } = leave(), w = wakeMin();
    before = now ? null : { dep: $('dep').value, wake, wakeDay };
    homeFrom = now ? depMin() : arriveMin() + STAY;
    // 짐작한 기상 시각은 출발 시각을 따라 바뀌므로, 가는 길에서 본 대로 붙잡아 둔다
    wake = (w + 1440) % 1440; if (w < 0) wakeDay = -1;
    if (!now && (by ?? best) !== null) setDep(by ?? best);
    home = true; cameFrom = null;
    showHome(); look('ride'); pickRoute(0);
  }
  // 가는 길로 되돌린다. 그리는 것은 부른 쪽에서 한다.
  function goAway() {
    if (!home) return;
    home = false;
    if (before) { $('dep').value = before.dep; if (!before.kept) ({ wake, wakeDay } = before); }
    before = null;
    showHome();
  }

  // ---- 지난번에 고른 값 ----
  // 출발 도시, 여행지, 수면 시간, 본 AI 답의 주를 이 브라우저에 남긴다. 카카오맵을 열고 떠난 날에는 도착할 시각과 일어난 시각도 남겨,
  // 그날 도착한 뒤에 다시 열면 돌아오는 길을 먼저 보여 준다. 내 위치는 남기지 않는다.
  const KEEP = 'joleugi-jeone';
  let trip = null, seenWeek = null;
  function keep() { try { localStorage.setItem(KEEP, JSON.stringify({ from: lastFrom, to: $('to').value, sleep, trip, week: said ? said.week : seenWeek })); } catch (e) { /* 저장을 막아 둔 브라우저 */ } }
  function remember(day) {
    trip = { day: day.toDateString(), from: lastFrom, to: $('to').value, arrive: home ? homeFrom - STAY : arriveMin(), wake: wakeMin() };
    keep();
  }
  function leaveNow() { if (!home && !noGo() && $('from').value !== 'here') remember(new Date()); }
  function kept() {
    try {
      const k = JSON.parse(localStorage.getItem(KEEP));
      return k && data.origins[k.from] && Number.isInteger(k.sleep) && k.sleep >= 0 ? { ...k, sleep: Math.min(FULL, k.sleep) } : null;
    } catch (e) { return null; }
  }

  // ---- 내 위치에서 출발 ----
  let here = null, rests = null, job = 0, lastFrom = 'seoul', stale = false; // stale: 수면 시간이 지난번에 고른 값이다
  const NOTE = '내 위치는 약 100m 단위로 뭉뚱그려 길찾기 서버(OSRM)에 보내고, 이 앱에는 저장하지 않아요.';
  function note(text, bad) { const n = $('note'); n.hidden = !text; n.textContent = text || ''; n.classList.toggle('bad', !!bad); }
  function busy(on, text) {
    document.querySelectorAll('.road, .show, .near, #go, #mate').forEach((e) => { e.inert = on; });
    document.documentElement.toggleAttribute('data-busy', on);
    if (on) tell(text);
  }
  const locate = () => new Promise((ok, no) => {
    if (!navigator.geolocation) { no(fail('이 브라우저에서는 위치를 쓸 수 없어요.')); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => ok([+p.coords.longitude.toFixed(3), +p.coords.latitude.toFixed(3)]),
      (e) => no(fail(e.code === 1 ? SAY.denied : SAY.noPlace)),
      { timeout: 15000, maximumAge: 60000 });
  });
  async function getRests() {
    if (rests) return;
    // 눈 붙일 곳 목록이 없어도 길은 보여 준다
    try { rests = (await getJson('data/rests.json', 10000, '')).map(([n, x, y, on, hw]) => ({ n, p: [x, y], on, hw })); } catch (e) { rests = null; }
  }
  // 졸음 지도에 그릴 길. 가까운 곳부터 FAN곳씩 묶어 묻고, 받는 대로 지도에 더한다. 길찾기 서버에는 1초에 한 번보다 드물게 묻는다.
  const FAN = 16;
  const fromHere = (p) => data.places[p].jeju === here.jeju && Engine.dist(here.at, data.places[p].at) > 3000;
  async function askMap() {
    const spot = here;
    if (!spot || spot.asking || spot.done) return;
    const again = spot.bad;
    spot.asking = true; spot.bad = false;
    const far = (p) => Engine.dist(spot.at, data.places[p].at), todo = Object.keys(said.places).filter((p) => fromHere(p) && !(p in spot.map)).sort((p, q) => far(p) - far(q));
    const tell = () => { if (here === spot && $('from').value === 'here') drawReach(); };
    if (again) tell();
    try {
      await getRests();
      while (todo.length) {
        const ids = todo.splice(0, FAN), url = Engine.fanUrl(spot.at, ids.map((p) => data.places[p].at));
        // 공개 서버가 가끔 답을 멈춰, 붐빈다고 한 때가 아니면 한 번은 다시 묻는다
        const got = Engine.fan(await osrm(url, SAY.noRoute, 8000).catch((e) => { if (e.say === SAY.crowded || $('from').value !== 'here') throw e; return osrm(url, SAY.noRoute, 16000); }), ids.length);
        for (let i = 0; i < ids.length; i++) {
          const a = got[i] && Engine.analyze(got[i], rests || []);
          if (a) delete a.debug;
          spot.map[ids[i]] = a;
          await new Promise((ok) => setTimeout(ok)); // 화면이 멈추지 않게 나눠서 한다
        }
        if ($('from').value !== 'here') return;
        if (todo.length) tell();
      }
      spot.done = true;
    } catch (e) { spot.bad = true; } finally { spot.asking = false; }
    tell();
  }
  let lane = Promise.resolve(), sent = 0;
  function osrm(url, text, ms = 20000) { // 앞의 물음이 끝난 뒤에, 그리고 앞의 물음에서 1.1초가 지난 뒤에 묻는다
    const p = lane.then(() => new Promise((ok) => setTimeout(ok, Math.max(0, sent + 1100 - Date.now())))).then(() => { sent = Date.now(); return getJson(url, ms, text); });
    lane = p.catch(() => {});
    return p;
  }
  async function routeHere(to) {
    if (here.routes[to]) return;
    const spot = here, j = await osrm(Engine.osrmUrl(spot.at, data.places[to].at), SAY.noRoute);
    if (!j.routes || !j.routes.length || j.waypoints[0].distance > 3000) throw fail(SAY.noRoad);
    await getRests();
    spot.routes[to] = j.routes.slice(0, 2).map((r) => { const a = Engine.analyze(r, rests || []); delete a.debug; return a; });
  }
  async function choose(relocate) {
    if (!relocate) chosen = true;
    const id = ++job, from = $('from').value;
    if (from === 'here') goAway();
    else {
      lastFrom = from;
      if (relocate) fillTo();
      if (home && !backOf($('to').value)) {
        busy(true, '돌아오는 길을 불러오고 있어요.');
        try { await loadBack(); } catch (e) { /* 아래에서 가는 길로 되돌린다 */ }
        if (id !== job) return;
        if (!backOf($('to').value)) goAway();
      }
      busy(false); note(''); pickRoute(0); keep();
      return;
    }
    note(NOTE);
    try {
      if (relocate || !here) {
        const was = here;
        here = null;
        busy(true, '지금 있는 곳을 찾고 있어요.');
        const at = await locate();
        if (id !== job) return;
        if (at[0] < 124.5 || at[0] > 131 || at[1] < 33 || at[1] > 38.7) throw fail('한국 안에서만 쓸 수 있어요. 도시를 골라 주세요.');
        here = was && `${was.at}` === `${at}` ? was : { at, jeju: at[1] < 33.7 ? 1 : 0, routes: {}, map: {} }; // map: 졸음 지도에 그릴 길
        fillTo();
      }
      busy(true, '지금 있는 곳에서 가는 길을 계산하고 있어요.');
      await routeHere($('to').value);
      if (id !== job) return;
      busy(false);
      pickRoute(0);
      keep();
      await new Promise((ok) => setTimeout(ok, 1200)); // 길찾기 서버에는 천천히 묻는다
      if (id !== job) return;
      await askBack();
      if (id === job) askMates(id);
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
    if (wreck >= 0) halt();
    if (auto) { stops.clear(); planned().forEach((m) => stops.add(m)); }
    const l = lines(), h = hard(l), short = falls(h);
    const early = Math.round(debt(sleep) / 5) * 5;
    $('sleepmsg').hidden = sleep === FULL;
    $('sleepmsg').classList.toggle('warn', sleep < TOO_LITTLE || (sleep === TOO_LITTLE && !short)); // 5시간도 4시간과 크게 다르지 않아(Stutts 2003) 빨갛게 알린다
    $('sleepmsg').textContent = sleep < TOO_LITTLE ? `${sleep ? `${sleep}시간만` : '못'} 잤다면 다른 사람이 운전하거나, 자고 나서 출발하세요.`
      : sleep === TOO_LITTLE ? `${short ? '' : '되도록 더 자고 출발하세요. '}${sleep}시간 잤다면 출발할 때 이미 ${dur(early)}쯤 달린 만큼 졸려요.`
      : `${sleep}시간 잤다면 출발할 때 이미 ${dur(early)}쯤 달린 만큼 졸려요.`;
    if (auto && stops.size && sleep < FULL) $('sleepmsg').textContent += ` ${sleep === TOO_LITTLE ? '그래도 가야 할 때를 위해' : '그래서'} 눈 붙일 곳을 ${stops.size}곳 담아 두었어요.`;
    // 짐작한 시각일 수 있으므로 몇 시에 일어났다고 본 것인지 늘 말한다
    showWake();
    const up = upAt(), woke = `${wakeMin() < 0 ? '어제 ' : ''}${hm(wakeMin())}에 일어났다면`;
    $('wakemsg').hidden = sleep < TOO_LITTLE || up + route.min <= LONG_UP;
    $('wakemsg').classList.toggle('warn', upTooLong() || (up >= LONG_UP && !short));
    $('wakemsg').textContent = up >= TOO_LONG ? `${woke} 출발할 때 벌써 ${Math.floor(up / 60)}시간째 깨어 있어요.`
      : upTooLong() ? `${woke} 가는 길에 20시간 넘게 깨어 있게 돼요.`
      : up >= LONG_UP ? `${short ? '' : '되도록 자고 출발하세요. '}${woke} 출발할 때 벌써 ${Math.floor(up / 60)}시간째 깨어 있어 졸리고, 눈을 붙여도 졸음이 잠깐 줄 뿐이에요.`
      : `${woke} ${hm(wakeMin() + LONG_UP)}부터 깨어 있은 지 16시간이 넘어 더 졸려요.`;
    $('whendep').textContent = hm(depMin()); $('whenday').textContent = wakeMin() < 0 ? '어제 기상' : '기상'; $('whenwake').textContent = hm(wakeMin()); $('whensleep').textContent = $('sleep').selectedOptions[0].text;
    $('whenlast').textContent = stale ? '지난번 수면' : '수면'; document.querySelector('label[for="sleep"]').textContent = stale ? '지난번 수면 시간' : '수면 시간';
    $('tobtn').textContent = $('to').selectedOptions[0].text;
    $('tobtn').classList.toggle('long', $('tobtn').textContent.length > 5);
    drawSummary(l, h); drawPicked(); drawBack(); drawMate(); drawCompare(); drawScene(l, h); drawRests(h); drawAI(); drawReach(); feed();
    if (run) { doom = findDoom(); moveCar(); }
  }
  // ---- 졸음 지도 (reach.js): 첫 화면 아래. 위에서 고른 시각과 수면 시간을 그대로 쓴다 ----
  let reach = null;
  const newcomers = () => Engine.newcomers(said, data);
  function drawReach() {
    if (!$('reach')) return;
    $('reach').hidden = home || !said; // 돌아오는 길에서는 쓸 일이 없다
    if ($('reach').hidden) return;
    const getLines = (city) => (lineFiles[city] ??= getJson(`data/lines-${city}.json`, 15000, '')).catch((e) => { delete lineFiles[city]; throw e; });
    const getLand = () => getJson('data/relief.json', 15000, '');
    reach ??= Reach({ data, said, news: newcomers(), points, dur, load: { lines: getLines, land: getLand, soon: () => getLines(lastFrom).catch(() => {}) },
      go: (to) => { cameFrom = null; if ($('from').value === 'here') $('to').value = to; else if (!open(to, lastFrom)) return; choose(false); goTop('trip'); $('tobtn').focus({ preventScroll: true }); } });
    const own = $('from').value === 'here' && here;
    reach.draw({ from: own ? `${own.at}` : lastFrom, name: own ? '내 위치' : data.origins[lastFrom], jeju: own ? !!own.jeju : lastFrom === 'jeju',
      road: (p) => (own ? own.map[p] : (data.routes[`${lastFrom}-${p}`] || [])[0]), own: own && { at: own.at, ask: askMap, wait: !own.done && !own.bad, bad: !!own.bad }, dep: depMin(), up: upAt(), sleep, when: oclock(depMin()), no: sleep < TOO_LITTLE || upAt() >= TOO_LONG });
  }
  function pickRoute(i) {
    route = current()[i]; stops.clear(); auto = true; showAll = false; aside = null;
    $('pos').max = route.min - 1; cur = 0; halt();
    render();
    if (!home && $('from').value !== 'here') askBack();
    if (used) setLink();
  }

  // ---- 공유할 주소: 고른 출발지와 목적지를 주소에 적어, 받은 사람도 같은 길을 보게 한다 ----
  // 공유 그림은 주소마다 정해져 있다. 그래서 질문 페이지에서 다른 질문의 목적지를 고르면 주소와 글을 그 질문 페이지로 바꾸고,
  // 첫 페이지에서 고르면 화면과 주소창은 그대로 두고 공유 단추가 보내는 주소(canonical)만 그 질문 페이지로 적는다.
  let used = false, chosen = false, shown = location.pathname;
  function setLink() {
    if (!route) return;
    const from = $('from').value, to = $('to').value, ai = said && said.places[to];
    const ask = ai && !$('picks')?.querySelector(`a[data-to="${to}"]`) && document.querySelector(`#asks a[data-ask="${ai.slug}"]`);
    const other = $('picks') && ask, url = new URL(other ? other.href : shown, location.href), send = new URL(ask && (other || chosen) ? ask.href : url);
    url.search = send.search = new URLSearchParams({ to, ...(from !== 'here' && { from }), ...(home && { back: 1 }) }); // 내 위치는 적지 않는다
    history.replaceState({ own: true }, '', url);
    const link = document.querySelector('link[rel="canonical"]'); // 휴대폰의 공유 단추는 이 주소를 보낸다
    if (link) link.href = send.href;
    if (other) turnTo(url.pathname);
  }
  async function turnTo(path) {
    try {
      const r = await fetch(path);
      if (!r.ok || location.pathname !== path) return;
      const page = new DOMParser().parseFromString(await r.text(), 'text/html');
      if (location.pathname !== path) return;
      const parts = ['header', '#fact', '#fact + .src', '#picks', '#asks'].map((q) => [document.querySelector(q), page.querySelector(q)]);
      for (const [a, b] of parts) a.replaceWith(document.adoptNode(b));
      document.title = page.title;
      shown = path;
    } catch (e) { /* 못 받으면 글은 그대로 두고 주소만 바뀐다 */ }
  }
  // 열기만 했을 때는 주소를 건드리지 않는다
  for (const k of ['pointerdown', 'click', 'change']) addEventListener(k, () => { if (!used) { used = true; setLink(); } }, { capture: true, once: true });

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
      ? fromHere(p)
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

  // ---- 여행지 고르기 창: AI에게 물은 질문별로 묶고, 지금 고른 시각과 수면 시간으로 계산해 졸음 짧은 목적지부터 ----
  function pickList(g) {
    const now = $('to').value;
    const rows = [...g.children].map((o) => {
      const r = (routesOf(o.value) || [])[0], s = r && sleep >= TOO_LITTLE ? strain(r) : null;
      return { id: o.value, name: o.text, r, s, all: s || 0, ai: said && said.places[o.value] };
    });
    const known = rows.every((x) => x.s !== null), max = Math.max(1, ...rows.map((x) => x.all)), ai = rows[0].ai;
    // 내 위치에서 출발하면 아직 계산하지 않은 길이 있어, 가까운 곳부터 직선거리로 보여 준다
    const near = !known && $('from').value === 'here' && here;
    if (near) for (const x of rows) x.km = Math.round(Engine.dist(here.at, data.places[x.id].at) / 1000);
    rows.sort((a, b) => (known ? a.all - b.all || a.r.min - b.r.min : near ? a.km - b.km : 0));
    $('pickai').hidden = !ai;
    if (ai) { $('pickai').href = `https://www.genrank.com/ko-kr/q/${ai.slug}`; $('pickai').textContent = `GenRank.com “${ai.title}”`; }
    $('pickhow').textContent = known ? `${ai ? '에서 추천한 곳. ' : ''}눈 붙이지 않고 갈 때 졸음이 짧은 순서예요.` : `${ai ? '에서 추천한 곳. ' : ''}${near ? '가까운 곳부터예요.' : ''}`;
    $('picklist').replaceChildren(...rows.map((x) => {
      const li = document.createElement('li'), b = document.createElement('button');
      const put = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; e.textContent = text; b.append(e); return e; };
      b.type = 'button';
      if (x.id === now) b.setAttribute('aria-current', 'true');
      put('b', '', x.name);
      if (x.s !== null) {
        put('span', 'care', x.s ? `졸음 ${dur(x.s)}` : '졸음 없음');
        const bar = known && put('span', 'bar', '');
        if (bar && x.s) { const i = document.createElement('i'); i.className = 'drive'; i.style.width = `${(100 * x.s) / max}%`; bar.append(i); }
      }
      put('small', '', [near ? `직선거리 ${x.km}km` : x.r && dur(x.r.min), x.ai && `AI 답 ${x.ai.total}편 중 ${x.ai.n}편 추천`, x.ai && (said.fresh || []).includes(x.id) && '이번 주 새로 추천'].filter(Boolean).join(', '));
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

  // 손가락으로 누른 뒤에는 키보드용 노란 테두리를 숨긴다(아이폰은 코드로 옮긴 초점에도 테두리를 그린다)
  addEventListener('pointerdown', (e) => document.documentElement.toggleAttribute('data-touch', e.pointerType === 'touch'), true);
  addEventListener('keydown', () => document.documentElement.removeAttribute('data-touch'), true);

  async function start() {
    const now = new Date();
    // 늦으면 늦다고 말하고, 받지 못하면 그 자리에서 다시 받게 한다
    const fell = (on) => { $('retry').hidden = !on; $('retry').textContent = on ? '다시 불러오기' : ''; $('trip').inert = on; document.documentElement.toggleAttribute('data-fail', on); }; // 받지 못하면 빈 칸들은 숨긴다
    // 받는 동안에는 HTML에 미리 적어 둔 결과(tools/pages.js 의 first)를 그대로 보여 준다. 늦거나 다시 받을 때만 지운다
    const wait = () => { $('answer').textContent = '길을 살펴보고 있어요'; $('sumdrive').textContent = $('sumend').textContent = ''; };
    if (!$('retry').hidden) wait();
    fell(false);
    $('why').hidden = true;
    const slow = setTimeout(() => { wait(); tell(SAY.slow); }, 4000);
    try { data = await getJson('data/routes.json', 30000, SAY.retry); } catch (e) {
      clearTimeout(slow);
      $('answer').textContent = SAY.routes;
      tell(e.say);
      fell(true);
      $('retry').onclick = start;
      return;
    }
    try { said = await getJson('data/genrank.json', 8000, ''); } catch (e) { said = null; }
    clearTimeout(slow);
    $('dep').value = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    $('aire').onclick = askAgain;
    const old = kept();
    if (old) { lastFrom = old.from; sleep = old.sleep; stale = true; trip = old.trip || null; seenWeek = old.week || null; }
    $('sleep').replaceChildren(...Array.from({ length: FULL + 1 }, (_, h) => new Option(`${h}시간${h === FULL ? ' 이상' : ''}`, h, h === sleep, h === sleep)));
    $('from').replaceChildren(new Option('내 위치', 'here'), ...Object.entries(data.origins).map(([k, v]) => new Option(v, k)));
    $('from').value = lastFrom;
    fillTo();
    const ask = new URLSearchParams(location.search);
    // 질문 페이지(#picks)는 그 질문의 여행지를, 첫 화면은 지난번에 고른 여행지를 연다
    open(ask.get('to'), ask.get('from')) || (old && !$('picks') && open(old.to)) || open(document.documentElement.dataset.to) || open('jirisan');
    chosen = $('to').value !== document.documentElement.dataset.to; // 받은 링크나 지난번에 고른 목적지
    document.addEventListener('click', (e) => {
      const a = e.target.closest('#picks a[data-to]');
      if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      cameFrom = null;
      goAway(); // 목록은 가는 길로 계산한 것이다
      if (!open(a.dataset.to, a.dataset.from)) return;
      if (!ownTime) $('dep').value = '10:00'; // 목록은 오전 10시 출발로 계산한 값이다. 시각을 고르지 않았으면 같은 조건으로 보여 준다
      choose(false);
      goTop('trip');
      $('tobtn').focus({ preventScroll: true });
    });
    $('from').onchange = () => { cameFrom = null; choose(true); };
    $('to').onchange = () => { cameFrom = null; choose(false); };
    let ownTime = sleep !== FULL;
    for (const id of ['dep', 'wakeday', 'wake', 'sleep']) $(id).addEventListener('change', () => { ownTime = true; });
    $('dep').onchange = () => { if (!document.documentElement.hasAttribute('data-busy')) render(); };
    for (const id of ['wakeday', 'wake']) $(id).addEventListener('change', () => { if (before) before.kept = true; }); // 돌아오는 길에서 고친 기상 시각은 그대로 둔다
    $('back').onclick = () => {
      if (home) { goAway(); pickRoute(0); goTop('trip'); $('back').focus({ preventScroll: true }); }
      else if (backOf($('to').value)) { goHome(false); goTop('trip'); $('back').focus({ preventScroll: true }); }
      else { $('backp').textContent = '다시 불러오고 있어요'; askBack(); }
    };
    $('cal').onclick = saveCal;
    // 좁은 화면에서는 시각과 수면 시간을 한 줄로 접어 둔다(layout.css)
    $('when').onclick = () => $('when').setAttribute('aria-expanded', $('trip').classList.toggle('open'));
    $('golink').addEventListener('click', leaveNow);
    // 지도에서 수면 시간을 바꾸면 위의 칸도 함께 바뀐다. 위쪽 길이가 달라져도 누른 자리는 그대로 둔다
    if ($('reachsleep')) $('reachsleep').onclick = (e) => {
      const b = e.target.closest('button'), y = b && b.getBoundingClientRect().top;
      if (!b || +b.value === sleep) return;
      $('sleep').value = b.value; $('sleep').dispatchEvent(new Event('change'));
      scrollBy({ top: b.getBoundingClientRect().top - y, behavior: 'instant' });
    };
    $('wakeday').onchange = () => { wakeDay = +$('wakeday').value; if (!document.documentElement.hasAttribute('data-busy')) render(); };
    $('wake').onchange = () => {
      const [h, m] = $('wake').value.split(':').map(Number);
      wake = $('wake').value ? h * 60 + m : null; // 지우면 다시 짐작한다
      if (!document.documentElement.hasAttribute('data-busy')) render();
    };
   $('tobtn').onclick = openPick;
    $('pickx').onclick = () => $('pick').close();
    $('pick').onclick = (e) => { if (e.target === $('pick')) $('pick').close(); }; // 창 바깥을 누르면 닫는다
    narrow.onchange = render;
    $('more').onclick = () => { showAll = !showAll; render(); };
    $('pos').oninput = () => { if (!run) caught = false; seek(+$('pos').value); if (caught) $('pos').value = Math.round(cur); };
    $('play').onclick = play;
    $('withnap').onclick = () => compare(true);
    $('nonap').onclick = () => compare(false);
    $('crashbtn').onclick = () => compare(true);
    for (const k of ['ride', 'map']) $(`v-${k}`).onclick = () => { if (wreck >= 0) halt(); look(k); moveCar(); };
    $('sleep').onchange = () => { sleep = +$('sleep').value; stale = false; keep(); if ($('from').value !== 'here') note(''); if (!document.documentElement.hasAttribute('data-busy')) render(); };
    let downX = 0;
    const drag = (e) => {
      const press = e.type === 'pointerdown';
      if (press) { caught = false; downX = e.clientX; $('scene').setPointerCapture(e.pointerId); }
      else if (!(e.buttons & 1) || Math.abs(e.clientX - downX) < 5) return;
      const box = $('scene').getBoundingClientRect(), x = ((e.clientX - box.left) / box.width) * W;
      let m = Math.round(((x - L) / (W - 2 * L)) * (route.min - 1));
      // 점을 누르면 그 눈 붙일 곳에 딱 맞춘다
      const px = (r) => (Math.abs(X(r[0]) - x) * box.width) / W;
      const hit = press && [...route.rests].sort((a, b) => px(a) - px(b))[0];
      if (hit && px(hit) <= 12) m = hit[0];
      seek(m);
    };
    $('scene').addEventListener('pointerdown', drag);
    $('scene').addEventListener('pointermove', drag);
    pickRoute(0);
    if (old) {
      // 지난번에 본 뒤로 새 주의 답이 나왔으면 새 목적지가 있다고 알린다
      const news = said && seenWeek && seenWeek !== said.week ? $('reach') && newcomers() : null;
      if (news && news.count) note(news.fresh ? `이번 주에 새 목적지가 ${news.count}곳 나왔어요.` : `지난주보다 추천이 는 목적지가 ${news.count}곳 있어요.`);
      if (said && !$('picks')) try { localStorage.setItem(KEEP, JSON.stringify({ ...old, week: said.week })); } catch (e) { /* 저장을 막아 둔 브라우저 */ }
    }
    // 캘린더 알림(?back=1)으로 열었거나, 오늘 떠나서 도착할 시각이 지났으면 집으로 가는 길을 먼저 보여 준다
    const from = $('from').value, to = $('to').value, rung = ask.get('back') === '1' && ask.get('to') === to;
    const gone = trip && trip.day === now.toDateString() && from === trip.from && to === trip.to;
    if (rung || (gone && depMin() >= trip.arrive && (!ask.get('to') || history.state) && !$('picks'))) {
      askBack().then(() => {
        if (home || !backOf(to) || $('to').value !== to || $('from').value !== from) return;
        if (gone) { wake = (trip.wake + 1440) % 1440; wakeDay = trip.wake < 0 ? -1 : null; }
        goHome(true);
        note(`${rung ? `${placeName()}에서 돌아오는 길이에요.` : `${placeName()}에 잘 도착했나요?`} 지금 나서면 어떤지 보여 드려요.`);
      });
    }
    openStage();
    new ResizeObserver(() => { if (route && Math.abs($('scene').clientWidth - W) > 1) drawScene(view.l, view.h); }).observe($('scene'));
  }
  start();
})();
