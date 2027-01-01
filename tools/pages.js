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
function makePages({ template, conf, said, data }) {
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
  // 지난주 답에는 없다가 이번 주에 나온 목적지(api/genrank.js 의 freshPlaces). 졸음 짧은 목적지부터
  const isNew = (id) => (said.fresh || []).includes(id);
  // 새로 나온 곳이 없는 주에는 추천이 많이 는 3곳을 대신 보여 준다
  const change = (ids) => ids.map((id) => {
    const from = data.places[id] && data.places[id].jeju ? 'jeju' : 'seoul', r = (data.routes[`${from}-${id}`] || [])[0], p = said.places[id];
    return r && { id, from, n: p.n, was: (said.risen || {})[id], min: r.min, all: Engine.strain(r, WHO), name: data.places[id].name, q: { total: p.total } };
  }).filter(Boolean), calm = (a, b) => a.all - b.all || a.min - b.min;
  const newOnes = change(said.fresh || []).sort(calm);
  const upOnes = newOnes.length ? [] : change(Object.keys(said.risen || {})).sort((a, b) => (b.n - b.was) - (a.n - a.was) || b.n - a.n || calm(a, b)).slice(0, 3).sort(calm);
  const row = (a, s, max) => `
      <li><a href="?to=${s.id}&amp;from=${s.from}" data-to="${s.id}" data-from="${s.from}"><b>${esc(s.name)}</b><span class="care">${care(s)}</span>${bar(s, max)}<small>${s.from === 'jeju' ? `${data.origins.jeju}에서 ` : ''}${dur(s.min)}, AI 답 ${a.q.total}편 중 ${s.n}편 추천${isNew(s.id) && a !== s ? ', 이번 주 새로 추천' : upOnes.includes(s) ? `, 지난주 ${s.was}편` : ''}</small></a>${said.places[s.id].e ? `<p class="src">${spot(s.id, `GenRank.com ${s.name}`)}</p>` : ''}</li>`;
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
  const other = asks.filter((a) => a.fact && a.fact.same);
  const source = (a) => `<a href="https://www.genrank.com/ko-kr/q/${a.slug}">GenRank.com “${esc(a.q.title)}”</a>`;
  // 여러 줄이 이어지는 목록에서는 링크를 짧게 적는다. 질문은 그 페이지에 온전히 나온다
  const brief = (a) => `<a href="https://www.genrank.com/ko-kr/q/${a.slug}" aria-label="GenRank.com 원문, ${esc(a.q.title)}">GenRank.com 원문</a>`;
  // 그 장소의 GenRank 페이지
  const spot = (id, text) => (said.places[id] && said.places[id].e ? `<a href="https://www.genrank.com/ko-kr/e/${encodeURIComponent(said.places[id].e)}">${esc(text)}</a>` : esc(text));
  // 가는 시간이 비슷한데 차이 나는 까닭. 오래 달린 뒤의 길이 뚜렷이 더 단조로울 때만 말한다.
  const late = (s) => Engine.dullLate(data.routes[`${s.from}-${s.id}`][0]);
  const why = ({ top, to }) => (late(top) - late(to) >= 15 ? ` ${esc(top.name)} 길은 오래 달린 뒤에도 곧게 이어져요.` : '');
  // 첫 화면 맨 위 문장: AI 답 원문에 운전이나 졸음이라는 말이 나온 수가 먼저이고, 앱이 계산한 졸리기 쉬운 곳의 수는 그 뒤에 따로 적는다
  const drives = Object.keys(said.places).map((id) => (data.routes[`seoul-${id}`] || [])[0]).filter(Boolean), sleepy = drives.filter((r) => Engine.strain(r, WHO)).length;
  // 졸리기 쉬운 곳을 하나라도 추천한 답의 수. together 에는 두 곳 이상 추천한 답만 있으므로, counts 에서 그만큼을 뺀 나머지는 한 곳만 추천한 답이다.
  const tiring = (id) => { const r = (data.routes[`seoul-${id}`] || [])[0]; return !!r && Engine.strain(r, WHO) >= 5; };
  const risky = Object.values(said.questions).reduce((n, q) => n + q.together.filter((ids) => ids.some(tiring)).length
    + Object.entries(q.counts).filter(([id]) => tiring(id)).reduce((m, [id, c]) => m + c - q.together.filter((ids) => ids.includes(id)).length, 0), 0);
  const homeLine = () => (sleepy ? `
  <p id="fact">여행지를 추천한 AI 답 ${said.words.total}편에 ${said.words.drive || said.words.drowsy ? `“운전”이라는 말은 <b>${said.words.drive}편</b>, “졸음”은 <b>${said.words.drowsy}편</b>에만 나왔어요` : '“운전”도 “졸음”도 <b>한&nbsp;번도 없었어요</b>'}. 그런데 <b>${risky}편</b>은 서울에서 가는 길에 졸리기 쉬운 곳을 추천했어요. <a href="#asks">목적지 비교</a>${newOnes.length ? `, <a href="#fresh">새 목적지 ${newOnes.length}곳</a>` : upOnes.length ? ', <a href="#fresh">추천이 는 목적지</a>' : ''}</p>
  <p class="src">출처: <a href="https://www.genrank.com/ko-kr/q/${asks[0].slug}">GenRank.com ${esc(asks[0].label)}</a> 등 질문 ${asks.length}개, ${mo}월 ${d}일 주 측정</p>
  ` : '');
  // 그 아래 출처: 질문과 장소의 GenRank 페이지, 측정 주
  const factSrc = (a, ids) => `
  <p class="src">출처: <a href="https://www.genrank.com/ko-kr/q/${a.slug}">GenRank.com 질문</a>${ids.map((id) => `, ${spot(id, data.places[id].name)}`).join('')}, ${mo}월 ${d}일 주 측정</p>
  `;
  // 질문 페이지 맨 위 한 문장: 가장 많이 추천된 곳과, 함께 추천된 졸음이 짧은 곳.
  const factLine = (a) => {
    if (!a.fact) return `\n  <p id="fact"><a href="#picks">추천한 곳을 졸음 짧은 순서로 보기</a></p>${factSrc(a, [])}`;
    const { top, to, same } = a.fact, d = Math.abs(top.min - to.min), both = `${esc(josa(top.name, '과', '와'))} ${esc(josa(to.name, '은', '는'))}`;
    const gap = `가는 시간이 ${d ? `${dur(d)} 차이${same ? '인데' : ' 나고'}` : '같은데'}`;
    const care = to.all ? `졸린 시간은 ${dur(top.all)}과 ${dur(to.all)}이에요` : `졸린 시간은 ${esc(josa(top.name, '이', '가'))} ${dur(top.all)}이고 ${esc(josa(to.name, '은', '는'))} 없어요`;
    return `
  <p id="fact">${both} 서울에서 ${gap}, 오전 10시에 떠나면 ${care}. <a href="#picks">모두 보기</a></p>${factSrc(a, [top.id, to.id])}`;
  };
  // 첫 화면: 이번 주에 새로 나온 목적지. 매주 바뀐다
  const freshList = () => {
    const show = newOnes.length ? newOnes : upOnes;
    if (!show.length) return '';
    const [, bm, bd] = said.before.split('-').map(Number), near = newOnes.length ? said.fresh.filter((id) => data.places[id] && !newOnes.some((s) => s.id === id)).map((id) => data.places[id].name) : [];
    return `
  <section id="fresh">
    <h2>${newOnes.length ? '이번 주에 새로 나온 목적지' : '지난주보다 추천이 는 목적지'}</h2>
    <p>${newOnes.length ? `지난주(${bm}월 ${bd}일) AI 답에는 없다가, 이번 주 답 2편 이상이 추천한 곳입니다.` : `지난주(${bm}월 ${bd}일)보다 같은 질문의 AI 답 2편 이상이 더 추천한 곳 중 많이 는 ${show.length}곳입니다.`}${near.length ? ` ${esc(josa(near.join(', '), '은', '는'))} 서울에서 가까워 뺐습니다.` : ''}</p>
    <ul class="list">${show.map((s) => row(s, s, Math.max(...show.map((x) => x.all)))).join('')}
    </ul>
    <p class="src">${BARS} ${week}</p>
  </section>
  `;
  };
  // 첫 화면 아래쪽: 질문마다 가는 시간이 비슷한 곳끼리 견준다. 매주 새 답으로 다시 센다.
  const facts = () => {
    // "변산 고사포 야영장"처럼 질문 이름과 겹치는 끝말은 뺀다
    const short = (name, label) => { const w = name.split(' '); return w.length > 1 && label.split(' ').includes(w[w.length - 1]) ? w.slice(0, -1).join(' ') : name; };
    const rest = asks.filter((a) => !other.includes(a));
    const pair = (a) => {
      const { top, to } = a.fact, d = Math.abs(top.min - to.min), max = Math.max(top.all, to.all);
      return `
      <li><a class="to" href="q/${a.file}.html" data-ask="${a.slug}" data-to="${to.id}" data-from="${to.from}"><h3>${esc(a.label)}</h3><p>가는 시간은 ${d ? `${d}분 차이` : '같아요'}${d ? '예요' : ''}.${why({ top: { ...top, name: short(top.name, a.label) }, to })}</p>
        <div class="bars">${[top, to].map((s) => `<b>${esc(short(s.name, a.label))}</b>${bar(s, max)}<em>${care(s)}</em>`).join('')}</div></a>
        <p class="src">${brief(a)}, ${[top, to].map((s) => spot(s.id, short(s.name, a.label))).join(', ')}</p></li>`;
    };
    return `
    <h2>${other.length ? '가는 시간은 비슷한데, 졸음은 짧은 목적지' : '종류별로 졸음이 가장 짧은 목적지'}</h2>${other.length ? `
    <p>질문 ${asks.length}개 중 ${other.length}개에서, 가장 많이 추천된 곳과 가는 시간은 비슷하면서 졸음은 짧은 곳을 찾았습니다. 서울에서 오전 10시에 출발할 때입니다.</p>
    <ul class="pairs">${other.map(pair).join('')}
    </ul>${rest.length ? '\n    <h3 class="more">종류별로 졸음이 가장 짧은 목적지</h3>' : ''}` : ''}${rest.length ? `
    <ul class="list">${rest.map((a) => [a, a.best || a.spots[0]]).map(([a, s]) => `
      <li><a href="q/${a.file}.html" data-ask="${a.slug}" data-to="${s.id}" data-from="${s.from}"><b>${esc(s.name)}</b><span class="care">${care(s)}</span><small>${esc(a.label)}, ${s.from === 'jeju' ? `${data.origins.jeju}에서 ` : ''}${dur(s.min)}, AI 답 ${a.q.total}편 중 ${s.n}편 추천</small></a><p class="src">${brief(a)}, ${spot(s.id, short(s.name, a.label))}</p></li>`).join('')}
    </ul>` : ''}
    <p class="src">${other.length ? '' : '서울에서 오전 10시에 출발할 때입니다. '}AI 답 ${said.words.total}편 중 ${risky}편은 졸리기 쉬운 시간이 5분 이상인 곳을 하나라도 추천했습니다. ${week}</p>
  `;
  };
  // "어떻게 계산했나요" 안에서 목록의 기준을 한데 적는 칸. 모든 페이지에 같은 글이 들어간다
  const rule = () => `
        <dt>목적지 목록</dt>
        <dd>목록에 적은 졸음은 7시간 이상 자고 오전 7시에 일어나, 10시에 출발해 눈 붙이지 않고 갈 때의 졸리기 쉬운 시간입니다. 서울에서 차로 가는 추천지 ${drives.length}곳 중 ${sleepy}곳은 이 시간이 5분 이상이고, AI 답 ${said.words.total}편 중 ${risky}편이 그런 곳을 하나라도 추천했습니다. 제주에 있는 곳과 서울에서 가까운 곳은 세지 않았습니다. AI 답은 국내 여행지를 묻는 질문 ${asks.length}개에서 모았고, 졸음을 따로 묻지는 않았습니다. 새로 나온 목적지는 같은 질문의 두 주 답을 비교해 찾습니다.</dd>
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
  const link = (html, slug, id) => html.replace(/(<a id="(?:mate|ai)link" href=")[^"]*/g, (_, a) => `${a}https://www.genrank.com/ko-kr/q/${slug}`)
    .replace(/<a id="aispot"[^>]*>[^<]*/, () => `<a id="aispot" href="https://www.genrank.com/ko-kr/e/${encodeURIComponent(said.places[id].e || '')}">${esc(data.places[id].name)}`);

  const out = {};
  template = put(template, 'rule', rule());
  let home = head(template, '졸기 전에: 여행 가는 길, 어디서 졸릴까', '이번 주 AI가 추천한 여행지까지 가는 길에서 졸리기 쉬운 구간을 출발 전에 확인하고, 눈 붙일 휴게소나 졸음쉼터를 정합니다.', '', 'home');
  home = put(home, 'fact', homeLine());
  home = put(home, 'fresh', freshList());
  home = put(home, 'asks', facts());
  const start = startOf({ asks, said, data });
  home = link(goal(say(home, start, 'seoul'), start), said.places[start].slug, start).replace(/<html lang="ko"[^>]*>/, `<html lang="ko" data-to="${start}">`);
  out['index.html'] = home;

  for (const a of asks) {
    const title = `${a.label} 가는 길, 얼마나 졸릴까`, { land } = a;
    const first = a.fact ? a.fact.top : [...(land.length ? land : a.spots)].sort((p, q) => q.n - p.n || q.all - p.all)[0]; // 처음 보여 줄 곳: 맨 위에서 말한 곳. 없으면 가장 많이 추천된 곳
    let h = head(template, `${title} | 졸기 전에`, `“${a.q.title}”에 AI가 추천한 곳까지 가는 길. ${lead(a)}`.trim(), `q/${a.file}.html`, a.file);
    h = h.replace(/<html lang="ko"[^>]*>/, `<html lang="ko" data-to="${first.id}">`)
      .replace('href="style.css"', 'href="../style.css"').replace('href="layout.css"', 'href="../layout.css"').replace('src="engine.js"', 'src="../engine.js"').replace('src="app.js"', 'src="../app.js"');
    h = put(h, 'top', `
    <p class="home"><a href="../">졸기 전에</a></p>
    <h1>${esc(title).replace('가는 길', '가는&nbsp;길')}</h1>
      `);
    h = link(put(h, 'fact', factLine(a)), a.slug, first.id);
    h = put(h, 'picks', `
  <section id="picks">
    <h2>AI가 추천한 ${esc(a.label)}, 졸음 짧은 순서로</h2>
    <p>${lead(a)}${a.near.length ? ` ${esc(josa(a.near.join(', '), '은', '는'))} 서울에서 가까워 뺐습니다.` : ''}</p>
    <ul class="list">${a.spots.map((s) => row(a, s, Math.max(...a.spots.map((x) => x.all)))).join('')}
    </ul>
    <p class="src">${BARS} 추천한 답 수의 출처: ${source(a)}, ${week}</p>
  </section>
  `);
    h = put(put(h, 'fresh', ''), 'asks', askList(a));
    out[`q/${a.file}.html`] = goal(say(h, first.id, first.from), first.id);
  }
  if (conf.site) out['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['', ...asks.map((a) => `q/${a.file}.html`)].map((p) => `  <url><loc>${esc(site + p)}</loc><lastmod>${said.week}</lastmod></url>`).join('\n')}\n</urlset>\n`;
  return out;
}

async function pages() {
  const get = async (u, as) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u} ${r.status}`); return r[as](); };
  const [template, conf, said, data] = await Promise.all([get('../index.html', 'text'), get('places.json', 'json'), get('../data/genrank.json', 'json'), get('../data/routes.json', 'json')]);
  const out = makePages({ template, conf, said, data }), done = [];
  for (const [path, body] of Object.entries(out)) {
    const r = await fetch('/__save/' + path, { method: 'POST', headers: { 'X-Local-Save': '1' }, body });
    if (!r.ok) throw new Error(`${path} 저장 실패 ${r.status}`);
    done.push(path);
  }
  return done;
}
