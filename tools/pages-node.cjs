// 브라우저 없이 질문별 페이지를 만든다. 매주 자동 갱신(.github/workflows/weekly.yml)이 쓴다.
// 하는 일은 build.html 에서 pages() 를 부르는 것과 같다. 실행: node tools/pages-node.cjs
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');

const box = vm.createContext({});
box.window = box;
for (const f of ['engine.js', 'tools/pages.js']) vm.runInContext(read(f), box, { filename: f });

const out = box.makePages({
  template: read('index.html'),
  conf: JSON.parse(read('tools/places.json')),
  said: JSON.parse(read('data/genrank.json')),
  data: JSON.parse(read('data/routes.json')),
  backs: { seoul: JSON.parse(read('data/back-seoul.json')), jeju: JSON.parse(read('data/back-jeju.json')) },
});
fs.mkdirSync(path.join(root, 'q'), { recursive: true });
for (const [f, body] of Object.entries(out)) fs.writeFileSync(path.join(root, f), body);
console.log(`${Object.keys(out).length} pages written`);
