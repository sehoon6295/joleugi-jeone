// GenRank.com API를 불러 이번 주 AI 답을 받고, 앱이 읽는 data/genrank.json 을 만든다.
//   GET /api/v2/runs                       측정이 끝난 가장 최근 주
//   GET /api/v2/questions/{slug}/results   국내 여행 질문 7개의 답 원문과 추천한 장소
// 실행: GENRANK_API_KEY=... node api/genrank.js  (.env 파일에 적어 두어도 된다. 키는 출력하지 않는다)
// 매주 월요일과 수요일에 .github/workflows/weekly.yml 이 돌린다.
// 받은 응답은 .cache/genrank/<주>/ 에 두어 같은 주를 두 번 받지 않는다. 답 원문이라 저장소에는 올리지 않는다.
// 실패하면 data/genrank.json 을 건드리지 않아 앱은 지난주 자료로 돈다.
// 질문, 장소, 졸음을 찾는 낱말은 tools/places.json 에 있다.
const API = 'https://www.genrank.com/api/v2';

async function callApi(path, key, pause = 2200) {
  for (let turn = 1; ; turn++) {
    await new Promise((ok) => setTimeout(ok, pause)); // 분당 한도를 넘지 않게 천천히 부른다
    let code = 0;
    try {
      const res = await fetch(API + path, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(30000) });
      if (res.ok) return await res.json();
      code = res.status;
    } catch (e) { /* 끊기거나 늦으면 아래에서 다시 부른다 */ }
    if (code === 401 || code === 403) throw new Error(`GenRank refused the key (HTTP ${code}). Check GENRANK_API_KEY.`);
    if (code === 404) throw new Error(`Not found: ${path}`);
    if (turn >= 3) throw new Error(`GenRank request failed (HTTP ${code}): ${path}`);
    await new Promise((ok) => setTimeout(ok, code === 429 ? 60000 : 5000));
  }
}

const latestWeek = (runs) => runs.filter((r) => r.status === 'completed').map((r) => String(r.week_start).slice(0, 10)).sort().pop();

// 답을 센다. results 는 질문 slug 마다 /questions/{slug}/results 의 응답이다.
function countAnswers(conf, week, results) {
  const words = { total: 0, drowsy: 0, sick: 0, ship: 0 }, seen = {}, sum = {}, found = {}, asked = {}, notes = [];
  const has = (pattern, text) => new RegExp(pattern, 'i').test(text);
  for (const [slug, group] of Object.entries(conf.questions)) {
    const res = results[slug];
    if (String(res.week_start).slice(0, 10) !== week) throw new Error(`Wrong week returned for ${slug}`);
    const answers = res.responses.filter((a) => a.status === 'ok' && a.response_text);
    if (!answers.length) throw new Error(`No answers for ${slug}`);
    if (res.question.status === 'retired') notes.push(`note: ${slug} is retired, replaced by ${res.question.replaced_by}`);
    const title = res.question.text, total = answers.length;
    // 답 한 편이 추천한 장소들. 이름은 GenRank가 답에서 뽑은 entities 를 쓴다.
    const named = answers.map((a) => (a.entities || []).map((e) => e.slug).filter(Boolean));
    for (const names of named) for (const e of new Set(names)) seen[e] = (seen[e] || 0) + 1;
    const sets = named.map((names) => Object.keys(conf.places).filter((id) => conf.places[id].e.some((e) => names.includes(e))));
    const counts = {};
    for (const ids of sets) for (const id of ids) counts[id] = (counts[id] || 0) + 1;
    for (const [id, n] of Object.entries(counts)) {
      sum[id] = (sum[id] || 0) + n;
      if (found[id] && n <= found[id].n) continue;
      // 그 장소의 GenRank 페이지 주소. 이 답들에서 가장 많이 쓰인 이름으로 한다.
      const used = named.flat(), times = (e) => used.filter((x) => x === e).length;
      const e = [...conf.places[id].e].sort((a, b) => times(b) - times(a))[0];
      found[id] = { slug, group, title, n, total, e };
    }
    asked[slug] = { title, total, counts, sets };
    // 답 원문에서 졸음을 말한 답을 센다. ship 은 뱃멀미만 말한 답이다.
    for (const { response_text: text } of answers) {
      words.total++;
      if (has(conf.drowsy, text)) words.drowsy++;
      if (!has(conf.sick, text)) continue;
      words.sick++;
      if (!has(conf.sick, text.replace(new RegExp(conf.ship, 'gi'), ''))) words.ship++;
    }
  }
  // 답 2편 이상이 추천한 곳만, 질문별로 많이 추천된 곳부터
  const places = {};
  for (const slug of Object.keys(conf.questions)) {
    Object.keys(found).filter((id) => sum[id] >= 2 && found[id].slug === slug)
      .sort((a, b) => found[b].n - found[a].n || (a < b ? -1 : 1)).forEach((id) => { places[id] = found[id]; });
  }
  if (!Object.keys(places).length) throw new Error('No recommended places matched.');
  // 질문마다 추천한 답의 수와, 한 답에 함께 나온 장소들("설악산 대신 오대산은 어때요?"에 쓴다)
  const questions = {};
  for (const [slug, q] of Object.entries(asked)) {
    const counts = Object.fromEntries(Object.entries(q.counts).filter(([id]) => places[id]));
    const together = q.sets.map((ids) => ids.filter((id) => places[id])).filter((ids) => ids.length >= 2);
    if (Object.keys(counts).length) questions[slug] = { title: q.title, total: q.total, counts, together };
  }
  const known = new Set([...Object.values(conf.places).flatMap((p) => p.e), ...Object.values(conf.skip).flat()]);
  const fresh = Object.keys(seen).filter((e) => seen[e] >= 2 && !known.has(e)).sort();
  if (fresh.length) notes.push(`new names, not in places.json yet: ${fresh.join(', ')}`);
  return { data: { week, by: 'api', words, places, questions }, notes };
}

async function main() {
  const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
  const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
  let key = process.env.GENRANK_API_KEY;
  if (!key && fs.existsSync(path.join(root, '.env'))) key = (read('.env').match(/^\s*GENRANK_API_KEY\s*=\s*["']?([^"'\r\n]*?)["']?\s*$/m) || [])[1];
  if (!key) throw new Error('GENRANK_API_KEY is empty. Put it in the .env file.');
  const conf = JSON.parse(read('tools/places.json'));

  const week = latestWeek((await callApi('/runs?language=ko&scope=national&weeks=4', key)).runs);
  if (!week) throw new Error('No completed week yet.');
  const dir = path.join(root, '.cache', 'genrank', week), results = {};
  fs.mkdirSync(dir, { recursive: true });
  for (const slug of Object.keys(conf.questions)) {
    const file = path.join(dir, `${slug}.json`);
    if (fs.existsSync(file)) { results[slug] = JSON.parse(fs.readFileSync(file, 'utf8')); continue; }
    results[slug] = await callApi(`/questions/${slug}/results?language=ko&week=${week}`, key);
    fs.writeFileSync(file, JSON.stringify(results[slug]));
  }

  const { data, notes } = countAnswers(conf, week, results), out = path.join(root, 'data', 'genrank.json');
  fs.writeFileSync(`${out}.tmp`, JSON.stringify(data));
  fs.renameSync(`${out}.tmp`, out);
  for (const n of notes) console.log(process.env.GITHUB_ACTIONS ? `::warning::${n}` : n);
  console.log(`saved week ${week}, ${Object.keys(data.places).length} places, ${data.words.total} answers`);
}

if (typeof require === 'function' && require.main === module) {
  main().catch((e) => { console.error(`failed: ${e.message}\ndata/genrank.json was not changed.`); process.exitCode = 1; });
}
