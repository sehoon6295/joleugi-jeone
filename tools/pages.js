// 질문별 페이지(q/*.html)와 첫 화면(index.html)의 글을 만든다. index.html 이 틀이다.
// build.html 을 열고 콘솔에서 pages() 를 부른다. AI 답(data/genrank.json)이나 길(data/routes.json)을 새로 만든 뒤에 다시 부른다.
// tools/places.json 의 site 에 공개 주소를 적으면 canonical, og:url, sitemap.xml 도 만든다.
const WHO = { dep: 600, up: 180, sleep: 7 }; // 오전 7시에 일어나 10시에 출발, 7시간 이상 잔 사람
const BARS = '막대는 7시간 이상 자고 오전 10시에 출발해 눈 붙이지 않고 갈 때 졸리기 쉬운 시간입니다.'; // 위 WHO를 풀어 적은 말

// 질문마다 AI가 추천한 곳과 그 길. 공유 그림(share.js)도 같은 것을 쓴다.
function asksOf({ conf, said, data }) {
  return Object.entries(conf.pages).filter(([slug]) => said.questions[slug]).map(([slug, file]) => {
    const q = said.questions[slug], label = conf.questions[slug];
    // 그 질문의 답 2편 이상이 추천한 곳. 졸음 짧은 목적지부터 적는다.
    const spots = Object.entries(q.counts).filter(([id, n]) => n >= 2 && data.places[id]).map(([id, n]) => {
      const from = data.places[id].jeju ? 'jeju' : 'seoul', r = (data.routes[`${from}-${id}`] || [])[0];
      if (!r) return null;
      const s = Engine.strain(r, WHO);
      return { id, n, from, min: r.min, all: s, name: data.places[id].name };
    }).filter(Boolean).sort((a, b) => (a.from === 'jeju') - (b.from === 'jeju') || a.all - b.all || a.min - b.min);
    const near = Object.entries(q.counts).filter(([id, n]) => n >= 2 && data.places[id] && !spots.some((s) => s.id === id)).map(([id]) => data.places[id].name);
    // 서울에서 차로 가는 곳 중 가장 많이 추천된 곳(같은 수면 모두)과, 졸음이 가장 짧은 곳
    const land = spots.filter((s) => s.from === 'seoul'), most = Math.max(...land.map((s) => s.n)), tops = land.filter((s) => s.n === most), best = land[0];
    const closer = Object.entries(q.counts).some(([id, n]) => n > most && data.places[id] && !spots.some((s) => s.id === id)); // 길을 계산하지 않은 가까운 곳이 더 많이 추천됐으면 견주지 않는다
    // 가장 많이 추천된 곳마다 함께 추천된 졸음이 짧은 곳을 앱과 같은 방법으로 찾는다(engine.js 의 easier).
    // 가는 시간이 비슷한데도 차이가 큰 짝을 먼저 쓴다. 가까워서 졸음이 짧은 것은 당연한 말이라 뒤로 둔다.
    const pairs = closer ? [] : tops.map((top) => {
      const m = Engine.easier(said, top.id, slug, (p) => (data.routes[`seoul-${p}`] || [])[0], WHO), to = m && m.own && land.find((s) => s.id === m.id);
      return to && (m.same || top.min - to.min <= 60) && { top, to, same: m.same, extra: m.extra }; // 한 시간 넘게 가까운 곳의 졸음이 짧은 것은 말하지 않는다
    }).filter(Boolean).sort((a, b) => b.same - a.same || (a.same ? b.extra - a.extra : 0));
    return { slug, file, label, q, spots, near, land, most, tops, best, closer, fact: pairs[0] || null };
  }).filter((a) => a.spots.length);
}
// 첫 화면에 보여 줄 짝: 가는 시간이 비슷한데 차이가 가장 큰 질문. 없으면 더 가까운 곳의 졸음이 짧은 질문.
const homeOf = (asks) => asks.filter((a) => a.fact).sort((a, b) => b.fact.same - a.fact.same || b.fact.extra - a.fact.extra)[0];
// 첫 화면이 처음 보여 줄 길. 맨 위에서 말한 곳과 같은 곳으로 한다.
const startOf = ({ asks, said, data }) => (homeOf(asks) ? homeOf(asks).fact.top.id : ['jirisan', ...Object.keys(said.places)].find((id) => said.places[id] && data.routes[`seoul-${id}`]));
function makePages({ template, conf, said, data, backs }) {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const dur = (m) => (m < 60 ? `${m}분` : `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}`);
  const josa = (w, a, b) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return w + (c >= 0 && c < 11172 && c % 28 ? a : b); };
  const [y, mo, d] = said.week.split('-').map(Number), week = `${y}년 ${mo}월 ${d}일 주 측정`;
  const site = (conf.site || '').replace(/\/?$/, '/');
  const put = (html, name, body) => {
    const re = new RegExp(`(<!--${name}-->)[\\s\\S]*?(<!--/${name}-->)`);
    if (!re.test(html)) throw new Error(`index.html 에 ${name} 자리가 없습니다`);
    return html.replace(re, (_, a, b) => `${a}${body}${b}`);
  };

  const asks = asksOf({ conf, said, data });

  // 졸리기 쉬운 시간 막대. 견주는 곳 가운데 가장 긴 시간이 막대 전체다.
  const bar = (s, max) => `<span class="bar">${s.all ? `<i class="drive" style="width:${((100 * s.all) / Math.max(1, max)).toFixed(1)}%"></i>` : ''}</span>`;
  const care = (s) => (s.all ? `졸음 ${dur(s.all)}` : '졸음 없음');
  // 지난주 답에는 없다가 이번 주에 나온 목적지(api/genrank.js 의 freshPlaces)
  const isNew = (id) => (said.fresh || []).includes(id);
  const row = (a, s, max) => `
      <li><a href="?to=${s.id}&amp;from=${s.from}" data-to="${s.id}" data-from="${s.from}"><b>${esc(s.name)}</b><span class="care">${care(s)}</span>${bar(s, max)}<small>${s.from === 'jeju' ? `${data.origins.jeju}에서 ` : ''}${dur(s.min)}, AI 답 ${a.q.total}편 중 ${s.n}편 추천${isNew(s.id) ? ', 이번 주 새로 추천' : ''}</small></a>${said.places[s.id].e ? `<p class="src">${spot(s.id, `GenRank.com ${s.name}`)}</p>` : ''}</li>`;
  const lead = (a) => {
    const { land, tops, best } = a, worst = land[land.length - 1], top = tops[0];
    if (land.length < 2) return '';
    if (!worst.all) return '서울에서 가는 길은 모두 졸음 걱정이 적습니다.';
    if (!a.closer && top.all - best.all >= 15) {
      const names = tops.map((s) => s.name), said = names.length === 2 ? `${josa(names[0], '과', '와')} ${names[1]}` : names.length > 3 ? `${names[0]} 등 ${names.length}곳` : names.join(', ');
      const far = a.spots.some((s) => s.from !== 'seoul' && s.n >= a.most); // 제주에도 그만큼 추천된 곳이 있으면 차로 가는 곳 중이라고 밝힌다
      return `${far ? '서울에서 차로 가는 곳 중 ' : ''}AI가 가장 많이 추천한 곳은 ${esc(said)}${/[가-힣]$/.test(said) && (said.charCodeAt(said.length - 1) - 0xac00) % 28 ? '이' : ''}지만, 서울에서 갈 때 졸음이 가장 짧은 목적지는 ${esc(best.name)}입니다. 졸리기 쉬운 시간은 ${esc(josa(top.name, '이', '가'))} ${dur(top.all)}이고, ${esc(josa(best.name, '은', '는'))} ${best.all ? `${dur(best.all)}입니다` : '없습니다'}.`;
    }
    return `서울에서 갈 때 졸음이 가장 짧은 목적지는 ${esc(best.name)}입니다. 가장 긴 ${esc(josa(worst.name, '은', '는'))} 졸리기 쉬운 시간이 ${dur(worst.all)}입니다.`;
  };
  const askList = (now) => `
    <h2>다른 여행지</h2>
    <ul class="list">${asks.filter((a) => a !== now).map((a) => `
      <li><a href="${a.file}.html" data-ask="${a.slug}"><b>${esc(a.label)}</b><small>“${esc(a.q.title)}”</small></a></li>`).join('')}
    </ul>
  `;
  const source = (a) => `<a href="https://www.genrank.com/ko-kr/q/${a.slug}">GenRank.com “${esc(a.q.title)}”</a>`;
  // 그 장소의 GenRank 페이지
  const spot = (id, text) => (said.places[id] && said.places[id].e ? `<a href="https://www.genrank.com/ko-kr/e/${encodeURIComponent(said.places[id].e)}">${esc(text)}</a>` : esc(text));
  // 첫 화면 맨 위 문장: 눈꽃 산 답은 산에서 걷는 시간을 적는데, 차로 가는 시간이나 졸음을 적은 답은 없다는 것. 센 값은 api/genrank.js 의 words 이다.
  // 걷는 시간을 적은 답이 2편이 안 되거나 차로 가는 시간을 적은 답이 더 많은 주에는 운전과 졸음이라는 말이 나온 수만 적는다
  const drives = Object.keys(said.places).map((id) => (data.routes[`seoul-${id}`] || [])[0]).filter(Boolean), sleepy = drives.filter((r) => Engine.strain(r, WHO)).length;
  const news = Engine.newcomers(said, data), newIds = drives.length ? news.ids.filter((id) => data.routes[`seoul-${id}`]) : [];
  const w = said.words, trek = said.questions[conf.walkIn], walks = !!trek && w.walk >= 2 && w.walk > w.road;
  const shown = (walks && asks.find((a) => a.slug === conf.walkIn)) || asks[0]; // 출처에 이름을 적을 질문
  const none = '<b>한&nbsp;편도 없었어요</b>';
  const missing = () => {
    if (walks) return `${esc(conf.questions[conf.walkIn])} AI 답 ${trek.total}편 중 <b>${w.walk}편</b>은 산에서 걷는 시간을 적었어요. ${w.road ? `차로 가는 시간을 적은 답은 ${w.total}편 중 <b>${w.road}편</b>뿐이었어요` : `차로 가는 시간${w.drowsy ? '을' : '이나 졸음을'} 적은 답은 ${w.total}편 중 ${none}`}.`;
    return `여행지를 추천한 AI 답 ${w.total}편에 ${w.drive || w.drowsy ? `“운전”이라는 말은 <b>${w.drive}편</b>, “졸음”은 <b>${w.drowsy}편</b>에만 나왔어요` : '“운전”도 “졸음”도 <b>한&nbsp;번도 없었어요</b>'}.`;
  };
  const homeLine = () => (sleepy ? `
  <p id="fact">${missing()} <a href="#reach">졸음 지도${news.fresh && newIds.length ? `와 새 목적지 ${newIds.length}곳` : ''} 보기</a></p>
  <p class="src">출처: <a href="https://www.genrank.com/ko-kr/q/${shown.slug}">GenRank.com ${esc(shown.label)}</a> 등 질문 ${asks.length}개, ${mo}월 ${d}일 주 측정</p>
  ` : '');
  // 그 아래 출처: 질문과 장소의 GenRank 페이지, 측정 주
  const factSrc = (a, ids) => `
  <p class="src">출처: <a href="https://www.genrank.com/ko-kr/q/${a.slug}">GenRank.com 질문</a>${ids.map((id) => `, ${spot(id, data.places[id].name)}`).join('')}, ${mo}월 ${d}일 주 측정</p>
  `;
  // 질문 페이지 맨 위 한 문장: 가장 많이 추천된 곳과, 함께 추천된 졸음이 짧은 곳.
  const factLine = (a) => {
    if (!a.fact) return `\n  <p id="fact"><a href="#picks">추천한 곳을 졸음 짧은 순서로 보기</a></p>${factSrc(a, [])}`;
    const { top, to, same } = a.fact, d = Math.abs(top.min - to.min);
    const gap = !d ? '가는 시간이 같은' : same ? `가는 시간이 ${dur(d)} 차이인` : `${dur(d)} 더 가까운`;
    return `
  <p id="fact">서울에서 오전 10시에 떠나면 ${esc(josa(top.name, '은', '는'))} ${dur(top.all)} 동안 졸리기 쉽고, ${gap} ${esc(josa(to.name, '은', '는'))} ${to.all ? `${dur(to.all)}이에요` : '졸린 구간이 없어요'}. <a href="#picks">모두 보기</a></p>${factSrc(a, [top.id, to.id])}`;
  };
  // 첫 화면의 졸음 지도 아래: 질문별 페이지로 가는 링크. 지도는 reach.js 가 그린다
  const chips = () => `
    <h3>종류별 추천 목적지</h3>
    <p class="chips">${asks.map((a) => `<a href="q/${a.file}.html" data-ask="${a.slug}">${esc(a.label)}</a>`).join('')}</p>
  `;
  // "어떻게 계산했나요" 안에서 목록의 기준을 한데 적는 칸. 모든 페이지에 같은 글이 들어간다
  const rule = () => `
        <dt>AI 답을 센 기준</dt>
        <dd>${walks ? `첫 화면의 문장은 AI 답 원문에서 셌고, 앱의 졸음 계산은 들어가지 않습니다. ${esc(conf.questions[conf.walkIn])} 답 ${w.walk}편은 산을 걷거나 오르내리는 시간을 적은 답입니다. 차로 가는 시간은 출발지에서 여행지까지 걸리는 시간만 셌고, 배나 곤돌라를 타는 시간은 뺐습니다. ` : ''}질문별 목록의 졸음은 7시간 이상 자고 오전 7시에 일어나, 10시에 출발해 눈 붙이지 않고 갈 때로 계산했습니다. 서울에서 차로 가는 추천지 ${drives.length}곳 중 ${sleepy}곳은 졸리기 쉬운 시간이 5분 이상입니다. 제주와 서울에서 가까운 곳은 세지 않았습니다. 질문은 GenRank.com의 ${asks.map((a) => `<a href="https://www.genrank.com/ko-kr/q/${a.slug}">${esc(a.label)}</a>`).join(', ')} ${asks.length}개이고, 졸음을 따로 묻지는 않았습니다. 새로 나온 목적지는 같은 질문의 지난주 답에 없다가 이번 주 답 2편 이상이 추천한 곳입니다.</dd>
        `;
  // 공유 그림 주소. 공개 주소가 없으면 상대 주소로 적는다. 주가 바뀌면 새로 받아 가게 끝에 주를 붙인다.
  const DRAWN = 5; // 공유 그림의 글이나 계산을 바꿔 다시 그리면 하나 올린다. 주소가 달라져야 카카오톡 같은 곳이 새 그림을 가져간다
  const pic = (path, name) => `${conf.site ? site : path.includes('/') ? '../' : ''}og/${name}.png?v=${said.week}-${DRAWN}`;
  const head = (html, title, desc, path, name) => html
    .replace(/<title>[^<]*<\/title>/, () => `<title>${esc(title)}</title>`)
    .replace(/<meta name="description"[^>]*>/, () => `<meta name="description" content="${esc(desc)}">`)
    .replace(/<!--share-->[\s\S]*?<!--\/share-->/, () => `<!--share-->
<meta property="og:type" content="website">
<meta property="og:site_name" content="졸기 전에">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(pic(path, name))}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(title.split(' | ')[0])}. 자동차가 달리는 길 위의 졸음 선 예시">
<meta name="twitter:card" content="summary_large_image">${conf.site ? `
<link rel="canonical" href="${esc(site + path)}">
<meta property="og:url" content="${esc(site + path)}">` : ''}
<!--/share-->`);
  // 자료를 읽기 전에도 어느 길인지 보이게 제목을 미리 적는다
  const say = (html, id, from) => html.replace(/(<p id="say"[^>]*>)[^<]*/, (_, a) => `${a}${esc(`${data.origins[from]}에서 ${data.places[id].name}까지 ${dur(data.routes[`${from}-${id}`][0].min)}`)}`);

  const goal = (html, id) => html.replace(/(<button[^>]*id="tobtn"[^>]*>)[^<]*/, (_, a) => `${a}${esc(data.places[id].name)}`);

  // 스크립트가 돌기 전에도 AI 답 옆 링크가 그 질문으로 가게 한다
  const link = (html, slug, id) => html.replace(/(<a id="matelink" href=")[^"]*/g, (_, a) => `${a}https://www.genrank.com/ko-kr/q/${slug}`);

  // 스크립트가 돌기 전에도 결과가 보이게, WHO(오전 7시에 일어나 10시에 출발, 7시간 이상 수면)일 때의 값을 적어 둔다.
  // 고르는 칸에도 같은 조건이 적혀 있다. 앱이 켜지면 지금 시각으로 다시 계산한 값으로 바뀐다(app.js 의 drawSummary, reach.js 의 card 와 같은 말).
  const fill = (html, id, body) => {
    const re = new RegExp(`(<(\\w+)[^>]* id="${id}"[^>]*>)[\\s\\S]*?(</\\2>)`);
    if (!re.test(html)) throw new Error(`index.html 에 #${id} 가 없습니다`);
    return html.replace(re, (_, a, tag, b) => `${a}${body}${b}`);
  };
  const show = (html, id, on) => html.replace(new RegExp(`(<\\w+[^>]* id="${id}"[^>]*?)( hidden)?>`), (_, a) => `${a}${on ? '' : ' hidden'}>`);
  const STAY = 60, EARLY = 30; // app.js 와 같은 값
  const time = (t) => `${t % 1440 < 720 ? '오전' : '오후'} ${Math.floor(t / 60) % 12 || 12}:${String(t % 60).padStart(2, '0')}`;
  const napOf = (r) => { const at = Engine.plan(r, WHO); return { at, plain: Engine.strain(r, WHO), left: Engine.score(r, WHO, at) }; };
  const first = (html, id, from) => {
    const r = data.routes[`${from}-${id}`][0], { at, plain, left } = napOf(r), n = at.length, long = (m) => dur(m).replace(' ', '&nbsp;');
    const names = r.rests.filter((x) => at.includes(x[0])).map((x) => esc(x[1])), times = ['', '한 번', '두 번', '세 번', '네 번', '다섯 번'][n] || `${n}번`;
    const answer = left ? `${n ? `${times} 눈 붙여도` : '가는 길에'} ${long(left)}은 졸릴 수 있어요` : n ? `${names[0]}${n === 1 ? '에서 15분' : `부터 ${times}`} 눈 붙이세요` : '졸리기 쉬운 구간이 없어요';
    const two = (b, small) => `<b>${b}</b> <span>${small}</span>`;
    html = fill(html, 'from', `<option>${esc(data.origins[from])}</option>`);
    html = fill(html, 'answer', answer);
    html = fill(html, 'sumdrive', two(left ? dur(left) : '없음', plain ? `그냥 가면 ${long(plain)}` : '눈 안 붙여도 돼요'));
    html = fill(html, 'sumend', two(time(WHO.dep + r.min + n * Engine.REST), `${dur(r.min)}${n ? ` + 멈춤 ${dur(n * Engine.REST)}` : ', 멈춤 없음'}`));
    html = show(fill(html, 'picked', said.places[id] ? spot(id, data.places[id].name) + esc(Engine.picked(said, id)) : ''), 'picked', said.places[id]);
    // 담아 둔 쉼터 카드(app.js 의 drawRests)
    html = fill(html, 'rests', at.map((m, i) => {
      const one = Engine.score(r, WHO, [m]);
      return `<li><button type="button" aria-pressed="true"><span class="t">${time(WHO.dep + m + i * Engine.REST)}</span><span class="n"><b>${names[i]}</b><small>여기만 들르면 <i>${one ? `졸음 ${dur(one)}` : '졸음 없음'}</i></small></span><span class="s">빼기</span></button></li>`;
    }).join(''));
    // 돌아올 시각과 캘린더 알림(app.js 의 drawBack, drawCal)
    const b = backs[from] && backs[from][id], when = b && Engine.leaveBy(b, { from: WHO.dep + r.min + n * Engine.REST + STAY, wake: WHO.dep - WHO.up, sleep: WHO.sleep }), t = when && (when.by ?? when.best);
    html = show(show(html, 'back', b), 'cal', b && t !== null);
    if (!b) return html;
    html = fill(html, 'backh', when.by !== null ? `돌아올 땐 ${Engine.leaveWhen(when)} 나서면 덜 졸려요` : when.best !== null ? '같은 날 돌아올 땐 눈 붙이고 오세요' : '돌아오는 길 보기');
    html = fill(html, 'backp', when.by !== null ? '잔 시간까지 넣어 어림했어요. 돌아오는 길 보기' : when.best !== null ? '언제 나서도 졸리기 쉬워요. 돌아오는 길 보기' : '나설 때 다시 열면 그때 시각으로 계산해요');
    return t === null ? html : fill(html, 'calp', `${Engine.oclock(t - EARLY)} 알림`);
  };
  // 졸음 지도의 수와 고른 곳, 이번 주 새 목적지. 지도 그림은 reach.js 가 그린다
  const mapped = (html) => {
    const all = Object.keys(said.places).map((id) => ({ id, r: (data.routes[`seoul-${id}`] || [])[0], ai: said.places[id] })).filter((t) => t.r);
    const ok = all.filter((t) => !Engine.strain(t.r, WHO)), nap = all.filter((t) => !ok.includes(t)).filter((t) => { const { at, left } = napOf(t.r); return at.length && left <= Engine.REST; });
    const far = [...ok].sort((a, b) => b.r.min - a.r.min || b.ai.n - a.ai.n)[0], news = Engine.newcomers(said, data);
    const fresh = all.filter((t) => news.ids.includes(t.id)).sort((a, b) => b.ai.n - a.ai.n || a.r.min - b.r.min);
    const put = { reachsay: `서울에서 오전 10시에 떠날 때, AI 추천 여행지 ${all.length}곳`, reachn1: `${ok.length}곳`, reachn2: `${nap.length}곳`, reachn3: `${all.length - ok.length - nap.length}곳`,
      reachlead: news.fresh ? '이번 주 새로 나온 곳' : '지난주보다 추천이 는 곳', reachnew: fresh.map((t) => spot(t.id, data.places[t.id].name)).join(', ') };
    if (far) Object.assign(put, { reachtag: '쉬지 않고 가장 멀리 갈 수 있는 곳', reachname: esc(data.places[far.id].name), reachtime: dur(far.r.min), reachai: `${esc(far.ai.group)}, AI 답 ${far.ai.total}편 중 ${far.ai.n}편 추천`, reachsrc: `GenRank.com ${esc(data.places[far.id].name)}` });
    html = Object.entries(put).reduce((h, [id, v]) => fill(h, id, v), html);
    return far ? html.replace(/(<a id="reachsrc" href=")[^"]*/, (_, a) => `${a}https://www.genrank.com/ko-kr/e/${encodeURIComponent(far.ai.e)}`) : html;
  };

  const out = {};
  template = put(template, 'rule', rule());
  let home = head(mapped(template), '졸기 전에: 여행 가는 길, 어디서 졸릴까', '이번 주 AI가 추천한 여행지까지 가는 길에서 졸리기 쉬운 구간을 출발 전에 확인하고, 눈 붙일 휴게소나 졸음쉼터를 정합니다.', '', 'home');
  home = put(home, 'fact', homeLine());
  home = put(put(home, 'week', week), 'asks', chips());
  const start = startOf({ asks, said, data });
  home = link(goal(first(say(home, start, 'seoul'), start, 'seoul'), start), said.places[start].slug, start).replace(/<html lang="ko"[^>]*>/, `<html lang="ko" data-to="${start}">`);
  out['index.html'] = home;

  for (const a of asks) {
    const title = `${a.label} 가는 길, 얼마나 졸릴까`, { land } = a;
    const main = a.fact ? a.fact.top : [...(land.length ? land : a.spots)].sort((p, q) => q.n - p.n || q.all - p.all)[0]; // 처음 보여 줄 곳: 맨 위에서 말한 곳. 없으면 가장 많이 추천된 곳
    let h = head(template, `${title} | 졸기 전에`, `“${a.q.title}”에 AI가 추천한 곳까지 가는 길. ${lead(a)}`.trim(), `q/${a.file}.html`, a.file);
    h = h.replace(/<html lang="ko"[^>]*>/, `<html lang="ko" data-to="${main.id}">`)
      .replace('href="style.css"', 'href="../style.css"').replace('href="layout.css"', 'href="../layout.css"').replace('src="engine.js"', 'src="../engine.js"').replace('src="app.js"', 'src="../app.js"');
    h = put(h, 'top', `
    <p class="home"><a href="../">졸기 전에</a></p>
    <h1>${esc(title).replace('가는 길', '가는&nbsp;길')}</h1>
      `);
    h = link(put(h, 'fact', factLine(a)), a.slug, main.id);
    // 맨 위에서 이미 비교했으면 되풀이하지 않고, 비교할 짝이 없는 질문에만 한 줄로 알린다
    const note = [!a.fact && lead(a), a.near.length && `${esc(josa(a.near.join(', '), '은', '는'))} 서울에서 가까워 뺐습니다.`].filter(Boolean).join(' ');
    h = put(h, 'picks', `
  <section id="picks">
    <h2>AI가 추천한 ${esc(a.label)}, 졸음 짧은 순서로</h2>
${note ? `    <p>${note}</p>\n` : ''}    <ul class="list">${a.spots.map((s) => row(a, s, Math.max(...a.spots.map((x) => x.all)))).join('')}
    </ul>
    <p class="src">${BARS} 추천한 답 수의 출처: ${source(a)}, ${week}</p>
  </section>
  `);
    h = put(put(put(h, 'reach', ''), 'maprule', ''), 'asks', askList(a)); // 졸음 지도는 첫 화면에만 둔다
    out[`q/${a.file}.html`] = goal(first(say(h, main.id, main.from), main.id, main.from), main.id);
  }
  if (conf.site) out['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['', ...asks.map((a) => `q/${a.file}.html`)].map((p) => `  <url><loc>${esc(site + p)}</loc><lastmod>${said.week}</lastmod></url>`).join('\n')}\n</urlset>\n`;
  return out;
}

async function pages() {
  const get = async (u, as) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u} ${r.status}`); return r[as](); };
  const [template, conf, said, data, seoul, jeju] = await Promise.all([get('../index.html', 'text'), get('places.json', 'json'), ...['genrank', 'routes', 'back-seoul', 'back-jeju'].map((f) => get(`../data/${f}.json`, 'json'))]);
  const out = makePages({ template, conf, said, data, backs: { seoul, jeju } }), done = [];
  for (const [path, body] of Object.entries(out)) {
    const r = await fetch('/__save/' + path, { method: 'POST', headers: { 'X-Local-Save': '1' }, body });
    if (!r.ok) throw new Error(`${path} 저장 실패 ${r.status}`);
    done.push(path);
  }
  return done;
}
