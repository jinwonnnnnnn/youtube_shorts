# YouTube Shorts 자동화 시스템

한국어 YouTube Shorts **채널 2개**를 자동으로 만들고 올리는 풀스택 파이프라인입니다. 운영 이력·의사결정 근거는 [`WORKLOG.md`](WORKLOG.md), 작업 규칙은 [`CLAUDE.md`](CLAUDE.md)를 보세요.

| 채널 | ID | 콘텐츠 | 업로드 |
|------|----|--------|--------|
| **땃쥐노땃쥐** | `main` | 커뮤니티 썰 → AI 일러스트(검정 배경 색 선화) + 더빙 | 매일 17:00 KST |
| **월드월드** | `world` | 해외의 실제 영상 → 한국어 대본·남성 더빙·자막 | 매일 19:00 KST (12/07~12/09는 12:00 추가) |

- 백엔드: NestJS on Fly.io (`youtube-shorts-jw`), Postgres (`youtube-shorts-pg`)
- 대시보드: Vite/React on Vercel (`youtube-shorts-jw.vercel.app`) — 사이드바에서 채널 전환, `?channel=world`로 바로 열기

---

## 1. 땃쥐노땃쥐 (썰 채널)

```
05:00 KST  후보 보충 — 커뮤니티 실제 썰 수집 → Claude 선별 → 대시보드 "콘텐츠 승인"
17:00 KST  업로드
  ① 승인된 후보(없으면 커뮤니티 썰 자동 선별) → Claude 대본 (25~35초, 첫 문장 훅)
  ② TTS — OpenAI gpt-4o-mini-tts alloy 1.2배속 (일정한 속도·중성 톤), 폴백: Chirp → Google → edge-tts
  ③ Claude가 장면 프롬프트 5개 → OpenAI gpt-image-2 일러스트 5장
     그림체 lineart-color-inv: 흰 배경 색 선화 생성 → 배경·외곽선만 반전(짙은 회색 배경 + 밝은 선)
     실패 시 다크 테마 배경으로 폴백 + Discord 경고
  ④ FFmpeg 조립 (자막은 문장·절 경계에서 끊김) → YouTube 업로드 → Discord 알림
```

- 중복 방지: 업로드·삭제 이력 + 채널 실제 영상 제목, 제목 유사도(bigram Dice ≥ 0.5)
- 저조 영상 정리: **매일 06:00 KST**, 업로드 후 **7일** 지나도 300회 미만이면 삭제 (DB는 `DELETED`로 남겨 소재 중복 방지)
- 분석 에이전트: 매일 04:00 KST — 유입 경로·터진 날 간격·그림체/목소리 조합별 성과·급락 감지 → 개선 제안 Discord 전송

## 2. 월드월드 (해외 영상 채널)

```
09:00 KST  틱톡 후보 자동 찾기
  주제 8개 중 3개 무작위 (정체 미스터리·바다/동물 행동·손작업/장인·왜 굳이 관습·
  생활 꿀템·보이는 것과 다름·한국과 다른 해외 생활·해외 음식 과정)
  → Claude 검색어 → Brave 검색 `site:tiktok.com` → 영상 링크의 크리에이터 자동 등록
  → 등록 크리에이터의 최근 영상도 확인 (yt-dlp, 로그인 불필요)
  → 3만+ 조회 영상 중 Claude가 재밌고 서로 다른 소재 선별
  → 유튜브에 이미 있는 영상은 제외 (재업로드 판정 → 노출 0)
  → 썸네일·원제목으로 한국어 제목·대본 초안 → 후보 + Discord 알림

원작자 허락 → 대시보드 "허락받음 → 예약" (또는 Discord 링크) → 예약 큐(순서 변경·취소)
  크리에이터 "전체 허락" 켜면 새 영상 자동 예약

19:00 KST  예약 1번 업로드 (없으면 커먼즈 자동)
  yt-dlp 다운로드 → 초안 대본 TTS (onyx 남성 다큐 내레이터) → 원본 영상 + 흐린 배경 + 제목·자막 → 업로드
12:00 KST  (12/07~12/09만) 위키미디어 커먼즈 영상 1개
  커먼즈 재사용 가능 영상(CC0·퍼블릭 도메인·CC BY) → Claude가 포스터 보고 선택 + 그 영상을 설명하는 대본
```

- 설명란 출처: **CC BY 커먼즈 영상만** 저작자·라이선스·링크 표기 (라이선스 조건). 허락 영상·CC0·퍼블릭 도메인은 출처 문구 없음
- 유튜브 링크는 후보로 받지 않음 — 유튜브에 이미 있는 영상은 재업로드로 판정돼 노출되지 않음 (2026-12 실측)
- 판정을 피하려는 변형 편집(반전·크롭·속도 조작 등)은 하지 않음
- 저조 영상 정리: 14일 기준

## 기술 스택

| 영역 | 기술 |
|------|------|
| Backend | NestJS + TypeScript + Prisma 7 (pg adapter), @nestjs/schedule |
| Frontend | React 18 + Vite + Tailwind v4, Zustand + TanStack Query |
| AI 대본·선별·분석 | Anthropic Claude (Opus·Haiku) |
| AI 일러스트 | OpenAI gpt-image-2 |
| 음성 | OpenAI gpt-4o-mini-tts (main alloy / world onyx), 폴백 Google Chirp·Wavenet·edge-tts |
| 해외 영상 | yt-dlp (틱톡 메타·다운로드), Brave Search API, Wikimedia Commons API |
| 영상 조립 | FFmpeg (world는 720×1280, 512MB 머신에 맞춰 스레드 1) |
| 업로드·분석 | YouTube Data API v3, YouTube Analytics API (채널별 OAuth) |
| 알림 | Discord 웹훅 (업로드·실패·크레딧 부족·일러스트 폴백·후보) |
| 배포 | Fly.io (backend + Postgres) / Vercel (frontend) |
| 테스트 | node:test (순수 함수 spec, `pnpm test`) + GitHub Actions CI |

## 크론 (UTC 기준 작성, KST = UTC+9)

| KST | UTC cron | 작업 |
|-----|----------|------|
| 04:00 | `0 19 * * *` | 채널 분석 (main 전체 + world 통계) |
| 05:00 | `0 20 * * *` | 땃쥐노땃쥐 후보 보충 |
| 06:00 | `0 21 * * *` | 저조 영상 정리 (main 7일 / world 14일) |
| 09:00 | `0 0 * * *` | 월드월드 틱톡 후보 찾기 |
| 12:00 | `0 3 * * *` | 월드월드 커먼즈 업로드 (`WORLD_NOON_UNTIL`까지) |
| 17:00 | `0 8 * * *` | 땃쥐노땃쥐 업로드 |
| 19:00 | `0 10 * * *` | 월드월드 업로드 (예약 우선, 없으면 커먼즈) |

## 프로젝트 구조

```
backend/src/
├── channels.ts         # 채널 정의 (main / world) — 채널 추가 시 여기 + 전용 폴더
├── 공통
│   ├── youtube/        # 채널별 OAuth 클라이언트, 업로드·삭제·통계·유입 경로
│   ├── uploads/        # 업로드 이력 (channel 컬럼)
│   ├── tts/ video/ music/ footage/
│   ├── analytics/      # 채널별 분석, traffic.ts(터진 날), experiments.ts(급락·조합)
│   └── scheduler/      # main 파이프라인, 채널별 저조 정리, 실패 알림
├── 땃쥐노땃쥐 전용: content/ community/ candidates/ illustration/
└── 월드월드 전용: world/
    ├── world.service.ts            # 파이프라인 (커먼즈 자동 / 허락 영상)
    ├── world-candidates.service.ts # 틱톡 후보·크리에이터·예약 큐·Discord 링크
    ├── world-content.service.ts    # Claude 검색어·선별·초안
    ├── world-video.service.ts      # yt-dlp·커먼즈 다운로드, 합성
    ├── commons.ts source.ts tiktok.ts world-plan.ts  # 순수 함수 (+ .spec.ts)
frontend/src/
├── stores/channelStore.ts          # 채널 전환
├── components/WorldCandidates.tsx  # 예약 큐·크리에이터·후보
└── pages/                          # 대시보드·콘텐츠 승인·업로드 기록·채널 분석
```

## 환경변수 (`fly secrets set KEY=값 -a youtube-shorts-jw`, 값은 커밋 금지)

| 키 | 용도 |
|----|------|
| `DATABASE_URL` | Postgres |
| `ANTHROPIC_API_KEY` | Claude (크레딧 부족 시 Discord 안내) |
| `OPENAI_API_KEY` | 일러스트·TTS |
| `OPENAI_IMAGE_MODEL` (선택) | 기본 `gpt-image-2` |
| `OPENAI_TTS_VOICE` / `OPENAI_TTS_SPEED` (선택) | 전체 목소리 덮어쓰기 |
| `ILLUSTRATION_STYLE` (선택) | 기본 `lineart-color-inv` |
| `YOUTUBE_CLIENT_ID` / `YOUTUBE_CLIENT_SECRET` / `YOUTUBE_REDIRECT_URI` | OAuth |
| `YOUTUBE_REFRESH_TOKEN` | 땃쥐노땃쥐 |
| `YOUTUBE_REFRESH_TOKEN_2` | 월드월드 |
| `BRAVE_API_KEY` | 틱톡 후보 검색 |
| `PEXELS_API_KEY` `PIXABAY_API_KEY` `GOOGLE_CREDENTIALS_B64` `GOOGLE_SEARCH_*` `SERPER_API_KEY` | 소재·음악·TTS 폴백 |
| `DISCORD_WEBHOOK_URL` | 알림 |
| `ADMIN_TOKEN` | **관리자 비밀번호** — 변경 요청(POST·PATCH·DELETE)에 `x-admin-token` 헤더 필요. 대시보드는 처음 한 번 입력 |
| `WORLD_AUTO_UPLOAD=off` | 월드월드 자동 업로드 끄기 |
| `WORLD_NOON_UPLOAD=off` / `WORLD_NOON_UNTIL=YYYY-MM-DD` | 12:00 추가 업로드 끄기 / 기간 |
| `WORLD_YT_DISCOVER=on` | 유튜브 후보 찾기 (기본 꺼짐) |

### YouTube 채널 연결 (토큰 만료 시)

1. 시크릿 창에서 해당 채널 계정으로 로그인 → `https://youtube-shorts-jw.fly.dev/youtube/auth` → 채널 선택·허용
2. 표시된 `refreshToken`을 채널에 맞는 키로 저장 (1번 채널 키 덮어쓰기 주의)
   `fly secrets set YOUTUBE_REFRESH_TOKEN_2=값 -a youtube-shorts-jw`

## 주요 API

> 조회(GET)를 뺀 모든 요청은 `x-admin-token: <ADMIN_TOKEN>` 헤더가 필요해요 (Discord 예약 링크 `/world/c/…`는 자체 서명).
> 예: `curl -X POST -H "x-admin-token: $ADMIN_TOKEN" https://youtube-shorts-jw.fly.dev/world/run`

| 메서드 | 경로 | 설명 |
|--------|------|------|
| POST | `/scheduler/trigger` | 땃쥐노땃쥐 즉시 제작·업로드 |
| POST | `/scheduler/retry/:id` | 실패 재시도 (world 행은 월드월드 파이프라인으로) |
| POST | `/world/run` | 월드월드 커먼즈 영상 즉시 업로드 |
| GET / POST | `/world/candidates` · `/world/candidates/discover` | 후보 목록 / 틱톡 후보 찾기 |
| POST | `/world/candidates/add` | 틱톡·인스타·더우인 링크로 후보 추가 (유튜브 중복 경고) |
| PATCH | `/world/candidates/:id` | 예약(허락)·초안 수정 |
| POST | `/world/queue` | 예약 순서 변경 `{ids}` |
| GET / POST / PATCH | `/world/creators` | 크리에이터 목록·등록·전체 허락 |
| GET | `/uploads?channel=` · `/uploads/stats?channel=` | 업로드 이력·통계 |
| GET / POST | `/analytics?channel=` · `/analytics/analyze?channel=` | 분석 결과 / 즉시 분석 |
| POST | `/agent/cleanup?minViews=300&minAgeDays=7&channel=main&dryRun=true` | 저조 영상 정리 (미리보기) |
| DELETE | `/youtube/:videoId?channel=` | 영상 단건 삭제 + DB `DELETED` |
| POST | `/lab/style-samples?styles=` | 그림체 샘플 (10분 1회) |

## 개발·배포

```bash
cd backend && pnpm test        # 순수 함수 단위 테스트 (node:test)
rm -f tsconfig.build.tsbuildinfo && pnpm build   # 빌드 캐시가 남으면 JS가 안 나옴
./scripts/deploy.sh            # 커밋·push 안 된 상태면 중단 → 테스트 → 빌드 → fly deploy
```

- **커밋 → push → `./scripts/deploy.sh`** 순서. 커밋·push 없는 배포 금지, `fly deploy` 직접 실행 금지
- 운영 동작이 바뀌는 커밋은 `WORKLOG.md`에 같은 커밋으로 기록 (날짜별)
- pnpm `10.28.0` 고정, 크론은 UTC로 작성
- DB 마이그레이션은 컨테이너 시작 시 `prisma migrate deploy`

## 주의사항

- YouTube Data API 쿼터 10,000/일: 업로드 ~1,600, 검색 100/회 (월드월드 후보 찾기·중복 검사 포함 하루 수천)
- Fly 머신 512MB — 영상 합성은 720p·스레드 1로 메모리 ~200MB
- 인스타그램 링크는 로그인 요구로 실패할 수 있음 (틱톡·더우인 가능)
- 원작자 허락 없는 영상은 업로드하지 않음. 저작권 경고는 삭제해도 90일 유지

## 개발 하네스 (Claude Code)

`CLAUDE.md` + `.claude/agents/`(content-engineer · media-engineer · platform-engineer) + `.claude/skills/`(yt-shorts-dev · channel-analyze · send-discord는 로컬). 개발 작업은 `yt-shorts-dev`, 채널 분석은 `channel-analyze` 스킬이 담당합니다.
