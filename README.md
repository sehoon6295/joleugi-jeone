# 꾸벅꿀렁: 가는 길 어디서 졸리고 어디서 멀미할까

꾸벅은 운전석의 졸음, 꿀렁은 옆자리의 멀미입니다. 가는 길 어디가 힘들지, 출발 전에 선 하나로 보는 웹앱입니다. 운전석에서는 졸음 선을, 옆자리에서는 멀미 선을 봅니다. 평평하면 편한 길, 솟으면 힘든 길입니다.

GenRank.com 개발·영상 공모전 2027 개발 트랙에 내려고 만드는 시제품입니다.

## 하는 일

- 출발지, 여행지, 출발 시각을 고르면 길을 가로선으로 그립니다.
- 휴게소와 졸음쉼터를 선 위에 점으로 찍고, 쉬어 갈 곳을 고르면 졸음 선이 내려갑니다.
- 덜 흔들리는 다른 길이 있으면 알려 줍니다.
- 내 위치에서 출발하는 길도 계산합니다. 위치는 약 100m 단위로 줄여 길찾기 서버에 보냅니다.

## 계산 방법

- **멀미 선:** 길의 굽은 정도와 속도로 옆 쏠림을 구하고, 좌우로 번갈아 흔들리는 세기를 1분 단위로 냅니다. 교차로 회전은 뺍니다.
- **졸음 선:** 쉬지 않고 달린 시간, 길의 단조로움, 어젯밤 잠, 하루 중 시간대를 더합니다. 시간대는 [Horne & Reyner (1995)](https://pmc.ncbi.nlm.nih.gov/articles/PMC2548939/)의 초록에 나온 새벽 2시, 아침 6시, 오후 4시 무렵을 따랐습니다.

## 알려진 한계

- 두 선의 높이 기준은 임시로 정한 값이며, 실제 경험과 맞는지 아직 확인하지 않았습니다.
- 교통 정체, 급정거, 오르막은 들어 있지 않습니다.
- GenRank API를 받아 오는 코드는 있지만 아직 실제 키로 돌리지 않았습니다. `data/genrank.json`의 `by`가 `hand`이면 2026-12-27 주 답을 사람이 읽고 센 값이고, `api`이면 스크립트가 받아 센 값입니다.
- 길찾기에 쓰는 OSRM 공개 서버는 시험용이라 멈출 수 있습니다. 주요 출발지의 길은 `data/routes.json`에 미리 계산해 두었습니다.

## 실행

Windows PowerShell에서:

```powershell
powershell -ExecutionPolicy Bypass -File tools/serve.ps1
```

그다음 http://localhost:5179 를 엽니다. 길 자료를 다시 만들 때는 `-AllowSave`를 붙여 실행하고 `/tools/build.html`에서 콘솔로 `build()`를 부릅니다.

## AI 답 받아 오기

`.env.example`을 `.env`로 복사해 키를 넣은 뒤 실행합니다. `.env`는 올리지 않습니다. 환경 변수 `GENRANK_API_KEY`가 있으면 그것을 먼저 씁니다.

```powershell
powershell -ExecutionPolicy Bypass -File tools/genrank.ps1
```

- `GET /runs`: 측정이 끝난 가장 최근 주를 찾습니다.
- `GET /questions/{slug}/results?week=`: 여행 질문 8개의 답 원문에서 여행지, 졸음, 멀미를 말한 답을 셉니다.

센 값만 `data/genrank.json`에 넣고, 답 원문은 올리지 않는 `.cache/`에 둡니다. 받지 못하면 이전 주 자료를 그대로 씁니다.

## 파일

| 파일 | 하는 일 |
|---|---|
| `index.html`, `style.css`, `app.js` | 화면 |
| `engine.js` | 멀미, 단조로움, 쉴 곳 계산 |
| `data/` | 미리 계산한 길과 전국 쉴 곳 |
| `tools/` | 자료 만들기, 로컬 서버 |
| `WORKLOG.md` | 작업 기록 |

## 출처와 쓴 도구

- 여행지 추천 답: [GenRank.com](https://www.genrank.com/ko-kr)
- 길 계산: [OSRM](https://project-osrm.org/), 지도 자료 © [OpenStreetMap](https://www.openstreetmap.org/copyright) 기여자(ODbL)
- 코드와 문서는 Claude Code(Claude)와 함께 만들었습니다. 주제와 방향은 사람이 정했고, 코드 작성과 시험은 AI가 했습니다.
