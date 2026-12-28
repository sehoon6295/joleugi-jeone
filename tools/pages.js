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
    return { slug, file, label, q, spots, near };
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
    return `서울에서는 ${esc(best.name)}까지 가는 길이 가장 편합니다. ${esc(josa(worst.name, '은', '는'))} 졸음과 멀미를 조심할 시간이 ${dur(worst.all)}으로 가장 깁니다.`;
  };
  const askList = (now, dir) => `
    <h3>${now ? '다른 여행지' : '여행지별로 가는 길 보기'}</h3>
    <ul class="list">${asks.filter((a) => a !== now).map((a) => `
      <li><a href="${dir}${a.file}.html"><span><b>${esc(a.label)}</b><small>“${esc(a.q.title)}”</small></span></a></li>`).join('')}
    </ul>
  `;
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

  const out = {};
  let home = head(template, '꾸벅꿀렁: 가는 길 어디서 졸리고 어디서 멀미할까', '이번 주 AI가 추천한 여행지까지 가는 길에서 졸리기 쉬운 구간과 멀미하기 쉬운 구간을 출발 전에 봅니다.', '', 'home');
  home = put(home, 'asks', askList(null, 'q/'));
  const start = startOf({ said, data });
  home = say(home, start, 'seoul').replace(/<html lang="ko"[^>]*>/, `<html lang="ko" data-to="${start}">`);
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
    h = put(h, 'picks', `
  <section id="picks">
    <h3>AI가 추천한 ${esc(a.label)}, 편한 길부터</h3>
    <p>${lead(a)} 오전 7시에 일어나 10시에 출발하고, 7시간 잔 사람이 쉬지 않고 갈 때로 계산했습니다.${a.near.length ? ` ${esc(josa(a.near.join(', '), '은', '는'))} 서울에서 가까워 뺐습니다.` : ''}</p>
    <ul class="list">${a.spots.map((s) => row(a, s)).join('')}
    </ul>
    <p class="src">시간은 조심할 구간의 길이입니다. 추천한 답 수는 <a href="https://www.genrank.com/ko-kr/q/${a.slug}">GenRank.com “${esc(a.q.title)}”</a>, ${week}</p>
  </section>
  `);
    h = put(h, 'asks', askList(a, ''));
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
