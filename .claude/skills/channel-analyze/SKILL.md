---
name: channel-analyze
description: "YouTube Shorts 채널 성과 분석 및 개선안 도출 시 사용. '채널 분석해줘', '조회수 왜 낮아', '어떤 카테고리가 잘 돼', '경쟁 채널 비교', '다음에 뭐 만들지', '채널 성장 전략' 등 채널 현황 파악 및 콘텐츠 전략 수립 요청 시 반드시 이 스킬을 사용할 것."
---

# 채널 분석 스킬

채널 성과 데이터를 수집하고 Claude로 전략적 개선안을 도출한다.

## Phase 1: 데이터 수집

다음 API를 순서대로 호출한다.

```bash
# 1. 채널 성과 분석 (analytics 에이전트 실행)
curl -X POST https://youtube-shorts-jw.fly.dev/analytics/analyze

# 2. 분석 결과 조회
curl https://youtube-shorts-jw.fly.dev/analytics

# 3. 업로드 통계
curl https://youtube-shorts-jw.fly.dev/uploads/stats

# 4. 최근 업로드 이력 (100개)
curl "https://youtube-shorts-jw.fly.dev/uploads?take=100"
```

서버가 응답하지 않으면: `fly logs --app youtube-shorts-jw`로 상태 확인 후 사용자에게 보고.

## Phase 2: 결과 해석

수집된 데이터에서 핵심 지표를 추출한다.

**확인 항목:**
- **급락 감지** (`/analytics`의 `regression`): 최근 3개 중앙값이 이전 10개의 50% 미만이면 원인 후보(`changed`: 그림체·목소리·대본 길이)부터 판단
- **그림체·목소리 조합별 성과** (`variants`) — 한 번에 여러 요인을 바꾸지 말고 1개씩 실험
- **에이전트 제안** (`proposals`) — 매일 04:00 KST Discord로도 전송됨. 사용자가 "제안 N번 적용해"라고 하면 해당 action 실행 + WORKLOG 기록
- **시청 유지율** (`/analytics/performance`의 `avgViewPercentage`, `avgViewDurationSec`) — 100% 초과 = 반복 재생
- **대본 길이 ↔ 유지율 ↔ 조회수** (`scriptChars`, `/analytics`의 `retentionSummary`: ≤260자 vs >260자)
- 분석 에이전트가 낸 `retentionInsights`·`promptHints` — 이 지침이 다음 대본·후보 선별에 자동 주입되므로, 데이터와 맞는지 검토하고 틀렸으면 지적
- 카테고리별 평균 조회수 / 일당 조회수 / 좋아요율
- 최고 성과 영상 TOP 5 (제목 패턴 분석)
- 최저 성과 영상 (실패 원인 분류: 제목 문제 / 소재 문제 / 기술 문제)
- 성공률 (PUBLISHED / 전체)
- 업로드 시간대별 성과

## Phase 3: 개선안 도출

분석 결과를 바탕으로 즉시 실행 가능한 개선안을 제시한다.

**포맷:**
```
## 채널 현황
- 총 영상: N개 | 성공률: N% | 평균 조회수: N회

## 카테고리별 성과
[표 형식]

## 시청 유지율
- 평균 유지율 N% · 평균 시청 N초 | 짧은 대본 N% vs 긴 대본 N%
- 유지율 높은데 조회수 정체 → 첫 1~2초 스와이프 문제(훅·첫 화면) 의심 (스와이프율은 YouTube Studio에서만 확인)

## 잘 되는 것 (유지)
- ...

## 안 되는 것 (개선 필요)
- ...

## 즉시 실행 가능한 개선안 (우선순위 순)
1. ...
2. ...
3. ...

## 다음 영상 추천 주제 5개
1. [카테고리] 제목
...
```

## Phase 4: 실행 연계

개선안 중 코드 수정이 필요한 항목은 `yt-shorts-dev` 스킬로 연계한다.

예시:
- "웃긴썰 프롬프트 개선" → content-engineer 호출
- "업로드 시간 조정" → platform-engineer 호출
- "영상 자막 크기 변경" → media-engineer 호출
