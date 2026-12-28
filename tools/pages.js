// 질문별 페이지(q/*.html)와 첫 화면(index.html)의 글을 만든다. index.html 이 틀이다.
// build.html 을 열고 콘솔에서 pages() 를 부른다. AI 답(data/genrank.json)이나 길(data/routes.json)을 새로 만든 뒤에 다시 부른다.
// tools/places.json 의 site 에 공개 주소를 적으면 canonical, og:url, sitemap.xml 도 만든다.
const WHO = { dep: 600, up: 180, sleep: 7 }; // 오전 7시에 일어나 10시에 출발, 7시간 잔 사람

// 질문마다 AI가 추천한 곳과 그 길. 공유 그림(share.js)도 같은 것을 쓴다.
function asksOf({ conf, said, data }) {
  return Object.entries(conf.pages).filter(([slug]) => said.questions[slug]).map(([slug, file]) => {
    const q = said.questions[slug], label = conf.questions[slug];
    // 그 질문의 답 2편 이상이 추천한 곳. 편한 길부터 적는다.
    const spots = Object.entries(q.counts).filter(([id, n]) => n >= 2 && data.places[id]).map(([id, n]) => {
      const from = data.places[id].jeju ? 'jeju' : 'seoul', r = (data.routes[`${from}-${id}`] || [])[0];
      if (!r) return null;
      const s = Engine.strain(r, WHO);
      return { id, n, from, min: r.min, s, all: s.drive + s.side, name: data.places[id].name };
    }).filter(Boolean).sort((a, b) => (a.from === 'jeju') - (b.from === 'jeju') || a.all - b.all || a.min - b.min);
    const near = Object.entries(q.counts).filter(([id, n]) => n >= 2 && data.places[id] && !spots.some((s) => s.id === id)).map(([id]) => data.places[id].name);
    // 가장 많이 추천된 곳보다 더 편한 곳이 따로 있는지. 서울에서 차로 갈 때, 조심할 시간이 15분 넘게 차이 나야 다르다고 본다.
    const land = spots.filter((s) => s.from === 'seoul'), most = Math.max(...land.map((s) => s.n)), tops = land.filter((s) => s.n === most), best = land[0], top = tops[0];
    const closer = Object.entries(q.counts).some(([id, n]) => n > most && data.places[id] && !spots.some((s) => s.id === id)); // 길을 계산하지 않은 가까운 곳이 더 많이 추천됐으면 견주지 않는다
    const fact = land.length < 2 || closer ? null : { best, top, tops, other: top.all - best.all >= 15 };
    return { slug, file, label, q, spots, near, fact };
  }).filter((a) => a.spots.length);
}
// 첫 화면이 처음 보여 줄 길. 그 주에 지리산이 추천되지 않았으면 맨 앞에 나온 곳으로 한다.
const startOf = ({ said, data }) => ['jirisan', ...Object.keys(said.places)].find((id) => said.places[id] && data.routes[`seoul-${id}`]);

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

  const row = (a, s) => {
    const care = [s.s.drive && `졸음 ${dur(s.s.drive)}`, s.s.side && `멀미 ${dur(s.s.side)}`].filter(Boolean);
    return `
      <li><a href="?to=${s.id}&amp;from=${s.from}" data-to="${s.id}" data-from="${s.from}"><span><b>${esc(s.name)}</b><small>${s.from === 'jeju' ? `${data.origins.jeju}에서 ` : ''}${dur(s.min)}, AI 답 ${a.q.total}편 중 ${s.n}편 추천</small></span><span class="care">${care.length ? care.join('<br>') : '편한 길'}</span></a></li>`;
  };
  const lead = (a) => {
    const land = a.spots.filter((s) => s.from === 'seoul'), best = land[0], worst = land[land.length - 1];
    if (land.length < 2) return '';
    if (!worst.all) return '서울에서 가는 길은 모두 편한 편입니다.';
    if (a.fact && a.fact.other) {
      const { tops, top } = a.fact, names = tops.map((s) => s.name), said = names.length === 2 ? `${josa(names[0], '과', '와')} ${names[1]}` : names.length > 3 ? `${names[0]} 등 ${names.length}곳` : names.join(', ');
      return `AI가 가장 많이 추천한 곳은 ${esc(said)}${/[가-힣]$/.test(said) && (said.charCodeAt(said.length - 1) - 0xac00) % 28 ? '이' : ''}지만, 서울에서 가장 편한 길은 ${esc(best.name)} 가는 길입니다. 졸음과 멀미를 조심할 시간이 ${esc(josa(top.name, '은', '는'))} ${dur(top.all)}, ${esc(josa(best.name, '은', '는'))} ${best.all ? `${dur(best.all)}입니다` : '없습니다'}.`;
    }
    return `서울에서는 ${esc(best.name)}까지 가는 길이 가장 편합니다. ${esc(josa(worst.name, '은', '는'))} 졸음과 멀미를 조심할 시간이 ${dur(worst.all)}으로 가장 깁니다.`;
  };
  const askList = (now) => `
    <h3>다른 여행지</h3>
    <ul class="list">${asks.filter((a) => a !== now).map((a) => `
      <li><a href="${a.file}.html"><span><b>${esc(a.label)}</b><small>“${esc(a.q.title)}”</small></span></a></li>`).join('')}
    </ul>
  `;
  const known = asks.filter((a) => a.fact), other = known.filter((a) => a.fact.other), mostly = other.length * 2 > known.length;
  const source = (a) => `<a href="https://www.genrank.com/ko-kr/q/${a.slug}">GenRank.com “${esc(a.q.title)}”</a>`;
  // 맨 위에 보여 줄 사실: 가장 많이 추천된 곳과 가장 편한 곳을 나란히 둔다. 첫 화면은 추천이 가장 많이 몰린 질문, 그중 차이가 가장 큰 것을 고른다.
  const gap = (a) => a.fact.top.all - a.fact.best.all;
  const factBox = (a, home) => (!a || !a.fact || !a.fact.other ? '' : `
  <section id="fact">
    <h2>${home ? (mostly ? '많이 추천된 곳이 가장 편한 곳은 아니에요' : '많이 추천된 곳보다 편한 곳이 있어요') : `가장 많이 추천된 ${esc(a.fact.top.name)}보다 ${esc(josa(a.fact.best.name, '이', '가'))} 편해요`}</h2>
    <p>서울에서 오전 10시에 ${home ? `${esc(josa(a.label, '으로', '로'))} ` : ''}떠날 때, 졸음과 멀미를 조심할 시간입니다. ${home ? `질문 ${known.length}개 중 ${other.length}개가 이랬어요. <a href="#asks">모두 보기</a>` : '<a href="#picks">추천한 곳 모두 보기</a>'}</p>
    <ul class="list">${row(a, a.fact.top)}${row(a, a.fact.best)}
    </ul>
    <p class="src">출처: ${source(a)}, ${week}</p>
  </section>
  `);
  // 첫 화면 아래쪽: 질문마다 많이 추천된 곳과 가장 편한 곳을 견준다. 매주 새 답으로 다시 센다.
  const facts = () => {
    // "변산 고사포 야영장"처럼 질문 이름과 겹치는 끝말은 뺀다
    const short = (name, label) => { const w = name.split(' '); return w.length > 1 && label.split(' ').includes(w[w.length - 1]) ? w.slice(0, -1).join(' ') : name; };
    const line = ({ fact: f, q, label }) => (!f ? `“${esc(q.title)}”` : f.other ? `${esc(short(f.top.name, label))} → ${esc(short(f.best.name, label))}` : f.top === f.best ? `많이 추천된 ${esc(josa(f.best.name, '이', '가'))} 가장 편해요` : `많이 추천된 ${esc(f.top.name)}도 편한 편이에요`);
    return `
    <h3>${other.length ? '질문마다 견줘 봤어요' : '여행지별로 가는 길 보기'}</h3>${other.length ? `
    <p>서울에서 차로 갈 때, 질문 ${known.length}개 중 ${other.length}개는 AI가 가장 많이 추천한 곳보다 더 편한 곳이 따로 있었습니다. 시간은 졸음과 멀미를 조심할 시간입니다.</p>` : ''}
    <ul class="list">${asks.map((a) => `
      <li><a href="q/${a.file}.html"><span><b>${esc(a.label)}</b><small>${line(a)}</small></span>${a.fact && a.fact.other ? `<span class="care">${dur(a.fact.top.all)} → ${a.fact.best.all ? dur(a.fact.best.all) : '없음'}</span>` : ''}</a><p class="src">${source(a)}</p></li>`).join('')}
    </ul>
    <p class="src">오전 7시에 일어나 10시에 출발하고, 7시간 잔 사람이 쉬지 않고 갈 때입니다. 추천한 답 수는 질문마다 적은 GenRank.com 페이지에서 볼 수 있습니다. ${week}</p>
  `;
  };
  // 공유 그림 주소. 공개 주소가 없으면 상대 주소로 적는다. 주가 바뀌면 새로 받아 가게 끝에 주를 붙인다.
  const pic = (path, name) => `${conf.site ? site : path.includes('/') ? '../' : ''}og/${name}.png?v=${said.week}`;
  const head = (html, title, desc, path, name) => html
    .replace(/<title>[^<]*<\/title>/, () => `<title>${esc(title)}</title>`)
    .replace(/<meta name="description"[^>]*>/, () => `<meta name="description" content="${esc(desc)}">`)
    .replace(/<!--share-->[\s\S]*?<!--\/share-->/, () => `<!--share-->
<meta property="og:type" content="website">
<meta property="og:site_name" content="꾸벅꿀렁">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(pic(path, name))}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(title.split(' | ')[0])}. 서울에서 가는 길의 졸음 선과 멀미 선">
<meta name="twitter:card" content="summary_large_image">${conf.site ? `
<link rel="canonical" href="${esc(site + path)}">
<meta property="og:url" content="${esc(site + path)}">` : ''}
<!--/share-->`);
  // 자료를 읽기 전에도 어느 길인지 보이게 제목을 미리 적는다
  const say = (html, id, from) => html.replace(/(<h2 id="say"[^>]*>)[^<]*/, (_, a) => `${a}${esc(`${data.origins[from]}에서 ${data.places[id].name}까지 ${dur(data.routes[`${from}-${id}`][0].min)}`)}`);

  // 스크립트가 돌기 전에도 AI 답 옆 링크가 그 질문으로 가게 한다
  const link = (html, slug) => html.replace(/(<a id="(?:mate|ai)link" href=")[^"]*/g, (_, a) => `${a}https://www.genrank.com/ko-kr/q/${slug}`);

  const out = {};
  let home = head(template, '꾸벅꿀렁: 가는 길 어디서 졸리고 어디서 멀미할까', '이번 주 AI가 추천한 여행지까지 가는 길에서 졸리기 쉬운 구간과 멀미하기 쉬운 구간을 출발 전에 봅니다.', '', 'home');
  home = put(home, 'fact', factBox([...other].sort((a, b) => b.fact.top.n / b.q.total - a.fact.top.n / a.q.total || gap(b) - gap(a))[0], true));
  home = put(home, 'asks', facts());
  const start = startOf({ said, data });
  home = link(say(home, start, 'seoul'), said.places[start].slug).replace(/<html lang="ko"[^>]*>/, `<html lang="ko" data-to="${start}">`);
  out['index.html'] = home;

  for (const a of asks) {
    const title = `${a.label} 가는 길, 어디가 편할까`, land = a.spots.filter((s) => s.from === 'seoul');
    const first = [...(land.length ? land : a.spots)].sort((p, q) => q.n - p.n || q.all - p.all)[0]; // 처음 보여 줄 곳: 가장 많이 추천된 곳
    let h = head(template, `${title} | 꾸벅꿀렁`, `“${a.q.title}”에 AI가 추천한 곳까지 가는 길. ${lead(a)}`.trim(), `q/${a.file}.html`, a.file);
    h = h.replace(/<html lang="ko"[^>]*>/, `<html lang="ko" data-to="${first.id}">`)
      .replace('href="style.css"', 'href="../style.css"').replace('src="engine.js"', 'src="../engine.js"').replace('src="app.js"', 'src="../app.js"');
    h = put(h, 'top', `
    <p class="home"><a href="../">꾸벅꿀렁</a></p>
    <h1>${esc(title)}</h1>
    <p>AI가 추천한 곳까지, 어디서 졸리고 어디서 멀미할지 미리 봅니다.</p>
  `);
    h = link(put(h, 'fact', factBox(a)), a.slug);
    h = put(h, 'picks', `
  <section id="picks">
    <h3>AI가 추천한 ${esc(a.label)}, 편한 길부터</h3>
    <p>${a.fact && a.fact.other ? '' : `${lead(a)} `}오전 7시에 일어나 10시에 출발하고, 7시간 잔 사람이 쉬지 않고 갈 때로 계산했습니다.${a.near.length ? ` ${esc(josa(a.near.join(', '), '은', '는'))} 서울에서 가까워 뺐습니다.` : ''}</p>
    <ul class="list">${a.spots.map((s) => row(a, s)).join('')}
    </ul>
    <p class="src">시간은 조심할 구간의 길이입니다. 추천한 답 수는 ${source(a)}, ${week}</p>
  </section>
  `);
    h = put(h, 'asks', askList(a));
    out[`q/${a.file}.html`] = say(h, first.id, first.from);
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
