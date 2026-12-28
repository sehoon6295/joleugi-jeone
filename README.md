# 꾸벅꿀렁: 가는 길 어디서 졸리고 어디서 멀미할까

꾸벅은 운전하는 사람의 졸음, 꿀렁은 함께 탄 사람의 멀미입니다. 가는 길 어디가 힘들지, 출발 전에 졸음 선과 멀미 선으로 보는 웹앱입니다. 평평하면 편한 길, 솟으면 힘든 길입니다.

GenRank.com 개발·영상 공모전 2027 개발 트랙에 내려고 만드는 시제품입니다.

## 하는 일

- 여행지 목록은 이번 주 AI 답이 추천한 곳입니다. GenRank의 국내 여행 질문 7개에서 답 2편 이상이 추천한 곳을 질문별로 묶어 보여 줍니다.
- 출발지, 여행지, 출발 시각을 고르면 졸음 선과 멀미 선을 그래프로 그립니다. 그 아래 도로에서 자동차를 끌면 두 선의 점이 함께 움직입니다.
- 입체 장면 두 개가 그래프와 함께 움직입니다. **달리는 길**은 흔들리는 구간에서 굽고 기울며, 졸린 구간에서 눈꺼풀이 내려옵니다. **지도**는 실제 땅 높이 위에 길과 조심할 구간을 그립니다.
- 휴게소와 졸음쉼터를 도로 아래에 점으로 찍고, 쉬어 갈 곳을 고르면 졸음 선이 내려갑니다. 달려 보기를 누르면 차가 고른 곳에 들러 15분 쉬었다 갑니다.
- 덜 흔들리는 다른 길이 있으면 알려 줍니다.
- 내 위치에서 출발하는 길도 계산합니다. 위치는 약 100m 단위로 줄여 길찾기 서버에 보냅니다.

## 계산 방법

- **멀미 선:** 길의 굽은 정도와 속도로 옆 쏠림을 구하고, 좌우로 번갈아 흔들리는 세기를 1분 단위로 냅니다. 교차로 회전은 뺍니다.
- **졸음 선:** 쉬지 않고 달린 시간, 길의 단조로움, 어젯밤 잠, 하루 중 시간대를 더합니다. 시간대는 [Horne & Reyner (1995)](https://pmc.ncbi.nlm.nih.gov/articles/PMC2548939/)의 초록에 나온 새벽 2시, 아침 6시, 오후 4시 무렵을 따랐습니다.

## 알려진 한계

- 두 선의 높이 기준은 임시로 정한 값이며, 실제 경험과 맞는지 아직 확인하지 않았습니다.
- 교통 정체, 급정거, 오르막은 들어 있지 않습니다.
- AI 답은 스크립트를 직접 돌릴 때만 새로 받습니다. 매주 자동으로 받는 기능은 아직 없습니다. 졸음과 멀미를 말한 답은 낱말이 나오는지로 셉니다.
- 달리는 장면은 실제 풍경이 아닙니다. 주변 땅 높이, 바다 쪽, 시각, 굽은 정도, 휴게소 이름은 자료를 따르고 나무와 건물, 굽이의 방향은 꾸며 그립니다.
- 3D를 못 쓰는 기기에서는 입체 장면 없이 글과 그래프만 나옵니다.
- 길찾기에 쓰는 OSRM 공개 서버는 시험용이라 멈출 수 있습니다. 주요 출발지의 길은 `data/routes.json`에 미리 계산해 두었습니다.

## 실행

Windows PowerShell에서:

```powershell
powershell -ExecutionPolicy Bypass -File tools/serve.ps1
```

그다음 http://localhost:5179 를 엽니다. 길 자료를 다시 만들 때는 `-AllowSave`를 붙여 실행하고 `/tools/build.html`에서 콘솔로 `build()`를 부릅니다. 땅 높이는 `relief()`로 만듭니다.

## AI 답 받아 오기

`.env.example`을 `.env`로 복사해 키를 넣은 뒤 실행합니다. `.env`는 올리지 않습니다. 환경 변수 `GENRANK_API_KEY`가 있으면 그것을 먼저 씁니다.

```powershell
powershell -ExecutionPolicy Bypass -File tools/genrank.ps1
```

- `GET /runs`: 측정이 끝난 가장 최근 주를 찾습니다.
- `GET /questions/{slug}/results?week=`: 국내 여행 질문 7개의 답에서 추천한 장소(`entities`)를 세고, 답 원문에서 졸음과 멀미를 말한 답을 셉니다.

여행지의 이름, 입구 좌표, 뺀 곳과 이유는 `tools/places.json`에 있습니다. 배를 타야 하는 섬, 넓은 지역 이름, 여러 곳에 흩어진 유산은 뺐고, 옆에 붙은 곳은 하나로 묶었습니다. 목록에 없는 이름을 답 2편 이상이 추천하면 스크립트가 알려 줍니다. 좌표를 넣고 `build()`로 길을 다시 계산해야 목록에 나옵니다.

센 값만 `data/genrank.json`에 넣고, 답 원문은 올리지 않는 `.cache/`에 둡니다. 받지 못하면 이전 주 자료를 그대로 씁니다.

## 파일

| 파일 | 하는 일 |
|---|---|
| `index.html`, `style.css`, `app.js` | 화면 |
| `scene.js` | 입체 장면(달리는 길, 지도) |
| `engine.js` | 멀미, 단조로움, 쉴 곳 계산 |
| `data/` | 미리 계산한 길과 길 모양, 전국 쉴 곳, 땅 높이 |
| `tools/` | 자료 만들기, 로컬 서버 |
| `WORKLOG.md` | 작업 기록 |

## 출처와 쓴 도구

- 여행지 추천 답: [GenRank.com](https://www.genrank.com/ko-kr)
- 길 계산: [OSRM](https://project-osrm.org/), 지도 자료 © [OpenStreetMap](https://www.openstreetmap.org/copyright) 기여자(ODbL)
- 땅 높이: [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/) (SRTM, ETOPO1 등)
- 입체 그림: [three.js](https://threejs.org/), 글꼴: [Pretendard](https://github.com/orioncactus/pretendard). 둘 다 jsDelivr에서 받습니다.
- 코드와 문서는 Claude Code(Claude)와 함께 만들었습니다. 주제와 방향은 사람이 정했고, 코드 작성과 시험은 AI가 했습니다.
