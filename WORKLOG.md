# WORKLOG — YouTube Shorts 자동화 시스템

작업 이력, 의사결정 근거, 인수인계용 참고 문서.  
새 작업 전 이 파일 먼저 읽을 것.

---

## 2026-12-01 — 2번 채널 "어라운드월드"(해외 지식·실사 영상) 추가 + 대시보드 채널 전환

### 채널 2개 운영 구조
- **배경**: 사용자 요청 — 새 계정·채널 하나 더(레퍼런스: 임팩트파일 "해외 지식·문화 이야기" 재생목록: 해외의 신기한 실제 장면 + 이유 설명 내레이션). 대시보드에서 채널별로 전환
- **해결**:
  - `src/channels.ts`: `main`(땃쥐노땃쥐) / `world`(어라운드월드). 새 시크릿 키 `YOUTUBE_REFRESH_TOKEN_2` (2번 채널 OAuth, 서버에서 채널명 확인 완료)
  - Upload에 `channel` 컬럼 (마이그레이션 `20261201000000_add_upload_channel`, 기존 행은 main)
  - YouTubeService: 채널별 OAuth 클라이언트 — 업로드·삭제·썸네일·유지율·유입 경로를 채널 지정으로
  - 기존 썰 파이프라인 중복 검사·저조 정리·분석은 main만 보도록 필터. 주간 저조 정리는 채널별로 실행·Discord 보고
  - 분석: 채널별 저장(`/analytics?channel=world`). world는 통계·유입 경로만(경쟁 벤치마크·LLM 제안은 main 전용)

### 2번 채널 파이프라인 (`src/world/`)
- 매일 19:00 KST(10:00 UTC) — Claude가 해외 지식 주제·대본(180~260자)·장면별 영어 검색어 5개 생성 → TTS(alloy, 다큐 내레이터 톤) → **장면별 Pexels 세로 실사 클립을 움직이는 영상 그대로** 이어 붙이고 상단 제목·하단 자막 오버레이 → 2번 채널 업로드. 수동: `POST /world/run`. 끄기: `WORLD_AUTO_UPLOAD=off`
- 영상 소스는 재사용 허가된 Pexels만 — 레퍼런스 채널처럼 타인 영상을 내려받아 재업로드하는 방식은 저작권 문제로 채택 안 함
- 중복 주제 방지: 2번 채널 DB 제목 + 채널 실제 영상 제목을 프롬프트로 제외 + 제목 유사도 검사 후 재생성(최대 3회)
- `world-plan.ts`(순수 함수 + 테스트 4개): 장면 길이 분배, Claude 응답 검증, 오버레이 SVG. 합성 클립으로 로컬 조립 검증(1080×1920, 장면 검색 실패 시 이전 클립 재사용)

### 대시보드 채널 전환
- 사이드바 상단 채널 선택(땃쥐노땃쥐 / 어라운드월드) → 대시보드·업로드 기록·채널 분석이 선택 채널 기준, 페이지 제목 옆 채널 표시. "지금 업로드"도 채널별(world는 `/world/run`). 콘텐츠 승인은 main 전용 안내
- **결과**: 테스트 35/35, 백엔드·프론트 빌드 통과. 배포 후 첫 업로드로 실제 Pexels·업로드 확인 필요

### 2번 채널 첫 실행 실패 → 메모리 최적화
- **문제**: 첫 `/world/run`("바닷물이 분홍색인 호수의 비밀")이 장면 5개 다운로드 후 ffmpeg **OOM kill**(Fly 512MB, 배포 직후 분석과 동시 실행)
- **해결**: 출력 1080×1920 → 720×1280, ffmpeg 입력·인코더 스레드 1·lookahead 축소, Pexels 파일은 높이 1920 이하 우선. 로컬 측정 4K 원본 디코딩 530MB → 200MB, 최종 합성 196MB

### 2번 채널 실패 건 "재시도"가 1번 채널에 업로드된 사고
- **문제**: OOM으로 실패한 2번 채널 건을 업로드 기록에서 "재시도" → 기존 썰 재시도 경로(정지 프레임·onyx·main 토큰)로 제작돼 **땃쥐노땃쥐에 업로드** (lzYKi7-HyHU, 18:16 UTC)
- **원인**: `retryPipeline`이 채널을 구분하지 않음 (2번 채널 추가 시 재시도 경로 누락)
- **해결**: 재시도 대상이 main이 아니면 2번 채널 파이프라인(`WorldService.run`)으로 새로 제작

### 에이전트 오피스 페이지 제거 (사용자 요청)
- 대시보드 사이드바·라우트(`/agents`)·`AgentOfficePage.tsx` 삭제 (백엔드 진행 이벤트 게이트웨이는 그대로 — 다른 기능 영향 없음)

## 2026-11-26 — 소재 반전 필수 철회 + 목소리 중성적(alloy)·일정한 속도

### 소재 반전 필수 조건 철회 (사용자 요청)
- 11/25 `WINNING_FORMULA`에 넣은 "반전 필수·상황 나열 제외" 조건 삭제 — 기존 선별 기준으로 복귀 (11/25 배포분, 하루 만에 철회)

### 목소리: coral → alloy + 반전 부분 가속 금지 (사용자 요청)
- **문제**: 반전 대목에서 목소리가 갑자기 빨라지는 등 극적 연출이 거슬림. 여성 톤(coral)보다 중성적인 목소리 원함
- **해결**: 기본 음성 coral → alloy(OpenAI 중성 톤). 말투 지시(`instructions`)를 "lively young woman" → "처음부터 끝까지 같은 속도·에너지, 반전·펀치라인에서 빨라지거나 극적으로 바꾸지 말 것, 중성적이고 차분한 톤"으로 교체. 배속 1.2 유지
- **결과**: 11/26 업로드부터 적용 (색 선화와 동시 변경 → 성과 비교 시 함께 고려). 복귀: `fly secrets set OPENAI_TTS_VOICE=coral -a youtube-shorts-jw`

## 2026-11-25 — 실데이터 진단: 스파이크형 채널 → "터진 날" 기준 분석 + 색 선화(검정 배경) 전환

### 진단 결과 (11/23 배포 후 유입 경로 실데이터)
- **사실**: 조회수의 96%가 Shorts 피드, 검색·구독은 하루 0~30. 하루 조회수는 그날 영상이 피드에서 터졌나(1,000+)/아니냐(두 자리)로 결정
- 7~13일 가뭄은 과거에도 반복(10/05~10/16, 11/06~11/12 — 11/14 일괄 삭제 **이전**) → 일괄 삭제·채널 페널티가 원인이라는 근거 없음. 최근(11/17~) 영상들이 피드 첫 테스트를 통과 못 한 것

### 하락 판단을 "터진 날 간격"으로 교체
- **문제**: 앞뒤 5일 평균 비교(`detectChangePoint`)가 스파이크 직후를 하락으로 오판 — "10/05부터 하락"(10/04 1,802 직후), 에이전트 제안도 이 날짜를 근거로 씀
- **해결**: `traffic.analyzeHits` — 일 500+ = 터진 날, 마지막 터진 날 이후 경과일을 평소 간격(중앙값)·과거 최장 간격과 비교 → ok / dry(평소×2 초과) / drought(역대 최장 초과). 실데이터(10/23~11/21)로 테스트. 분석 페이지: 빨간 하락선 → 가로 "터짐 기준" 점선 + 상태 박스, Discord: dry/drought일 때만 경보, 에이전트 프롬프트도 구조 설명으로 교체
- **결과**: 테스트 30/30. 현재 상태 dry (마지막 11/16, 5일째, 평소 2일·최장 8일)

### 소재 선별: 반전 필수 조건 (에이전트 제안 1) — 11/26 철회
- `WINNING_FORMULA`에 "누가 + 마지막에 의미가 뒤집히는 반전" 필수, 반전 없는 상황 나열·반응 모음(방귀·악플 반응·충동구매류) 제외 — 11/17~21 저조 영상 공통점

### 색 선화(검정 배경·흰 선 + 색) 3일에 1번 실험
- **배경**: 사용자 요청 "검정 배경 흰 선 그림체에 색만 입히기". 11/18 `lineart-color-dark`(AI에 어두운 배경 직접 지시)는 칙칙해 미채택
- **해결**: `lineart-color-inv` — 흰 배경 색 선화 생성 → 무채색 픽셀(배경·선)만 반전·회색 압축(#1c1c1c/#cdcdcd), 색 채움은 유지 (`postprocess.remapColorDark`, 테스트). `IllustrationService.pickStyle()`: KST 날짜 기준 3일에 1번 실험 그림체(첫 실험일 11/27), 나머지 cute. 업로드 `visualStyle`에 기록 → 조합별 성과로 비교
- 설정 키(기본값 있음): `ILLUSTRATION_EXPERIMENT_STYLE`, `ILLUSTRATION_EXPERIMENT_EVERY`(0이면 끔)
- **후속 수정**: 배포 후 샘플에서 채색 안 된 흰 얼굴이 배경으로 판정돼 검게 반전 → 프롬프트에 피부·머리·옷 전부 채색 지시 + 무채색 판정 기준 채도 40→24
- **후속 수정 2**: 2차 샘플 — 얼굴은 해결됐으나 외곽선이 어두운 채로 남고(선화 느낌 사라짐) 흰 셔츠에 검은 얼룩 → 픽셀 단위 판정 대신 테두리에서 flood fill로 실제 배경만 반전, 배경에서 6px 이내 선(외곽선·배경 위 사물)만 밝은 회색으로, 캐릭터 안쪽 흰색·눈·단추 등은 유지 (테스트 31/31)

### 색 선화 전면 채택 (사용자 결정)
- 3차 샘플(Discord 전송) 확인 후 사용자 "이 그림체로 하자" → `ILLUSTRATION_STYLE` 기본값 cute → `lineart-color-inv`, 3일에 1번 실험은 기본 끔(`ILLUSTRATION_EXPERIMENT_EVERY` 기본 0). 11/26 업로드부터 적용
- **주의**: 11/17 선화 전면 교체 때 3연속 저조 전례. 다만 11/23 진단상 조회수는 피드 테스트(훅·소재)가 좌우 → 같은 날 적용된 반전 필수 소재와 함께 판단. 복귀: `fly secrets set ILLUSTRATION_STYLE=cute -a youtube-shorts-jw`

## 2026-11-23 — 파스텔 복귀 후에도 미회복 → 유입 경로·하락 시점 분석 + 분석 페이지 차트

### 진단 정정: 그림체·목소리가 주원인이 아니었을 가능성
- **사실**: 파스텔+coral 복귀 후 11/20 284 · 11/21 **0** · 11/22 32뷰 (복귀 전 11/14 922 · 11/15 1,202). 영상 상태는 모두 공개·재생 가능·17:01 KST 정상 게시
- **판단**: 11/20 "그림체·목소리 때문" 결론(사람·에이전트 모두)은 성급했음. 같은 시기 다른 변화 후보 — 11/14 영상 13개 일괄 삭제, 소재 구성 변화(중복 차단으로 월드스토리뱅크 감소 → 블로그 짤 위주). 원인 미확정

### 유입 경로·하락 시점 분석 (분석 에이전트)
- `analytics/traffic.ts`(순수 함수+테스트 4개): YouTube Analytics `day × insightTrafficSourceType` → Shorts 피드/검색/채널·구독/기타 일별 시리즈, 앞뒤 5일 평균 비율로 하락 시작일 + 경로별 변화 (Shorts 피드만 급감 = 피드 노출 문제, 전 경로 동반 감소 = 채널 관심 감소). 집계 지연으로 최근 2일 제외
- `analytics/events.ts`: 운영 변경 이벤트 목록(11/14 일괄 삭제, 11/15 대본 규칙, 11/17 선화+Chirp, 11/20 복귀) — 차트 표시 + 하락 시점 ±3일 이벤트를 에이전트 프롬프트·Discord에 대조. **운영 변경 시 이 파일에도 한 줄 추가**
- 에이전트 지시: 되돌렸는데 회복 안 되면 다른 원인(하락 시점·유입 경로·변경 이력) 검토

### 분석 페이지 차트
- 📈 일별 조회수 · 유입 경로 (누적 영역, 합계 라인, 점선 = 운영 변경, 빨간선 = 하락 시작, 마우스 오버 툴팁, 표로 보기) + 하락 요약 박스
- 📊 영상별 조회수 (업로드일 순 막대, 운영 변경 점선, 툴팁에 그림체·목소리·유지율)
- 의존성 추가 없이 SVG. 4색 팔레트 dataviz 검증 통과 (dark, surface #18181b — CVD·대비·밝기 대역 PASS)
- **결과**: 테스트 28/28, 백엔드·프론트 빌드 통과


## 2026-11-20 — 파스텔 복귀 + 분석 에이전트가 먼저 급락 감지·제안 (Discord) + 업로드별 그림체·목소리 기록

### 선화 3연속 급락 → 파스텔 복귀
- **문제**: 선화+Chirp 영상 11/17 78 · 11/18 249 · 11/19 45뷰 vs 파스텔+coral 11/14 922 · 11/15 1,203 (11/13 다크테마+Wavenet 1,356)
- **해결**: `ILLUSTRATION_STYLE` 기본값 cute(파스텔)로 복귀 (목소리 coral은 11/18 복귀). 색 선화 샘플은 칙칙·대비 약함(어두운 배경) / 인물 작음(밝은 배경)이라 미채택. 이후 새 스타일은 한 번에 전면 교체하지 말고 1요인씩 실험

### 분석 에이전트가 먼저 제안 (사람이 먼저 알아채던 구조 개선)
- **문제**: 급락을 사용자가 먼저 발견 ("지금 조회수가 많이 줄었다"). 에이전트는 무엇이 바뀌었는지 기록이 없어 원인 추정 불가
- **해결**:
  - Upload에 `visualStyle`·`voice` 컬럼 (마이그레이션 `20261120000000_add_upload_variant`, 11/13~11/19 로그 기반 백필). TTS가 실제 사용 목소리 라벨 반환, VideoService가 실제 비주얼(일러스트 스타일/pexels/dark-theme 폴백) 기록
  - `analytics/experiments.ts`(순수 함수+테스트 4개): 조합별 중앙값, 급락 감지(최근 3개 중앙값 < 이전 10개의 50%, 1일 미만 제외) + 원인 후보(그림체·목소리·대본 길이 변화). 실제 11/17~19 데이터로 테스트 — 급락 감지·그림체/목소리 원인 지목 확인
  - 분석 프롬프트에 조합별 성과·급락·바꿀 수 있는 설정 목록 제공 → `proposals`(근거 숫자 + 실행 명령) 생성
  - 매일 04:00 KST 분석 후 **Discord로 급락 경보 + 제안 전송**, 분석 페이지에 급락 배너·🤖 에이전트 제안·🧪 조합별 성과·표에 그림체/목소리 열
  - `channel-analyze` 스킬: 급락·조합·제안 확인, "제안 N번 적용해" 흐름
- **소재**: 도박(토토·카지노·베팅)·마약·불법 소재 제외 (11/19 "토토 할머니" — 광고 부적합·추천 불리)
- **결과**: 테스트 22/22, 백엔드·프론트 빌드 통과. 배포 후 첫 분석 — 급락 감지(최근 중앙값 78 vs 이전 1,197, 7%), 원인 후보 그림체·목소리 지목, 제안 1번 "파스텔 즉시 복귀" (사람 판단과 일치)
- **후속 수정**: 에이전트가 현재 설정을 몰라 이미 적용된 파스텔·coral·대본 길이 규칙을 재제안 → 프롬프트에 현재 적용 중인 설정·규칙 주입
- **후속 수정 2**: 프롬프트에 현재 설정을 줘도 LLM이 급락 데이터만 보고 파스텔·coral 복귀를 **또** 제안(배포 후 재분석으로 확인) → 프롬프트 의존을 버리고 코드로 처리: `revertedFactors`(급락 원인 요인이 이미 복귀됐으면 `fixApplied`로 표시 → Discord 제목 "조치 적용됨, 결과 대기"·주황색, 페이지 배너 표시), `isAlreadyApplied`(제안의 `fly secrets set K=V`가 전부 현재값이면 제거). 업로드 스케줄·카테고리 현황도 프롬프트에 제공. 테스트 24/24


## 2026-11-18 — 선화+Chirp 전환 후 조회수 급락 → 목소리 복귀 + 선화에 색

### 그림체·목소리 변경 결과 (실패)
- **문제**: 11/17·11/18 업로드(회색 선화 + Chirp 3 HD) 조회수 **76(1일)·25(2.5시간)** — 직전 파스텔 영상 11/13 1,355 · 11/14 923 · 11/15 1,201 대비 1/10 이하
- **원인(추정)**: 변경 직후 급락이라 그림체·목소리 변경이 유력. 샘플 2개라 확정은 불가, 소재 영향도 배제 못 함. Chirp 선택은 Claude가 오디오를 듣지 못한 채 일반 품질 기준으로 고른 것 → 실제 반응은 나빴음
- **해결**:
  - 목소리: 기본 `TTS_PRIMARY` chirp → **openai (coral 1.2배속, 11/14~16 사용 목소리)** — 사용자가 11/15 "4차원 친구"·11/13 "강호동" 목소리 지목. 11/13은 OpenAI 크레딧 소진으로 Google Wavenet 남성 폴백이었고 11/15는 coral(크레딧 충전 후, 로그 소실로 추정) → 원래 채널 목소리인 coral로 복귀
  - 그림체: 사용자 요청 "지금 선화에 색 입히기" → `lineart-color-dark`(짙은 회색 배경·밝은 선·2~4색 플랫 채색·점 눈 표정) 기본값, 비교용 `lineart-color-light`(따뜻한 미색 배경). 색이 있으면 반전 불가 → 배경색을 프롬프트로 직접 지정
  - `/lab/style-samples?styles=a,b`로 특정 그림체만 샘플 생성 (목소리 생략)
- **판단 기준**: 11/19~ 2~3개 성과가 여전히 100뷰대면 파스텔(cute)로 복귀 검토 (`fly secrets set ILLUSTRATION_STYLE=cute`)


## 2026-11-17 — 검증 체계(단위 테스트·CI) + 중복 방지 빈틈 수정 + 11/14 변경 결과 확인

### 운영 조치: 11/16 영상 단건 삭제 (사용자 요청)
- "교수님이 날 깨운 소리의 정체 ㅋㅋ"(8p3EzwfAM04) 1일 경과 조회수 2 → `DELETE /youtube/:videoId`로 YouTube 삭제, oEmbed 404로 확인
- ⚠️ 단건 삭제 엔드포인트는 DB 상태를 안 바꿔 업로드 기록엔 PUBLISHED로 남음 (중복 방지는 USED 후보로 유지, 분석은 0뷰 제외라 영향 없음) → 다음 수정에서 DELETED 표시 예정

### 전략: 1순위 목소리 → Google Chirp 3 HD 여성(Aoede) 1.1배속
- **배경**: "AI 티" 피드백. 기존 OpenAI coral = 영어 원어민 음색에 한국어 + 1.2배속 → 억양 어색. 사용자 기준 "무료 중 가장 한국인스럽고 덜 거슬리는 목소리, 1.1배속 이상"
- **선택 근거**: Chirp 3 HD는 Google 최신 생성형 음성(edge-tts보다 자연스러움). 월 ~7,500자 사용 → 무료 한도(보도상 월 100만 자, 공식 미확인) 없어도 월 300원 미만. 기존 채널 여성 톤 유지. ⚠️ Claude는 오디오를 직접 들을 수 없어 일반적 품질 기준으로 선택 → 사용자 청취 후 조정
- **구현**: `TTS_PRIMARY=chirp`(기본), `CHIRP_VOICE`(기본 `ko-KR-Chirp3-HD-Aoede`), `CHIRP_SPEED`(기본 1.1). 기본 속도로 합성 후 ffmpeg `atempo`로 배속(음높이 유지, API 속도 옵션 지원 여부와 무관). 폴백: Chirp → OpenAI → Google Wavenet → edge-tts
- **되돌리기**: `fly secrets set TTS_PRIMARY=openai` / 목소리 변경 `CHIRP_VOICE=ko-KR-Chirp3-HD-Charon`(남성)

### 전략: 운영 그림체 → 미니멀 선화 B (최소 표정, 짙은 회색 배경·밝은 회색 선)
- **배경**: "AI 티" 피드백 + 사용자 레퍼런스(흰 배경 검은 붓선, 얼굴 없음). 얼굴 없는 버전은 첫 화면 감정 전달이 약해 **점 눈·선 입 최소 표정 버전(B)** 선택
- **변경**: `ILLUSTRATION_STYLE` 설정(기본 `lineart-face-dark`), 생성 로그에 스타일 기록. 사용자 제안으로 **검정 배경·흰 선** — AI에 검정 배경을 직접 시키지 않고 흰 배경 선화를 생성 후 sharp로 색 반전(`postprocess.ts` + 테스트 2개). 기존 다크 톤 화면과 일관, 흰 화면 번쩍임 없음. 이후 사용자 피드백 "순수 흑백은 눈 아픔" → 배경 `#1c1c1c`(28)·선 `#cdcdcd`(205)로 선형 압축. ⚠️ sharp는 한 파이프라인에서 `linear`를 `negate`보다 먼저 적용 → 배경이 50으로 나오는 버그를 테스트가 잡음, 두 단계로 분리해 수정. 자막은 흰 글씨+두꺼운 검은 테두리+상·하단 어두운 스크림이라 흰 배경에서도 가독성 유지(코드 확인)
- **되돌리기**: `fly secrets set ILLUSTRATION_STYLE=cute` (재배포 불필요)
- **비교 기준**: 11/18 이후 업로드 vs 11/15~17(새 대본 규칙 + 파스텔) — 조회수·유지율 (분석 페이지)

### 그림체·목소리 비교 실험 엔드포인트 (`POST /lab/style-samples`)
- **배경**: 사용자 피드백 "AI 티가 너무 남". 경쟁 상위 4개(560만~1,050만 뷰) 공통점 = 첫 화면 인물 얼굴 클로즈업·강한 감정·대사 자막·상단 큰 제목. 우리는 파스텔 2등신 + 작은 서술 자막. 목소리는 OpenAI coral(영어 원어민 음색) 1.2배속
- **구현**: 같은 장면·대사로 그림체 5종(현재 cute / 한국 웹툰체 / 자연 실사풍 / 미니멀 선화 A 얼굴없음·B 최소표정 — 사용자 레퍼런스) + 목소리 5종(현재 OpenAI / OpenAI nova 1.0+원어민 말투 지시 / Google Chirp 3 HD 여·남 / edge-tts) 생성해 base64로 반환. 서버 키를 그대로 사용(로컬에 키 불필요), 10분 1회 제한(비용 보호). `IllustrationService.generate`에 style 인자 추가 — 운영 기본값 cute 유지(동작 변화 없음)
- **다음**: 사용자 선택 → 운영 스타일 교체 + 하루씩 번갈아 업로드해 스타일별 성과 비교

### 분석 에이전트 ↔ 제작 피드백 루프 + 분석 페이지 유지율 표시
- **문제**: ① 유지율 데이터를 수집하지만 분석 페이지에 안 보이고 개선안 근거로도 거의 안 쓰임 ② 분석 결과(`promptHints`)가 일반 썰 경로에만 주입 → 실제 업로드 대부분이 지나는 **승인 후보 경로(실제썰·모음)와 후보 선별에는 미반영** ③ 분석은 주 1회
- **버그 발견**: 분석이 영상 통계를 **앞 30개만** 조회 → 나머지 영상 전부 0뷰로 집계(평균·순위 왜곡, 분석 표에 0뷰 행 다수). 삭제된 영상 0뷰도 평균에 포함
- **해결**:
  - 통계 50개씩 배치로 전체 조회, 0뷰(삭제·비공개) 영상은 평균·순위·표에서 제외
  - `retention-summary.ts`(순수 함수+테스트 3개): 측정 영상 평균 유지율·시청 시간, 대본 ≤260자 vs >260자 비교
  - 분석 프롬프트에 유지율 요약·TOP7/하위5(유지율·시청 시간·대본 길이)·현재 대본 규칙 제공 → `retentionInsights`(숫자 근거 필수) 생성, `promptHints`는 규칙 안에서의 대본 지침으로
  - 피드백 루프: `promptHints`를 실제썰·모음 대본 프롬프트에, `promptHints`+`titlePatterns`를 후보 선별 프롬프트에 주입 (고정 규칙 우선)
  - 분석 크론 주 1회 → **매일 04:00 KST** (후보 생성 05:00·업로드 17:00 전)
  - 분석 페이지: 평균 유지율 카드, "🎯 시청 유지율 인사이트"(짧은/긴 대본 비교 + 발견), 표에 유지율·평균 시청·대본 길이 열, 제작 반영 지침 라벨
  - `channel-analyze` 스킬 확인 항목에 유지율·대본 길이·에이전트 지침 검토 추가
- **결과**: 테스트 16/16, 백엔드·프론트 빌드 통과 (효과는 다음 분석·업로드에서 확인)

### 11/14 변경 결과 확인
- **대본 규칙**: 11/15·11/16 대본 197자·192자(이전 350~620자), 훅으로 시작·질문으로 끝 ✅ (11/14는 337자로 약간 초과)
- **일러스트**: OpenAI 충전 후 11/16 5장 정상 생성 ✅
- **시청 유지율**: ❌ `YouTube Analytics API has not been used in project … or it is disabled` → GCP 콘솔에서 API 활성화 + `/youtube/auth` 재인증 필요 (사용자 작업)
  - 조치: 사용자가 GCP에서 YouTube Analytics API 활성화 + `/youtube/auth` 재인증 → Fly secret `YOUTUBE_REFRESH_TOKEN` 갱신 (yt-analytics.readonly 포함)
- **중복 방지 3단계(선별 프롬프트)**: 11/15 후보 생성에서 "이미 쓴 텍스트 썰 5개 제외", 후보 1개 저장 — 동작 확인

### 중복 방지 빈틈: 삭제된 영상의 썰 재등장
- **문제**: 승인 큐에 "호떡 만들었는데 삼겹살 됐네 ㅋㅋ" — 11/10 업로드 후 11/14 저조 삭제된 썰과 같은 이야기
- **원인**: ① 짤 OCR 문장이 매번 달라 본문 키 불일치 ② 짤 모음 페이지라 URL로 못 막음 ③ 저조 정리가 Upload 행을 **삭제** → "이미 쓴 소재" 기록 소실
- **해결**:
  - 제목 유사도(글자 바이그램 Dice, 상투어 제거) 추가 — 실제 제목 쌍으로 보정: 임계 0.5에서 중복 4/7 검출, 비중복 오탐 0/6 (비중복 최대 0.35)
  - 저조 정리 시 Upload 행 삭제 대신 `DELETED` 상태로 표시 (마이그레이션 `20261117000000_add_upload_deleted_status`), 중복 판별·최근 제목에 포함. 대시보드 배지 "삭제됨(저조)" + 미정의 상태 fallback(페이지 크래시 방지)
- **결과**: 운영 큐 시뮬레이션 — 호떡 썰 거절(유사도 0.78), 나머지 2개 유지(최대 0.07)

### 검증 체계 도입 (테스트 0개 → 13개, CI)
- **문제**: 테스트·CI 없음, `yt-shorts-dev` 스킬의 `pnpm lint`는 스크립트 부재로 실행 안 되던 단계 → 사실상 빌드(타입)만 검증
- **해결**:
  - 판단 로직을 순수 함수로 분리: `candidates/dedupe.ts`(URL·본문 키·제목 유사도·큐 분리), `scheduler/cleanup-plan.ts`(삭제 판단)
  - `node --test` 기반 단위 테스트 13개 (의존성 추가 없음, Node 22 타입 스트리핑): 실제 운영 제목 쌍, 통계 장애 시 전체 삭제 방지, 통계 없는 영상 비삭제, 경계값(14일·300뷰)
  - 뮤테이션 확인: 안전장치 제거·임계값 완화 시 각각 테스트 실패 → 테스트가 실제로 버그를 잡음
  - GitHub Actions CI(`backend`: 테스트+빌드, `frontend`: 빌드), `scripts/deploy.sh`에 테스트 단계 추가, 스킬 검증 단계 갱신
- **결과**: 13/13 통과, 백엔드·프론트 빌드 통과

---

## 2026-11-14 — 미푸시 운영 코드 복구 + 중복 차단 + 정리 안전장치 + 배포 가드

### 운영(11/2 배포) ↔ GitHub 코드 불일치 복구
- **문제**: GitHub 최신 커밋(10/29)과 운영 서버(11/2 배포) 코드가 달랐음. 로컬은 11/13 새로 클론 → 그대로 배포 시 운영 기능 롤백 위험
- **원인**: 10/30~11/2 작업을 `fly deploy`(로컬 작업 트리 그대로 업로드)로 배포만 하고 커밋·push 안 함. 이후 원래 작업 폴더 소실 (WORKLOG에도 기록 없음)
- **해결**: 운영 머신 `/app/dist` JS를 내려받아 로컬 빌드와 파일 단위 diff → 4개 파일(scheduler/candidates/content/community .service.ts)을 TS로 역이식. 재빌드 결과가 운영 JS와 **바이트 동일** 확인 (45개 파일)
- **복구된 운영 기능** (11/2 시점, 기록 누락분):
  - 모음 모드: `COMPILATION_MODE=on`이면 승인 후보 `COMPILATION_SIZE`(기본 3)개 → 1영상 (`generateCompilationStory`, 장면 수 = 썰수×2, 최대 8). 현재 Fly secret에 미설정 → 비활성
  - 후보 보충 크론: 주 1회 → **매일 20:00 UTC**, 승인(APPROVED) 4개 이상이면 스킵, 10개 생성
  - 텍스트 소스: 검색 결과 + **월드스토리뱅크(hobbyspace) 재추가** 병합
  - 검색 쿼리 8개 추가(소름/반전/감동/미담 등), `WINNING_FORMULA`(채널 실데이터 기반 제목·선별 공식) 프롬프트 주입
- **참고**: 로컬 `pnpm build`가 `tsconfig.build.tsbuildinfo` 잔존 시 JS를 안 만들고 exit 0 → 비교 전 반드시 삭제 (Docker 빌드는 영향 없음)

### 중복 소재 업로드 차단
- **문제**: 같은 원글로 제목만 바꿔 반복 업로드 (강호동 글 3회 10/28·11/3·11/13, 카페 알바생 2회)
- **원인**: 중복 체크가 **제목 기준**뿐. 월드스토리뱅크 글이 매일 후보로 재수집 → 기본 승인 → 다른 제목으로 재제작
- **해결** (`candidates.service.ts`):
  - 텍스트 썰(월드스토리뱅크·검색)은 **URL 1개 = 썰 1개** → 이미 업로드/사용한 URL은 후보 수집 단계에서 제외 (스케줄러 직접 생성 경로도 `filterUnusedTexts`)
  - 짤 모음 페이지(네이버 블로그 등)는 URL 하나에 여러 썰 → URL로 막지 않고 **본문 앞 60자 키**로 기존 후보와 비교
  - 승인 큐에서 꺼낼 때도 재검사 → 중복이면 `REJECTED` 자동 처리 (큐에 이미 쌓인 중복 방어)

### 승인 큐에 쌓인 중복 후보 정리 (후속 수정)
- **문제**: 대시보드 승인 큐 7개 중 6개가 이미 업로드한 썰(AV배우·단골카페·국제결혼·혼자 밥 먹던 아이)이거나 큐 안에서 서로 중복인데 "업로드 예정"으로 표시
- **원인**: 앞선 중복 차단은 ① 새 후보 수집 시 ② 큐에서 꺼낼 때만 검사 → 수정 전에 쌓인 큐는 그대로 남음. 월드스토리뱅크 메인이 매일 같은 글을 노출해 큐 안에서도 동일 URL 후보가 2개씩 생김
- **해결**: `rejectQueuedDuplicates()` — APPROVED/PENDING 큐를 오래된 순으로 훑어 이미 쓴 소재·큐 내 후순위 중복을 REJECTED 처리. 후보 생성 직후·매일 보충 크론 전·큐에서 꺼낼 때 자동 실행 + `POST /candidates/dedupe` 수동
- **결과**: 운영 데이터 시뮬레이션 — 7개 중 6개 거절, 신규 1개(공항 발권 직원) 유지
- **추가(의미 중복)**: URL·본문 키로는 "같은 이야기가 다른 사이트·다른 문장"으로 오면 못 잡음 → 후보 선별 프롬프트(`collectStoryCandidates`)에 업로드·사용·대기 썰 제목 최대 80개 전달, "같은 인물·사건이면 제외" 지시

### 저조 영상 정리 안전장치 + 가시성
- **문제**: 14일+ & 300뷰 미만 영상 52개가 삭제 안 된 채 방치. 로그 보관이 짧아 원인 미확정
- **위험 발견**: `getVideoStats` 실패를 `{}`로 삼켜 → 전 영상 0뷰로 판단 → **전부 삭제**될 수 있는 구조
- **해결**: 통계 실패 시 정리 전체 중단, 통계 없는 영상은 스킵, `POST /agent/cleanup?dryRun=true` 미리보기, 주간 정리 결과(삭제 실패 포함)를 Discord로 보고

### 조회수 정체(1,100~1,300뷰 벽) 대응 — 대본 규칙 + 시청 유지율 수집
- **문제**: 상위 영상 9개가 1,070~1,309뷰에서 정체, 좋아요율 ~0.1%. 1만 뷰 돌파 영상 없음
- **원인(진단)**: Shorts 테스트 풀(~1천 명)은 통과하나 2차 확산 실패 → 유지율·스와이프·참여 약함. 실제 대본: 매번 "나 오늘 ~ 봤는데" 도입부, 350~620자(50~80초), 펀치라인 없는 결말, 고정 아웃트로 "공감되면 좋아요~". 일러스트 유무는 결정적이지 않음 (11/13 다크테마 영상이 1일 1,309뷰로 최고 속도)
- **해결**:
  - `SHORTS_SCRIPT_RULES` 공통 주입 (실제썰·모음·일반썰 프롬프트): 첫 문장 훅(금지 도입부 목록), 180~260자(25~40초), 상황→갈등→반전 구조, 고정 아웃트로 금지 → 펀치라인 or 썰 맞춤 질문 1개. 모음 모드 35~45초·인트로 인사 금지
  - 분석 힌트(promptHints)가 "결말 충격 넣어라"로 프롬프트 금지 규칙과 충돌 → 힌트는 "참고, 규칙 우선"으로 격하
  - YouTube Analytics API `averageViewPercentage`/`averageViewDuration` 수집 → 분석 프롬프트·`/analytics/performance`에 포함. OAuth 스코프 `yt-analytics.readonly` 추가 → **재인증(/youtube/auth) + `YOUTUBE_REFRESH_TOKEN` 갱신 전까지는 수집 안 됨(graceful)**
- **결과**: (배포 후 1주 — 신규 영상 조회수·유지율로 효과 확인 예정)

### 설정: ElevenLabs TTS 폴백 제거
- **문제**: `ELEVENLABS_API_KEY`가 text_to_speech 권한 없음(401) → 10/2 이후 한 번도 성공 못 한 채 폴백 체인에서 매번 실패 로그
- **해결**: Fly secret `ELEVENLABS_API_KEY` 삭제 → 키 없으면 코드가 자동 스킵. 체인: OpenAI → Google → edge-tts

### 운영 조치: 300뷰 미만 영상 일괄 삭제 (사용자 요청)
- 기준: 조회수 300 미만 전부 (경과일 무관) — `POST /agent/cleanup?minViews=300&keepPerCategory=0&minAgeDays=0`
- dry-run 확인 후 실행 → **13개 삭제, 실패 0** (최근 14일 미만 11개 포함)
- 발견: "14일+ 300뷰 미만 52개 미삭제"는 오인. 그중 35개는 **YouTube엔 이미 없고 DB 행만 남은 것** → 분석 API가 0뷰로 표시. YouTube 삭제 권한 정상 확인 → 주간 정리 로직 자체는 동작 중이었던 것으로 판단
- 잔여: DB에만 남은 35개 행 (영상 없음) — 미정리

### WORKLOG 기준 명확화
- **문제**: 11/2 배포분이 WORKLOG에 기록 안 됨 ("의미 있는 작업" 기준이 모호, 설정 변경·운영 조치 누락)
- **해결**: CLAUDE.md 기준을 "운영 동작이 바뀌면 기록"으로 변경, 같은 커밋 포함 필수, 커밋·push 없는 배포 금지

### 배포 가드
- **문제**: 커밋 안 된 코드가 배포될 수 있음 (위 사고의 근본 원인)
- **해결**: `scripts/deploy.sh` — 미커밋 변경 / 미푸시 커밋 / main 아닌 브랜치면 배포 중단. 통과 시 `pnpm build` 후 `fly deploy`. CLAUDE.md 체크리스트에 반영

---

## 2026-10-29 — 검색(Serper/Brave) + 검색결과 짤 비전 (핵심 돌파 2)

### 배경
- Google Custom Search = 결제계정 해지/전파 지옥, 네이버 검색 API = 신규등록 막힘
- 사용자 제안 **Serper/Brave Search API** → 둘 다 즉시 작동, 카드 불필요(무료 2500/2000)
- 발견: "웃긴썰 모음" 검색 결과(티스토리/네이버블로그)는 **짤 수십 개를 모아놓은 페이지** → 텍스트 추출 X, 짤+비전 O

### 구현
- `searchResultUrls`: Serper → Brave → Google 순 폴백 (`SERPER_API_KEY`/`BRAVE_API_KEY`)
- `getSearchImages`: 검색 결과 중 크롤 가능 페이지(티스토리·네이버·루리웹·클리앙·인스티즈)에서 콘텐츠 짤 추출
  - kakaocdn/pstatic 이미지는 확장자 없이 해시로 끝남 → 호스트 기준 매칭
- `getZzalImages`: 검색짤(큐레이션, 우선) + 직접소스 짤(DC·보배·루리웹) 병합
- `downloadImageB64`(content): 호스트별 Referer (tistory/naver/ruliweb 추가)
- 짤 비전 확인 8→12개, 후보 출처 라벨을 글 도메인으로

### 검증
- 로컬 E2E: 검색짤 18개 → 비전 → "호떡 반죽 실패로 탄생한 삼겹살" 실제 썰 추출 ✓

---

## 2026-10-28 (6) — 텍스트 소스: 월드스토리뱅크 제거 → Google Custom Search

### 배경
- 월드스토리뱅크(hobbyspace) 고정 소스가 감동/정보/맛집글 위주 → 웃긴썰 적중률 낮음
- 사용자 요구: "웃긴썰 모음" 실제 구글 검색 결과에서 소스 가져오기
- 직접 구글/DDG 크롤은 봇 차단 확인 → **Google Custom Search JSON API**(무료 100/일)로 전환

### 구현
- `getTextStories`: hobbyspace 고정 크롤 제거 → `SEARCH_QUERIES`(웃긴썰 모음/개웃긴 썰 등) 중 랜덤 쿼리로 Custom Search → 결과 URL 10개 크롤 → `<p>` 한글 문단 본문 추출
- 매번 다른 검색이라 소스 다양·최신. 출처는 결과 도메인(hostname)
- 환경변수 `GOOGLE_SEARCH_API_KEY`, `GOOGLE_SEARCH_CX` (미설정 시 짤 소스만 사용, graceful)
- 짤 소스(DC·루리웹·보배)는 그대로 유지

---

## 2026-10-28 (5) — 콘텐츠 승인 큐 (대시보드에서 미리 검토 후 업로드)

### 요구
- 업로드 전 주제를 미리 뽑아 대시보드에 띄우고, 사용자가 보고 재밌으면 승인/아니면 거절

### 구현 (풀스택)
- **Prisma** `StoryCandidate` 모델 + `CandidateStatus`(PENDING/APPROVED/REJECTED/USED) + 마이그레이션
- **ContentService.collectStoryCandidates**: 실제 썰 풀(텍스트+짤)에서 topN개 선별 + 각 제목·요약 생성
- **CandidatesModule/Service/Controller**: 생성·목록·승인·거절·삭제 + `takeNextApproved`
  - 주간 자동 생성 크론(매주 월 05시 KST, 대기 3개 미만일 때)
- **SchedulerService**: runPipeline 0순위 — 승인된 후보 있으면 그걸로 제작(USED 마킹), 없으면 기존 하이브리드
- **프론트**: `콘텐츠 승인` 페이지(/candidates) — 후보 카드(제목·요약·원문·출처) + 승인/거절 버튼 + 새 후보 뽑기, 사이드바 메뉴 추가
- API: `/candidates` GET, `/candidates/generate` POST, `/candidates/:id/approve|reject` PATCH, DELETE

### 흐름
후보 자동/수동 생성 → 대시보드서 검토 → 승인 → 매일 17시 크론이 승인 후보 우선 제작 → USED

---

## 2026-10-28 (4) — 텍스트 썰 사이트 추가 (월드스토리뱅크) — 지어내기 대폭 감소

### 배경
- "지어낸 건 재미없다". 레퍼런스(짤랄라·썰치즈볼)는 실제 커뮤니티 썰 기반.
- 사용자 아이디어: 구글 "웃긴썰 모음" 검색 → 결과 소스 활용.

### 해결
- 구글 검색 결과 중 **월드스토리뱅크(story.hobbyspace.org)** 발견 — 커뮤니티 썰을 **깨끗한 텍스트**로 모아주는 사이트 (서버렌더링, vision 불필요)
- `CommunityService.getTextStories()`: 홈 → 글 링크 → `<p>` 중 한글 비율 높은 문단만 추출 → 실제 썰 텍스트
- `ContentService.pickBestStory()`: **텍스트 썰 + 짤(비전)을 합쳐** 후보 ~19개 중 가장 웃긴 것 선별 (Claude)
- 실제 콘텐츠 풀이 커져 지어내기(폴백) 비중 감소, 모두 출처 기록

### 한계/다음
- 월드스토리뱅크는 감동/정보/맛집 글도 섞임 → 선별로 거르지만 "빵 터지는 웃긴썰"만은 아님
- 레퍼런스처럼 **짧은 썰 여러 개 compilation 포맷**은 별도 큰 작업(미구현)

---

## 2026-10-28 (3) — 짤 소스 멀티화 (DC 싱글벙글 추가) + 가장 웃긴 것 선별

### 문제
- 짤 소스가 보배 유머 단일 → 다양성 부족, "첫 번째 읽히는 짤"만 써서 안 웃긴 감동글 뽑힘

### 해결
- `getZzalImages` 멀티소스화: **DC 실베 + DC 싱글벙글 + 루리웹 유머 + 보배 유머** 병렬 크롤 후 셔플
  - DC: `dccdn*.dcinside.co.kr/viewimage.php` / 루리웹: `i[1-3].ruliweb.com` / 보배: `file*.bobaedream.co.kr/humor`
  - download Referer 호스트별 동적 설정
- `extractZzalStory`: 여러 짤 병렬 비전 추출 → Claude Haiku로 **가장 웃긴 것 선별**, 다 별로면 폴백

### 막힌 소스 (기록 — 반복 방지)
- **에펨**: 봇 차단 강화("에펨코리아 보안 시스템" 페이지) — 로컬에서도 글 본문 차단. 단순 HTTP 불가 → 스크래핑 프록시 필요
- **네이트판·더쿠**: JS 렌더링 (크롤러엔 빈 페이지) → 프록시(render) 또는 헤드리스 필요
- **웃긴대학**: 리스트 파싱 추가 작업 필요

---

## 2026-10-28 (2) — 대시보드 원글 출처 컬럼

- **추가**: Upload에 `sourceUrl` 필드 (Prisma 마이그레이션 `20261028000000_add_source_url`)
- 스케줄러가 짤 원글 출처를 `sourceUrl`로 저장 (설명란 외에 전용 필드)
- 프론트 업로드 기록 테이블에 "출처" 컬럼 추가 → `원글 →` 링크 (sourceUrl 있을 때)
- 과거 영상은 sourceUrl 없음(—), 이후 짤 기반 영상부터 표시

---

## 2026-10-28 — 주간 저조 영상 자동 정리 크론

- **추가**: 매주 월 06:00 KST(일 21:00 UTC) `weeklyCleanup` 크론
- **기준**: 업로드 후 14일 경과 + 조회수 300 미만 → 자동 삭제 (keepPerCategory=0, 최근 영상은 14일 보호)
- `cleanupLowPerformingVideos(300, 0, 14)` 호출. 매번 수동 요청하던 정리를 자동화.

---

## 2026-10-27 (2) — 하이브리드: 짤 속 실제 썰을 비전으로 추출 (핵심 돌파)

### 배경
- "원글 거의 그대로" 원함. 근데 텍스트 썰 소스가 다 막힘(네이트판 JS/차단, 에펨 서버차단, DC 정치/노이즈).
- **돌파구**: 보배드림 유머 등의 "짤(이미지)"이 사실 **재밌는 텍스트 썰의 스크린샷**임을 발견. 참고 채널(썰치즈볼)도 이 방식.

### 구현 (하이브리드 = 실제 콘텐츠 + 안전한 AI 비주얼)
1. `CommunityService.getZzalImages()`: 보배 유머 글의 content 이미지 URL 수집 (`file*.bobaedream.co.kr/humor/`)
2. `ContentService.readZzal()`: OpenAI 비전(gpt-4o-mini)으로 짤 이미지 속 한국어 썰 텍스트 추출 (OCR+판단, 사진/광고/정치는 SKIP)
3. `ContentService.generateFromRealStory()`: 추출한 실제 썰을 **거의 그대로** 1인칭 나레이션으로 변환 (OCR 오타만 교정, 지어내기 금지) + 제목/태그
4. 짤에서 실제 썰 못 찾으면 → 기존 방식(싱글벙글 제목 + 각색) 폴백
5. 영상 비주얼은 그대로 AI 일러스트(실제 썰 내용을 그림) → **저작권 안전** (짤 원본 미사용)
6. 원글 출처 URL을 영상 설명 + 대시보드에 기록 (`📌 원글 출처: ...`)

### 검증
- 로컬 E2E: 보배 짤 7개 수집 → 비전 추출 → 실제 썰("함부로 못 건드리는 선수들") + 출처 URL 확인
- 비용: 영상당 비전 ~$0.02 추가 (짤 최대 10개 확인)

---

## 2026-10-27 — 썰 소재 품질 대개선 (싱글벙글 + 유튜브 바이럴 + 실소재 기반 기획)

### 문제
- 영상 썰이 안 웃김. 로그 분석: Claude가 크롤 소재 무시하고 **generic 템플릿**(테마별 주제)으로 지어냄
- DC 실베는 정치/뉴스 범벅, 보배/에펨 유머는 이미지 짤방, 클리앙은 잡담 → 재밌는 텍스트 소스 부재

### 조사 결과 (본문 크롤 시도)
- `getStories()` 본문 크롤러 구현(에펨/DC/클리앙) → **쓸 만한 텍스트 썰 소스 없음** 확인 (대부분 이미지/잡담/정치, 네이트판은 JS/차단)
- 결론: "원글 본문 그대로"는 소스 한계로 불가 → **검증된 실제 소재를 기반으로 각색**하는 방향

### 해결
1. **DC 소스 교체**: 실베(정치) → **싱글벙글 갤러리**(`m.dcinside.com/board/bungle`, 짤·썰 전문)
2. **유튜브 바이럴 소재 투입**: analytics가 수집한 경쟁사 인기 쇼츠 제목(검증된 바이럴)을 소재 풀에 추가
3. **실소재 기반 기획**: `researchConcepts`가 generic 주제 대신 실제 커뮤니티/바이럴 소재 중 가장 웃긴 걸 골라 컨셉 기획 (억지 창작 방지)
4. 본문 크롤러 인프라(`getStories`)는 유지 (향후 좋은 소스 확보 시 활용)

---

## 2026-10-26 — 일러스트 모델 긴급교체 + 그림체 B + 썰 소재 개선

### 1. gpt-image-1 퇴역 → gpt-image-1.5 (긴급)
- **문제**: OpenAI가 `gpt-image-1` 퇴역 → `does not exist` 에러 → 최근 영상 전부 다크테마 폴백 (로그 확인: 10-26 17:00 실패)
- **해결**: 기본 모델 `gpt-image-1` → `gpt-image-1.5` (신모델, `OPENAI_IMAGE_MODEL`로 전환 가능)

### 2. 그림체 B 적용 (동글동글 귀여운)
- 리서치 결과 쇼츠 바이럴 1순위 스타일(미후네 타카시 풍)로 STYLE_PREFIX 교체
- clean webtoon → cute rounded chubby cartoon, big heads, thick outlines, warm pastel

### 3. 썰 소재 개선 (진짜 재밌는 것)
- **문제**: DC 실시간베스트가 정치/뉴스 범벅(김건희·구속·폭로…), 크롤한 글도 "참고만"이라 Claude가 거의 안 씀
- **해결**:
  - 크롤 필터에 정치/뉴스/시사 키워드 제외 추가
  - Funny Stories 프롬프트: 커뮤니티 실제 인기글을 **1순위 소재**로 승격(6개 제시, "가장 웃긴 것 골라 각색"), generic 주제는 폴백
- 참고: 에펨은 Fly 데이터센터 IP에서 430 차단(로컬은 200) → 서버에선 DC·보배드림·클리앙 중심

---

## 2026-10-22 — TTS 폴백 체인 복구 (업로드 안정성)

### 문제
- 10-21 08:00 업로드 실패: OpenAI TTS 일시 장애 → ElevenLabs(401 권한없음) → Google TTS(프로젝트 빌링 비활성, `PERMISSION_DENIED`) → 더 못 가고 영상 전체 실패
- 웃긴썰은 Google이 터미널 폴백이라 edge-tts까지 못 감 → OpenAI 한 번만 삐끗하면 그날 업로드 날아감

### 해결
- Google TTS를 try/catch로 감싸고, **edge-tts를 최종 보장 폴백**으로 (무료, 빌링/키 불필요)
- 폴백 체인: OpenAI coral → ElevenLabs → Google(빌링 시) → **edge-tts**
- edge 폴백 음성을 coral(여성)과 어울리게: 스토리=`ko-KR-SunHiNeural`(여성), rate `+20%`(speed 1.2 유사)

---

## 2026-10-18 — 성장 전략 전환 + 분석 피드백 루프 버그 수정

### 배경 (데이터 분석)
- `/analytics`(Agent 4) 실측: 전체 91개 평균 48뷰, **17시 업로드가 평균 860뷰로 최고**
- 카테고리별: Funny Stories만 평균 90뷰, **이거누구잘못임?·유익한영상은 평균 0뷰**
- 조회수 100 미만 영상 26개 삭제(수동)

### 1. 업로드 시간 변경 (08시 → 17시)
- **문제**: 08:00 KST 업로드가 데이터상 저성과 시간대
- **해결**: cron `0 23 * * ...` → `0 8 * * *` (매일 17:00 KST = 08:00 UTC)

### 2. Funny Stories 집중
- **문제**: 이거누구잘못임?·유익한영상 평균 0뷰인데 주 1회씩 자동 생성 중
- **해결**: 자동 스케줄을 매일 Funny Stories 1개로 단일화. 타 카테고리는 코드 유지(수동 트리거 가능)
- getStatus() dailyUploads 5→1, CATEGORIES import 제거

### 4. 분석 에이전트 빈 값 버그 (성장 피드백 루프 단절)
- **문제**: `/analytics`의 titlePatterns·recommendedTopics·contentRecommendations·promptHints가 전부 빈 값 → 분석 결과가 ContentService에 피드백 안 됨
- **원인**: Claude `max_tokens: 1500`이 긴 한국어 JSON을 잘라 닫는 `}` 누락 → `/\{[\s\S]*\}/` 매칭 실패 → `json={}`, 게다가 에러 로깅 없어 조용히 넘어감
- **해결**: max_tokens 1500→4000, try/catch로 파싱 실패 시 stop_reason+응답 앞부분 로깅, 제어문자 제거

### README/WORKLOG 동기화
- 업로드 스케줄·파이프라인·Agent 4 설명·변경이력 최신화

---

## 2026-10-02 — 음성 자연스럽게(OpenAI TTS) + 헤더 확대 + rate limit 대응

### 음성 (TTS)
- **문제**: ElevenLabs 키가 text_to_speech 권한 없어 401 → 계속 Google Wavenet-D(로봇같음) 폴백
- **해결**: OpenAI gpt-4o-mini-tts를 1순위 추가. 사용자 선택으로 **coral 음성 + speed 1.2**
  - 폴백 순서: OpenAI → ElevenLabs → Google/Edge
  - OPENAI_TTS_VOICE / OPENAI_TTS_SPEED 환경변수로 조절 가능

### 헤더 확대
- 커뮤니티 헤더 제목 px30→px44, 태그/메타 확대 + stroke (하단 자막 대비 너무 작던 문제)

### 일러스트 rate limit
- **문제**: tier-1 gpt-image-1 분당 5장 제한 → 6장 병렬 요청 시 6번째 429 → 전체 다크 폴백
- **해결**: 장면 6→5장 + IllustrationService 429 재시도(최대 3회, 대기시간 파싱)

### E2E 검증
- youtu.be/V1aQ_Rr2VPs "판매자가 건넨 아이폰 들었는데 반전"
- 일러스트 5장 전부 생성(429 없음) + coral 음성 + 큰 헤더 확인 ✓
- 참고: 테스트 중 업로드된 저퀄 영상 2개(49sIb-_mpTg 구음성, 9lH7Lz77e6w 다크폴백)는 삭제 권장

---

## 2026-10-02 — AI 웹툰 일러스트 생성 추가 (레퍼런스 "썰 채널" 스타일)

### 배경
- **문제**: 정적 다크 테마는 레퍼런스 고퀄 썰 채널("고전 레전드 썰") 대비 밋밋
- **분석**: Playwright로 레퍼런스 영상 스크린샷 캡처 → 퀄리티 핵심은 **beat별 AI 웹툰 일러스트** + 커뮤니티 카드 헤더 (게임 배경 아님)

### 구현
- `IllustrationService` 신규: OpenAI 이미지 API(dall-e-3 기본, gpt-image-1 전환 가능) 래퍼
  - 공통 스타일 프리픽스로 일관성 유지, graceful 실패
- `ContentService.generateScenePrompts()`: 스크립트 → 6개 장면 영어 이미지 프롬프트 (Haiku)
- `ImageService.generateIllustratedFrame()`: 일러스트 full-bleed 배경 + 커뮤니티 헤더(상단 스크림) + 대형 자막(하단 스크림) 합성
- `VideoService`: 스토리 카테고리 + OPENAI_KEY + 장면프롬프트 존재 시 일러스트 경로, 아니면 다크 테마 폴백
  - 자막 청크를 시간 비례로 장면에 매핑, 일러스트는 병렬 생성
- `SchedulerService`: 스토리 카테고리에 한해 장면 프롬프트 생성 → assemble 전달

### 모델 선택 (중요)
- **계정에 dall-e-3 접근 없음** → `gpt-image-1`로 전환 (기본 모델 변경)
- gpt-image-1: `response_format` 미지원(항상 b64), `quality`(low/medium/high) 지원 → medium 기본
- 세로 사이즈: gpt-image-1 `1024x1536`

### 비용/운영
- gpt-image-1 medium 1024x1536 × 6장 ≈ $0.3~0.4/영상 (1영상/일 → 월 ~$10)
- OPENAI_API_KEY: Fly secret + 로컬 .env 등록 (하드코딩 금지)
- 크레딧 없거나 생성 실패 시 자동으로 다크 테마 폴백 (안전)

### E2E 검증 (실제 업로드)
- youtu.be/49sIb-_mpTg "중고 노트북 사러 갔는데 할머니한테 포섭당함 ㅋㅋㅋ"
- Playwright로 업로드 영상 캡처 확인 → 레퍼런스급 웹툰 일러스트 + 커뮤니티 헤더 + 대형 자막 정상
- 한복 할머니·청년 캐릭터가 장면마다 일관되게 등장 (품질 대폭 향상)
- 한계: gpt-image-1은 장면별 독립 생성이라 캐릭터 완전 일관성은 아님 (향후 reference image로 개선 여지)

---

## 2026-10-02 — 이모지 tofu 박스 수정 + 썸네일 Twemoji 합성

### 썸네일 이모지 깨짐 (01F602 코드박스)
- **문제**: 실제 업로드된 썸네일에서 😂/⚖️/💡가 "01F602" 같은 코드박스로 깨짐
- **원인**: `thumbnail.service.ts`가 이모지를 SVG `<text>`로 렌더 → Fly.io 서버에 컬러 이모지 폰트 없음
- **해결**: 이모지를 Twemoji SVG(`video/reactions/`)에서 PNG로 합성하는 방식으로 전환 (영상 프레임과 동일 방식). 💡용 `1f4a1.svg` 추가 다운로드
- **검증**: 로컬에서 썸네일 생성 → 😂/🤔 정상 렌더 확인

### 제목 이모지 tofu + 썸네일 제목 오버플로
- **문제**: 판결썰 제목의 ⚖️가 서버에서 박스로 깨지고, 긴 제목이 썸네일 캔버스 좌우로 넘침
- **원인**: 제목 표시 시 이모지 미제거 + `wrapTitle`이 긴 줄을 강제 분리 못함
- **해결**: `stripEmoji()` 추가로 제목·자막에서 이모지 제거(이모지는 별도 대형 표시). `wrapTitle` 그리디 워드랩 + 적응형 폰트(104/118px)로 오버플로 방지
- **적용**: `image.service.ts`(훅/자막), `thumbnail.service.ts`

### E2E 검증 결과 (실제 업로드)
- Funny Stories 영상 생성·업로드 성공 (youtu.be/O0HwzeIL55g) — 다크 테마 + 대형 자막 정상
- 썸네일 이모지 깨짐 발견 → 위 수정으로 해결

---

## 2026-10-02 — 영상 비주얼 전면 개편 (다크 테마)

### 스토리 카테고리 비주얼 (HookFrame + SubtitleFrame)
- **문제**: 흰 배경(#fafafa) + 커뮤니티 카드 스타일 → 슬라이드쇼처럼 보여 시청 지속률 낮음
- **원인**: 정적 흰 화면은 YouTube Shorts 알고리즘에서 시청자 이탈을 유발
- **해결**:
  - 배경: 흰색 → 다크 그라디언트 (`#0c0c14 → #181828`)
  - 카테고리별 액센트: Funny Stories `#f59e0b`(앰버), 이거누구잘못임? `#a855f7`(퍼플)
  - HookFrame: 커뮤니티 카드 헤더 제거 → 카테고리 pill(중앙상단) + Twemoji + 흰 대형 제목
  - SubtitleFrame: 복잡한 헤더 제거 → 소형 pill + 초대형 자막 `px(96)=48px`(흰색, 검정 stroke)
  - 썸네일 색상도 동일 테마로 통일
- **결과**: 시청자 시선 집중 + 폰 소화면에서 텍스트 가독성 대폭 향상

---

## 2026-10-02 — Vercel 배포 실패 수정

### frontend 빌드 오류 (vite: command not found → ERR_INVALID_THIS)
- **문제**: Vercel 배포 시 `vite: command not found` 또는 `ERR_PNPM_META_FETCH_FAIL: ERR_INVALID_THIS`
- **원인 1**: Vercel Root Directory가 레포 루트로 설정 → `frontend/vercel.json` 미인식 → framework 자동 감지로 `vite build` 직접 실행
- **원인 2**: pnpm이 npm registry fetch 시 Vercel 빌드 환경 Node.js의 undici URLSearchParams 버그로 `ERR_INVALID_THIS` 발생 (pnpm@10.28.0 + corepack 모두 동일)
- **해결**: 루트에 `vercel.json` 추가 + buildCommand를 npm으로 전환 (`cd frontend && npm install && npm run build`) — npm은 해당 undici 버그 없음
- **결과**: `frontend/package.json`에 `packageManager: pnpm@10.28.0` 추가 (로컬 개발용 유지)

---

## 2026-10-01 — 크롤링 전면 교체 + 비주얼 개선

### 크롤링
- **기존 문제**: 보배드림만 6개 크롤 성공, 판결썰 크롤 0개 (전부 시드풀 의존)
- **원인**: `Accept-Encoding: identity` → 사이트들이 gzip 응답 → 파싱 불가
- **해결**: zlib gzip/br/deflate 자동 디코딩 추가
- **소스 전면 교체**:
  - DC인사이드 베스트 (`m.dcinside.com/board/dcbest`, 모바일 UA, `subjectin` 패턴) ✅ 8개
  - DC인사이드 연애 (`m.dcinside.com/board/lovelove`, 모바일 UA) ✅ 8개 ← **판결 크롤 최초 성공**
  - 보배드림 유머/자유 (데스크탑 UA) ✅ 8개씩
  - 클리앙 모두의공원 (`m.clien.net`, `data-role="list-title-text" title` 패턴) ✅ 8개
  - 에펨코리아는 서버에서 430 차단 → 폴백 유지
- **결과**: 웃긴썰 크롤 32개, 판결 8개 (이전: 6개, 0개)
- 소스별 모바일/데스크탑 UA 분리, HTML 엔티티 디코딩, 부적절 키워드 필터 추가

### 비주얼 (isStory 카테고리)
- **HookFrame**: 카테고리 컬러 pill 태그(유머🟠/판결썰🟣) + Twemoji px(420) 중앙 배치
- **SubtitleFrame**: 슬림 헤더 + 큰 따옴표 장식(`"`) + 카테고리 색 진행바
- 배경 `white` → `#fafafa` (부드럽게)
- `letter-spacing` 추가로 가독성 개선

---

## 2026-09-30 — 1/day 전략 전환 + 스토리 카테고리 추가

### 전략 변경
- **하루 5개 → 1개** (이거누구잘못임? 기준 고품질 1개/일 전략)
- 이유: 채널 분석 결과 조회수 저조 영상(7일 50뷰 미만) 정리 필요성 확인
- 새 카테고리 추가: `이거누구잘못임?` (판결썰, 21:00 KST)
- 1/day 크론으로 단순화

### 비주얼 — 커뮤니티 스타일 도입
- Twemoji 8개 추가 (`backend/src/video/reactions/`, Apache 2.0)
- `nest-cli.json` assets 설정으로 빌드 시 `dist/video/reactions/` 자동 복사
- isStory 카테고리에 커뮤니티 게시글 스타일 SVG 프레임 생성
  - 흰 배경 + 제목 + 메타(조회수/댓글/닉네임) + Twemoji 스티커
  - 자막 프레임: 헤더 + 본문 텍스트 중앙 정렬
- `communityMeta()`: 제목 해시 기반으로 일관된 가짜 조회수/댓글 생성

### 2단계 AI 프롬프트
- 1단계: Claude Haiku (리서치 + 컨셉)
- 2단계: Claude Sonnet (스크립트 + SEO)
- 커뮤니티 크롤 결과를 시드로 전달

### API 추가
- `DELETE /agent/cleanup` — 저조 영상 정리 엔드포인트

---

## 2026-07-31 — 채널 분석 기반 최적화

### 변경 내용

**카테고리 삭제: Health & Fitness (07:00 KST 슬롯)**
- 이유: 채널 분석 결과 경쟁 채널이 실제 운동 시연 영상으로 평균 1,455만뷰 기록
- AI 텍스트 자동화로 운동 시연 콘텐츠 경쟁 불가 (콘텐츠 유형 자체가 다름)
- 하루 업로드 6개 → **5개**로 감소
- 삭제된 파일 참조: `CATEGORIES` 배열, `scheduler.service.ts` uploadHealth() 크론, `AFFILIATE_LINKS`, `CATEGORY_ID_MAP`, `THEME` 객체

**프롬프트 개선: 카테고리별 제목 공식 추가**
- 분석 근거: 조회수 TOP 5 공통 패턴 분석
  - Funny Stories 1위(2,414뷰): "헬스장에서 목격한 거 실화임? 결말 보고 빵 터짐"
  - Finance 3위(850뷰): "체크카드 쓰면 손해라고요? 신용카드랑 이렇게 다릅니다"
- 각 카테고리 제목 공식:
  - Finance Tips: `구체적 금액 + "모르면 손해"` (예: "연 200만원 세금 0원?!")
  - Life Hacks: `"의외로 모르는" + "X분 만에"` 패턴
  - Quick Facts: `"실수로 발명됐는데"` + 충격 사실
  - AI & Technology: 도구명 명시 + `"몰랐으면 큰일 날뻔"` 패턴
  - Funny Stories: `[장소]에서 [사람]이 [충격 행동] 실화임? 결말 [감정]`

**서브토픽 개선**
- Finance Tips: 막연한 주제 → 구체적 금액 포함 (예: "ISA 계좌 절세 활용법" → "ISA 계좌로 세금 연 200만원 아끼기")
- AI & Technology: 도구명 + 즉시 효과 (예: "무료 AI 도구 TOP 5" → "ChatGPT로 업무 시간 하루 2시간 줄이기")
- Funny Stories: 서브토픽 15개 → 20개로 확대 (다양성 증가)

---

## 2026-07-27 — Discord 알림 수정 + 음성 남성으로 변경

### 문제
- Discord 알림이 오지 않음
- Funny Stories 목소리가 여성으로 들림

### 원인 및 해결

**Discord**: `DISCORD_WEBHOOK_URL` 시크릿이 빈 값으로 설정돼 있었음
- `fly secrets set DISCORD_WEBHOOK_URL="..."` 로 재설정
- 추가로 `notifyDiscord()`에 타임아웃(10s), 에러 시 resolve() 누락 버그 수정
- 로그 추가: "Discord 알림 시도 (URL 존재: true/false)"

**음성 성별**: `ko-KR-Neural2-B`가 여성 음성이었음
- 한국어 Neural2-D는 존재하지 않음 (A=여성, B=여성에 가까움)
- `ko-KR-Wavenet-D`(남성)로 변경, pitch -2.0 적용
- 로그: "TTS 완료 (Google Wavenet-D 남성)"

---

## 2026-07-26 — 6카테고리 스케줄 복원 + Funny Stories 카테고리 추가

### 추가된 것
- Funny Stories 카테고리 (20:00 KST 고정)
- Google Cloud TTS Wavenet-D 통합 (웃긴썰 전용)
- 6개 개별 @Cron 잡 복원 (07/12/19/20/21/22 KST)

### 음성 체계
| 카테고리 | TTS | 음성 | 비용 |
|---------|-----|------|------|
| Funny Stories | Google Cloud TTS | ko-KR-Wavenet-D (남성) | 유료 (분당 ~$0.016) |
| 나머지 전체 | Edge TTS | ko-KR-HyunsuNeural | 무료 |

### Google TTS 자격증명
- `GOOGLE_CREDENTIALS_B64` 환경변수 (base64 인코딩된 서비스 계정 JSON)
- `fly secrets set GOOGLE_CREDENTIALS_B64="$(base64 -i credentials.json)"` 로 설정

---

## 2026-07-23 — 주요 버그 수정 세션

### 수정된 버그들

**bgf_22.png 프레임 미생성 버그**
- 원인: FFmpeg `-ss` after `-i` 방식은 끝부분 seek 시 파일 생성 없이 exit code 0 반환
- 해결: `extractFrameAt()`에 파일 존재 확인 추가 → 실패 시 t=0으로 재시도
- 추가로 `safeSeek()` 함수로 duration - 1초 이내로 클램핑

**영상 인코딩 12분+ 소요**
- 원인: 5개 HD 클립을 Fly.io shared CPU에서 기본 preset으로 인코딩
- 해결: `-preset ultrafast -crf 28` + 클립 최대 3개 제한

**항상 같은 주제(상사) 선택**
- 원인: `pickSubTopic()`이 `daysSinceEpoch % topics.length` → 하루 내내 같은 인덱스
- 해결: 미사용 주제 풀에서 랜덤 선택

**Claude 응답 JSON 파싱 실패**
- 원인: Funny Stories 스크립트에 이스케이프 안 된 개행문자
- 해결: 제어문자 제거 + 문자열 내 개행 이스케이프 폴백

**retry 엔드포인트 AUDIO_GENERATED 상태 거부**
- 해결: `['FAILED', 'AUDIO_GENERATED'].includes(upload.status)` 로 수정

---

## 아키텍처 핵심 참고

### 파이프라인 흐름
```
[Cron 발동] → Claude 스크립트 생성 → TTS 합성 → Pexels 영상 다운로드
→ FFmpeg 영상 조립 (자막 프레임 오버레이) → YouTube 업로드 → 썸네일 설정 → Discord 알림
```

### 중요한 설계 결정
1. **동시 실행 방지**: `this.running = new Set<string>()` — 카테고리별 잠금
2. **중복 방지**: 채널 기존 영상 50개 + DB 이력 10개를 Claude 프롬프트에 포함
3. **썸네일 실패 허용**: `try/catch`로 감싸 파이프라인 중단 방지
4. **DB keepalive**: `DbKeepaliveService`가 4분마다 `SELECT 1` (Fly.io 자동 중지 방지)
5. **Pexels 클립 최대 3개**: 인코딩 속도 vs 영상 다양성 트레이드오프

### 환경변수 체크리스트 (신규 배포 시)
```bash
fly secrets list --app youtube-shorts-jw
# 필수:
# ANTHROPIC_API_KEY, DATABASE_URL
# YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, YOUTUBE_REFRESH_TOKEN
# PEXELS_API_KEY
# GOOGLE_CREDENTIALS_B64
# DISCORD_WEBHOOK_URL
```

### 자주 쓰는 운영 명령어
```bash
# 즉시 특정 카테고리 실행
curl -X POST https://youtube-shorts-jw.fly.dev/scheduler/trigger \
  -H "Content-Type: application/json" -d '{"category": "Funny Stories"}'

# 실패 업로드 재시도
curl -X POST https://youtube-shorts-jw.fly.dev/scheduler/retry/{uploadId}

# 실시간 로그 확인
fly logs --app youtube-shorts-jw

# Discord 알림 테스트 (파이프라인 실행 후 로그에서 확인)
fly logs --app youtube-shorts-jw --no-tail | grep "Discord"

# DB 강제 시작 (자동 중지된 경우)
fly machines start --app youtube-shorts-jw-db
```

### 알려진 제한사항
- YouTube Data API 쿼터: 업로드 1회당 ~1,600 유닛 → 하루 5회가 안전한 최대치
- Fly.io shared CPU: 영상 인코딩 느림 → ultrafast preset 필수, 클립 3개 초과 금지
- Google Wavenet-D TTS: 분당 $0.016 → Funny Stories(1개/일)는 비용 미미
- edge-tts: Microsoft 서버 의존 → 간헐적 실패 가능 (재시도 로직 없음, AUDIO_GENERATED retry로 대응)

---

## 향후 개선 검토 항목

- [ ] Funny Stories 하루 2회로 확대 (채널 내 최고 성과 카테고리)
- [ ] Finance Tips에 실시간 금리/주가 데이터 연동 (더 구체적인 수치)
- [ ] 썸네일 A/B 테스트 (현재 고정 디자인)
- [ ] 영상 길이 최적화 (현재 45~55초 고정 → 카테고리별 최적 길이 연구)
- [ ] edge-tts 실패 시 자동 재시도 로직
