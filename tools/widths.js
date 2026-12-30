// 여덟 가지 폭에서 화면을 재는 코드. tools/build.html 을 열고 콘솔에서 widths() 를 부르면 표로 나온다.
// 첫 화면(가는 길), 첫 화면(돌아오는 길), 국립공원 야영장 페이지를 오후 1시 출발, 오전 7시 기상, 7시간 이상 수면으로 맞춰 잰다.
// over: 화면 오른쪽으로 넘친 것의 수(옆으로 넘기는 쉼터 카드는 뺀다), hit: 가장 낮은 단추와 고르는 칸(px), font: 가장 작은 글자(px), h1: 제목 글자(px), 나머지는 아래 끝이 놓인 높이(px)
async function widths(sizes = [[320, 568], [360, 740], [375, 667], [390, 844], [412, 915], [430, 932], [768, 1024], [1280, 800]]) {
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && e.checkVisibility() && !e.closest('.hide'); };
  async function one([w, h], page, back) {
    const f = document.createElement('iframe');
    f.style.cssText = `position:absolute;left:0;top:0;border:0;width:${w}px;height:${h}px`;
    document.body.append(f);
    f.src = page;
    await wait(3000);
    const d = f.contentDocument, set = (id, v) => { d.getElementById(id).value = v; d.getElementById(id).dispatchEvent(new Event('change', { bubbles: true })); };
    set('dep', '13:00');
    set('wake', '07:00');
    await wait(400);
    if (back) { d.getElementById('back').click(); await wait(400); }
    f.contentWindow.scrollTo({ top: 0, behavior: 'instant' });
    const all = (q) => [...d.querySelectorAll(q)].filter(seen), size = (e) => parseFloat(f.contentWindow.getComputedStyle(e).fontSize);
    const end = (id) => { const e = d.getElementById(id); return e && seen(e) ? Math.round(e.getBoundingClientRect().bottom) : null; };
    const row = {
      page: back ? '돌아오는 길' : page.includes('/q/') ? '질문 페이지' : '첫 화면', width: w, height: h,
      over: all('main *').filter((e) => !e.closest('#stage, svg, #rests > li') && e.getBoundingClientRect().right > w + 0.5).length + Math.max(0, d.documentElement.scrollWidth - w),
      hit: Math.min(...all('button, select, input, #golink, .list li > a, .pairs a.to, summary').map((e) => Math.round(e.getBoundingClientRect().height))),
      font: Math.min(...all('main *').filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())).map(size)),
      h1: size(d.querySelector('h1')), trip: end('trip'), answer: end('answer'), back: end('back'), cal: end('cal'), stage: end('stage'),
    };
    f.remove();
    return row;
  }
  const rows = [];
  for (const s of sizes) rows.push(...await Promise.all([one(s, '../index.html', false), one(s, '../index.html', true), one(s, '../q/campgrounds.html', false)]));
  console.table(rows);
  return rows;
}
