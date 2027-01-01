# 자료와 페이지를 만드는 방법

앱을 써 보기만 할 때는 필요 없습니다. 실행 방법은 [README](../README.md)에 있습니다.

## 길과 땅 자료

서버를 `-AllowSave`로 켜고 `/tools/build.html`의 콘솔에서 `build()`를 부르면 길 자료를 다시 만듭니다. 이어서 `backs()`를 부르면 돌아오는 길(`data/back-*.json`)을 만듭니다. 길찾기 서버에 하나씩 천천히 물어 7분쯤 걸립니다. 땅 높이는 `relief()`, 도착지 모습은 `spots()`, 봉우리 높이는 그다음 `peaks()`로 만듭니다.

## AI 답 받아 오기

`.env.example`을 `.env`로 복사해 키를 넣은 뒤 실행합니다. `.env`는 올리지 않습니다. 환경 변수 `GENRANK_API_KEY`가 있으면 그것을 먼저 씁니다.

```powershell
node api/genrank.js
```

- `GET /api/v2/runs`: 측정이 끝난 가장 최근 주와 그 앞 주를 찾습니다. 두 주의 답을 비교해 새로 나온 목적지를 셉니다.
- `GET /api/v2/questions/{slug}/results?week=`: 국내 여행 질문 7개의 답에서 추천한 장소(`entities`)를 세고, 한 답에 어떤 장소들이 함께 나왔는지 묶고, 답 원문에서 "운전"과 "졸음"이 나온 답을 셉니다.

여행지의 이름, 입구 좌표, 뺀 곳과 이유는 `tools/places.json`에 있습니다. 배를 타야 하는 섬, 넓은 지역 이름, 여러 곳에 흩어진 유산은 뺐고, 옆에 붙은 곳은 하나로 묶었습니다. 목록에 없는 이름을 답 2편 이상이 추천하면 스크립트가 알려 줍니다. 좌표를 넣고 `build()`로 길을 다시 계산해야 목록에 나옵니다.

## 매주 자동 갱신

GenRank는 일요일에 답을 새로 잽니다. `.github/workflows/weekly.yml`이 월요일과 수요일 오전 9시 17분(한국 시각)에 답을 받고 질문별 페이지와 공유 그림까지 다시 만들어 올립니다. 깃허브가 붐비면 늦어질 수 있습니다. 달라진 것이 없으면 올리지 않고, 실패하면 지난주 자료가 그대로 남습니다.

- 저장소의 Settings > Secrets and variables > Actions에 `GENRANK_API_KEY`가 있어야 합니다.
- 바로 돌려 보려면 Actions > weekly > Run workflow를 누릅니다. `redraw`를 켜면 달라진 것이 없어도 공유 그림을 다시 그립니다.
- 목록에 없는 새 이름을 답 2편 이상이 추천하면 실행 기록에 경고로 남깁니다.

## 질문별 페이지 다시 만들기

AI 답이나 길 자료를 새로 만든 뒤에는 서버를 `-AllowSave`로 켜고 `/tools/build.html`의 콘솔에서 `pages()`를 부릅니다. `index.html`을 틀로 써서 `q/*.html`과 첫 화면의 문장과 질문 링크를 다시 씁니다. Node.js가 있으면 `node tools/pages-node.cjs`로도 됩니다. `index.html`에서 `<!--top-->`, `<!--fact-->`, `<!--picks-->`, `<!--reach-->`, `<!--asks-->`, `<!--share-->` 사이와 제목, 설명은 이 도구가 채웁니다. 목록의 시간은 오전 7시에 일어나 10시에 출발하고, 7시간 이상 잔 사람이 눈 붙이지 않고 갈 때입니다.

## 폭별로 화면 재기

서버를 켜고 `/tools/build.html`의 콘솔에서 `widths()`를 부르면 여덟 가지 화면 크기에서 넘친 것, 단추 높이, 글자 크기, 각 부분이 놓인 높이를 재어 표로 보여 줍니다. 30초쯤 걸립니다.

## 공유 그림 다시 그리기

페이지를 다시 만든 뒤에 돌립니다. 크롬이나 엣지가 있어야 합니다. 화면 없이 열어 `og/*.png` 8장을 그립니다. 그래프는 앱과 같은 계산으로 그립니다. 첫 페이지 그림은 졸린 구간이 둘로 나뉘어 모양이 잘 보이는 여수 오동도 길이고(`tools/share.js`의 `HOME`), 질문별 그림은 그 질문에서 졸리기 쉬운 시간이 가장 긴 길입니다. 고른 목적지와 다를 수 있어 그림에는 어느 길인지 적지 않고 예시라고 적습니다. 그림의 글이나 졸음 계산을 바꿨으면 `tools/pages.js`의 `DRAWN`을 하나 올리고 페이지도 다시 만듭니다. 미리 보려면 `/tools/share.html`을 엽니다.

```
powershell -ExecutionPolicy Bypass -File tools/share.ps1
```

## 공개 주소

앱은 `.github/workflows/pages.yml`이 GitHub Pages에 올립니다. `main`이 바뀔 때와 매주 자동 갱신이 끝난 뒤에 돕니다.

`tools/places.json`의 `site`에 적힌 공개 주소로 canonical, og:url, `sitemap.xml`을 만들고, 공유 그림 주소도 전체 주소로 적습니다. 카카오톡 같은 곳은 전체 주소여야 그림을 가져갑니다. 주소가 바뀌면 `site`를 고치고 `pages()`를 다시 부릅니다.

## 저장하는 것

센 값과 함께 나온 장소 묶음만 `data/genrank.json`에 넣고, 답 원문은 올리지 않는 `.cache/`에 둡니다. 받지 못하면 이전 주 자료를 그대로 씁니다.
