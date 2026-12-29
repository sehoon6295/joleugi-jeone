// 링크를 공유할 때 뜨는 그림(og/*.png, 1200x630). share.html 이 그리고, share.ps1 이 파일로 저장한다.
// 그래프는 꾸민 것이 아니라 그 질문에서 조심할 시간이 가장 긴 길을 앱과 같은 계산으로 그린 것이다. 첫 화면 그림은 졸음과 멀미가 모두 긴 길로 그린다.
const SHARE_W = 1200, SHARE_H = 630;
const INK = '#1d2b22', PAPER = '#f4f6f0', ROADC = '#2b332e', LANE = '#f2c230', BLUE = '#2f62a3', RED = '#c93f28';
const FONT = '"Pretendard Variable"';

function shareCards({ conf, said, data }) {
  const asks = asksOf({ conf, said, data });
  const all = asks.flatMap((a) => a.spots).filter((s) => s.from === 'seoul');
  const both = (s) => Math.min(s.s.drive, s.s.side);
  return [
    { file: 'home', lines: ['가는 길 어디서 졸리고', '어디서 멀미할까'], spot: [...all].sort((p, q) => both(q) - both(p) || q.all - p.all)[0] },
    ...asks.map((a) => ({ file: a.file, lines: [`${a.label} 가는 길`, '어디가 편할까'], spot: [...a.spots].sort((p, q) => q.all - p.all)[0] })),
  ].map((c) => ({ ...c, from: data.origins[c.spot.from], route: data.routes[`${c.spot.from}-${c.spot.id}`][0] }));
}

function drawShare(card, week) {
  const cv = document.createElement('canvas'), g = cv.getContext('2d');
  cv.width = SHARE_W; cv.height = SHARE_H;
  const { route: r, spot } = card, { drowsyCut, bigCut, long } = Engine;
  const BASE = 500, TOP = 300, L = 0, last = Math.max(1, r.min - 1);
  const X = (m) => L + (m / last) * (SHARE_W - 2 * L), Y = (v) => BASE - v * (BASE - TOP);
  // 앱의 그래프처럼, 조심할 기준이 둘 다 가운데 높이에 오게 맞추고 앞뒤 몇 분을 섞어 매끈하게 한다
  const level = (v, cut) => (v < cut ? (v / cut) * 0.5 : 0.5 + ((v - cut) / (1 - cut)) * 0.5);
  const soft = (line, cut) => line.map((_, i) => {
    let sum = 0, all = 0;
    for (let k = Math.max(0, i - 6); k <= Math.min(line.length - 1, i + 6); k++) { const w = Math.exp(-((k - i) ** 2) / 10); sum += level(line[k], cut) * w; all += w; }
    return sum / all;
  });
  const drive = Engine.drowsy(r, WHO), side = Engine.sway(r);
  const kinds = [
    { name: '졸음', color: BLUE, line: soft(drive, drowsyCut), hard: long(drive, drowsyCut, 5) },
    { name: '멀미', color: RED, line: soft(side, bigCut), hard: long(side, bigCut, 3) },
  ];

  g.fillStyle = PAPER; g.fillRect(0, 0, SHARE_W, SHARE_H);
  const trace = (line, a, b) => { for (let i = a; i < b; i++) g[i === a ? 'moveTo' : 'lineTo'](X(i), Y(line[i])); };
  const area = (line, a, b) => { g.beginPath(); trace(line, a, b); g.lineTo(X(b - 1), BASE); g.lineTo(X(a), BASE); g.closePath(); g.fill(); };
  g.lineCap = g.lineJoin = 'round';
  for (const k of kinds) {
    g.fillStyle = g.strokeStyle = k.color;
    g.globalAlpha = 0.14; area(k.line, 0, r.min);
    g.globalAlpha = 0.45; g.lineWidth = 5; g.beginPath();
    k.line.forEach((v, i) => { if (v > 0.015) g[i && k.line[i - 1] > 0.015 ? 'lineTo' : 'moveTo'](X(i), Y(v)); }); // 바닥에 붙은 곳은 도로 선과 겹치므로 긋지 않는다
    g.stroke();
    for (const s of k.hard) {
      g.globalAlpha = 0.3; area(k.line, s.a, s.b);
      g.globalAlpha = 1; g.lineWidth = 11; g.beginPath(); trace(k.line, s.a, s.b); g.stroke();
    }
  }
  g.globalAlpha = 1;

  // 도로와 자동차
  g.fillStyle = ROADC; g.fillRect(0, BASE, SHARE_W, SHARE_H - BASE);
  g.strokeStyle = LANE; g.lineWidth = 6; g.lineCap = 'butt'; g.setLineDash([44, 34]);
  g.beginPath(); g.moveTo(10, BASE + 48); g.lineTo(SHARE_W, BASE + 48); g.stroke(); g.setLineDash([]);

  const pill = (text, x, y, size, back, front, align = 'left') => {
    g.font = `700 ${size}px ${FONT}`;
    const w = g.measureText(text).width + size * 1.1, h = size * 1.6, left = Math.max(56, Math.min(SHARE_W - 56 - w, align === 'mid' ? x - w / 2 : align === 'right' ? x - w : x));
    g.fillStyle = back; g.beginPath(); g.roundRect(left, y, w, h, h / 2); g.fill();
    g.fillStyle = front; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(text, left + size * 0.55, y + h / 2 + size * 0.04);
    return [left, y, left + w, y + h];
  };
  // 가장 긴 조심할 구간 위에 이름표를 단다. 겹치면 위로 올린다.
  const used = [];
  for (const k of kinds) {
    const s = [...k.hard].sort((p, q) => q.n - p.n)[0];
    if (!s) continue;
    let at = s.a;
    for (let i = s.a; i < s.b; i++) if (k.line[i] > k.line[at]) at = i;
    if (k.name === '졸음') at = Math.round((s.a + s.b) / 2);
    const top = Math.min(...kinds.map((o) => Y(Math.max(...o.line.slice(Math.max(0, at - 12), at + 13)))));
    let y = top - 72;
    for (const u of used) if (Math.abs((u[0] + u[2]) / 2 - X(at)) < 130 && Math.abs(u[1] - y) < 56) y = u[1] - 60;
    used.push(pill(k.name, X(at), y, 32, k.color, '#fff', 'mid'));
  }

  // 제목
  g.fillStyle = INK; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.font = `800 38px ${FONT}`; g.fillText('꾸벅꿀렁', 60, 76);
  let size = 88;
  g.letterSpacing = '-3px';
  do g.font = `800 ${size}px ${FONT}`; while (Math.max(...card.lines.map((t) => g.measureText(t).width)) > SHARE_W - 120 && (size -= 2) > 50);
  card.lines.forEach((t, i) => g.fillText(t, 57, 184 + i * size * 1.16));
  g.letterSpacing = '0px';

  // 아래 줄: 어느 길인지와 출처
  const [, mo, d] = week.split('-').map(Number);
  g.font = `700 30px ${FONT}`; g.fillStyle = '#fff'; g.textBaseline = 'alphabetic';
  g.fillText(`${card.from}에서 ${spot.name}까지`, 60, 602);
  g.font = `500 22px ${FONT}`; g.fillStyle = '#c3ccc5'; g.textAlign = 'right';
  g.fillText(`오전 10시 출발 기준. 추천지 출처 GenRank.com, ${mo}월 ${d}일 주`, SHARE_W - 60, 601);

  g.save(); g.translate(150, BASE + 52); g.scale(2.7, 2.7); g.lineWidth = 2; g.strokeStyle = INK;
  g.fillStyle = '#fff'; let p = new Path2D('M-14 -15L-9 -25Q-8 -27 -5.5 -27H5Q7.5 -27 9 -25L15 -15Z'); g.fill(p); g.stroke(p);
  g.stroke(new Path2D('M0 -26V-15'));
  g.fillStyle = LANE; g.beginPath(); g.roundRect(-22, -16, 44, 13, 5.5); g.fill(); g.stroke();
  g.fillStyle = INK; g.strokeStyle = '#fff';
  for (const x of [-12, 12]) { g.beginPath(); g.arc(x, -3, 5, 0, 7); g.fill(); g.stroke(); }
  g.restore();
  return cv.toDataURL('image/png');
}

async function shares() {
  const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u} ${r.status}`); return r.json(); };
  const [conf, said, data] = await Promise.all([get('places.json'), get('../data/genrank.json'), get('../data/routes.json')]);
  const cards = shareCards({ conf, said, data });
  // 글꼴은 쓰는 글자만큼 나눠 받는다. 못 받으면 다른 글꼴로 그리지 말고 멈춘다.
  const text = '꾸벅꿀렁졸음멀미오전출발기준추천지출처GenRank.com,0123456789월일주에서까지 ' + cards.map((c) => c.lines.join('') + c.from + c.spot.name).join('');
  for (const w of [500, 700, 800]) if (!(await document.fonts.load(`${w} 40px ${FONT}`, text)).length) throw new Error('font not loaded');
  return cards.map((c) => ({ file: c.file, src: drawShare(c, said.week) }));
}
