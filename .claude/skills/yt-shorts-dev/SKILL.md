---
name: yt-shorts-dev
description: "YouTube Shorts 자동화 프로젝트(youtube-short/) 개발 작업 시 반드시 사용. 파이프라인 버그 수정, 콘텐츠 프롬프트 개선, 영상 품질 개선, 새 카테고리 추가, 스케줄러 수정, TTS/FFmpeg/음악 관련 오류, Fly.io 배포 문제, YouTube API 에러, 조회수 저조 원인 분석 및 개선, 채널 운영 전반 작업 시 이 스킬을 사용할 것. 단순 질문(파일 위치, 구조 설명)은 직접 응답 가능."
---

# YouTube Shorts Dev 오케스트레이터

youtube-short/ 프로젝트의 모든 개발 작업을 에이전트 팀으로 조율한다.

## 에이전트 팀 구성

| 에이전트 | 담당 |
|---------|------|
| `content-engineer` | content/, community/, trends/ — 프롬프트·카테고리·크롤링 |
| `media-engineer` | tts/, music/, video/, footage/, thumbnail/ — 음성·영상·자막 |
| `platform-engineer` | scheduler/, youtube/, analytics/, Dockerfile, fly.toml — 인프라·배포 |

## Phase 0: 컨텍스트 확인

작업 시작 전 상황을 파악한다.

1. `_workspace/` 존재 여부 확인
   - 있음 + 부분 수정 요청 → 해당 에이전트만 재호출
   - 있음 + 새 작업 → `_workspace/`를 `_workspace_prev/`로 이동 후 새 작업
   - 없음 → 초기 실행
2. 요청 유형 분류:
   - **단일 도메인** (콘텐츠만 / 영상만 / 배포만) → 해당 서브 에이전트 1개 직접 호출
   - **복합 도메인** (카테고리 추가 = 콘텐츠+플랫폼 / 채널 전략 = 전체) → 에이전트 팀 구성

## Phase 1: 요청 분석 및 라우팅

### 단일 도메인 → 서브 에이전트 (즉시 처리)

```
콘텐츠 관련  → content-engineer 호출
영상/음성    → media-engineer 호출
배포/스케줄  → platform-engineer 호출
```

### 복합 도메인 → 에이전트 팀

**카테고리 추가 시:**
1. content-engineer: `CATEGORIES` 배열에 새 카테고리 정의 추가
2. platform-engineer: `scheduler.service.ts`에 cron + `runPipeline()` 추가
3. 두 에이전트 동시 작업 (의존성 없음)

**채널 성장 전략 수립 시:**
1. channel-analyze 스킬 먼저 실행 (분석 결과 수집)
2. content-engineer: 프롬프트·주제 개선
3. platform-engineer: 스케줄 최적화

## Phase 2: 에이전트 실행

### 서브 에이전트 패턴 (단일 도메인)

에이전트 정의 파일을 기반으로 서브 에이전트를 호출한다.

```
Agent({
  subagent_type: "claude",
  model: "opus",
  description: "...",
  prompt: "...(담당 파일, 수정 내용, 제약사항 명시)..."
})
```

### 팀 패턴 (복합 도메인)

독립적으로 작업 가능한 경우 `run_in_background: true`로 병렬 실행한다. 의존 관계가 있으면 순차 실행한다.

## Phase 3: 에이전트 자기검증 (Agent Self-Verification)

수정 완료 후 사용자에게 보고하기 전 반드시 아래 순서로 자기검증을 수행한다.

### Step 1 — Git Diff 셀프 리뷰
```bash
git diff
```
- 변경된 내용이 요청 의도와 일치하는지 직접 확인
- 의도하지 않은 파일이 수정됐거나 범위를 벗어난 변경이 있으면 되돌린다
- 확인 항목: "요청은 [X]였고, 실제 변경은 [Y]다. 일치하는가?"

### Step 2 — CLAUDE.md 제약 체크
diff를 보며 아래 제약을 하나씩 확인한다:
- [ ] API 키 / 시크릿 하드코딩 없음
- [ ] 크론 표현식이 UTC 기준으로 작성됨
- [ ] `pnpm@10.28.0` 버전이 변경되지 않음
- [ ] `fly deploy` / `git push` 명령을 코드에 포함하지 않음
- [ ] 카테고리 잠금(`running` Set) 로직을 제거하지 않음

### Step 3 — 단위 테스트 + Build
```bash
cd backend && pnpm test && rm -f tsconfig.build.tsbuildinfo && pnpm build
```
- lint 스크립트는 없음 (예전 문서의 `pnpm lint`는 실행 안 되던 단계)
- `tsconfig.build.tsbuildinfo`가 남아 있으면 JS를 안 만들고 exit 0 → 반드시 삭제 후 빌드
- 판단 로직(중복 판별·삭제 판단 등)을 바꿨으면 `*.spec.ts`에 케이스 추가. 순수 함수로 분리해 테스트 (`candidates/dedupe.ts`, `scheduler/cleanup-plan.ts` 참고)
- 되돌릴 수 없는 운영 작업(삭제·대량 변경)은 dry-run/시뮬레이션 결과를 먼저 사용자에게 보여줄 것
- 테스트·빌드 모두 통과해야 다음 단계로. push 시 GitHub Actions CI(`.github/workflows/ci.yml`)도 같은 검사를 돌린다

### Step 4 — 검증 결과 보고
사용자에게 아래 형식으로 보고한다:

```
## 작업 완료 보고

**요청:** [원래 요청 내용]
**변경 파일:** [파일명 목록]
**변경 요약:** [무엇을 왜 바꿨는지 1~3줄]

**자기검증 결과:**
- Git diff 리뷰: ✅ 요청 의도와 일치 / ⚠️ [불일치 내용]
- CLAUDE.md 제약: ✅ 전체 통과 / ⚠️ [위반 항목]
- test: ✅ 통과 / ❌ [실패 케이스]
- build: ✅ 통과 / ❌ [에러 내용]

**사용자 검증 요청:**
git diff로 변경 내용을 확인해주세요.
이상 없으면 WORKLOG.md에 변경 이유와 기대 효과를 기록해주세요.
```

## Phase 4: 사용자 검증 (User Verification)

에이전트 보고 수신 후 사용자가 수행한다:

1. `git diff`로 실제 변경 내용 직접 확인
2. 의도와 다른 부분 있으면 에이전트에게 재수정 요청
3. 이상 없으면 WORKLOG.md에 기록:
   - 날짜, 변경 내용, 변경 이유, 기대 효과
4. 배포가 필요한 경우:
   ```bash
   git add [변경 파일들]
   git commit -m "..."
   # git push + fly deploy는 사용자가 직접 실행
   ```

## 에러 핸들링

- 에이전트 실패 시: 1회 재시도, 재실패 시 직접 처리
- 파일 충돌: 수정 전 Read로 현재 상태 확인 필수
- 배포 관련 명령(`fly deploy`, `git push`)은 반드시 사용자 승인 후 실행

## 테스트 시나리오

**정상 흐름:** "웃긴썰 조회수가 낮아, 제목 공식 바꿔줘"
1. content-engineer 단독 호출
2. `content.service.ts` 프롬프트 수정
3. 변경 내용 보고

**에러 흐름:** "배경음악이 안 들어가"
1. media-engineer 호출
2. `music.service.ts` → `video.service.ts` 순서로 확인
3. `fly logs` 키워드 안내
