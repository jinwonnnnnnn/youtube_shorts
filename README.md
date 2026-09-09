# YouTube Shorts 자동화 시스템

AI가 매일 유튜브 쇼츠 영상 **4개**를 자동 생성하고 업로드하는 풀스택 자동화 파이프라인입니다.

## 동작 방식

```
매일 10:00 KST — 웃긴썰 (아침)
매일 12:00 KST — 유익한영상
매일 20:00 KST — 웃긴썰 (저녁)
매일 22:00 KST — 이거누구잘못임?
        ↓
① CommunityService → 에펨코리아·DC인사이드·보배드림·루리웹·네이트판 등 크롤링 (2시간 캐시)
        ↓
② Claude AI → 스크립트/제목/설명/태그 생성 (커뮤니티 시드 + 중복 방지: 채널 기존 영상 50개 비교)
        ↓
③ TTS 음성 합성
   - ElevenLabs eleven_multilingual_v2 (Creator 플랜 필요)
     · Funny Stories → Adam voice (밝고 에너지)
     · 이거누구잘못임? → Josh voice (차분하고 감성적)
     · 유익한영상 → Arnold voice (명확하고 신뢰감)
   - 폴백: 웃긴썰·이거누구잘못임? → Google Cloud TTS Wavenet-D / 유익한영상 → edge-tts HyunsuNeural
        ↓
④ Pexels API → 주제 관련 실사 영상 다운로드
        ↓
⑤ FFmpeg → 세로 영상(540×960, MP4) 조립
   - 문장 단위 자막 오버레이 (2줄 이내, 자연스러운 읽기 단위)
   - 배경음악 자동 믹싱 (Kevin MacLeod CC0, 음성 1.0 : 음악 0.12 볼륨)
        ↓
⑥ YouTube Data API v3 → #Shorts 업로드 + 커스텀 썸네일 설정
        ↓
⑦ Discord 웹훅 → 업로드 완료 알림 (실패 시 재인증 안내 포함)
```

## 기술 스택

| 영역 | 기술 |
|------|------|
| Backend | NestJS + TypeScript + Prisma 7 (pg adapter) |
| Frontend | React 18 + Vite + TypeScript + Tailwind v4 |
| 상태관리 | Zustand + TanStack Query |
| DB | PostgreSQL (Fly.io managed) |
| AI 스크립트 | Claude API (claude-sonnet-4-6) |
| 음성합성 | ElevenLabs eleven_multilingual_v2 (우선) / Google Cloud TTS Wavenet-D / edge-tts HyunsuNeural (폴백) |
| 배경음악 | Kevin MacLeod incompetech.com CC BY 3.0 (로컬 캐시 + FFmpeg amix) |
| 커뮤니티 크롤링 | 에펨코리아·DC인사이드·보배드림·루리웹·클리앙·네이트판 (콘텐츠 소재 발굴) |
| 영상 배경 | Pexels Video API (실사 footage 자동 다운로드) |
| 영상조립 | FFmpeg (concat demuxer + libx264 + amix 배경음악 믹싱) |
| 썸네일 | sharp (SVG → JPEG 자동 생성 후 YouTube API로 설정) |
| 업로드 | YouTube Data API v3 (googleapis) |
| 스케줄링 | @nestjs/schedule (cron) |
| 알림 | Discord 웹훅 (업로드 완료 / 재인증 필요 시) |
| 배포 | Fly.io (backend + postgres) / Vercel (frontend) |

## 업로드 스케줄 (하루 4개)

| 시간 (KST) | UTC | 카테고리 | 타겟 | 음성 |
|-----------|-----|---------|------|------|
| 10:00 | 01:00 | 웃긴썰 — 아침 | 20-30대 | ElevenLabs Adam (폴백: Google Wavenet-D) |
| 12:00 | 03:00 | 유익한영상 | 20-40대 | ElevenLabs Arnold (폴백: edge-tts HyunsuNeural) |
| 20:00 | 11:00 | 웃긴썰 — 저녁 | 20-30대 | ElevenLabs Adam (폴백: Google Wavenet-D) |
| 22:00 | 13:00 | 이거누구잘못임? | 20-30대 | ElevenLabs Josh (폴백: Google Wavenet-D) |

### 카테고리별 포맷

**웃긴썰 (Funny Stories)**
- 커뮤니티 베스트글 스타일 1인칭 실화 나레이션
- 오프닝: "야 나 오늘 진짜 황당한 거 겪었는데"
- 구조: 내 상황 설명 → 황당한 전개 → 반전/결말
- 제목 공식: 30자 이내, `[장소]에서 겪은 거 실화임? 😂`
- 마무리: "공감되면 좋아요 눌러요~"
- 소재: DC인사이드, 에펨코리아 핫게, 보배드림 유머 스타일

**이거누구잘못임?**
- 연애·데이트 갈등 1인칭 판결 포맷
- 오프닝: "야 나 진짜 이게 맞는건지 모르겠어서"
- 구조: 1인칭으로 상황 설명 → 두 입장 공정하게 제시 → "님들 생각은 어때요?"
- 제목 공식: 30자 이내, `[갈등 상황] 이거누구잘못임? ⚖️`
- 소재: 데이트 비용, 연락 패턴, 이성친구 갈등, 기념일, SNS 갈등 등
- 소재 출처: 네이트판, DC 연애갤, 에펨코리아 연애게시판

**유익한영상**
- 재테크·심리학·과학·역사 꿀팁 정보형
- 제목 공식: 30자 이내, 구체적 수치 + 충격 사실 포함
- 첫 문장에 충격/숫자로 시선 잡기, 구체적 수치 2개 이상
- 마무리: "좋아요와 구독 부탁드려요!"

> **제목 규칙 (공통)**: 30자 이내, 제목에 `#Shorts` 미포함 (설명에만 삽입)

## 배경음악 (MusicService)

파이프라인 실행마다 카테고리에 맞는 Kevin MacLeod CC BY 3.0 트랙을 자동으로 배경에 삽입합니다.

| 카테고리 | 분위기 | 트랙 예시 |
|---------|--------|---------|
| Funny Stories | 경쾌·업비트 | Carefree, Monkeys Spinning Monkeys |
| 이거누구잘못임? | 피아노·감성 | Fluidscape, At Rest |
| 유익한영상 | 잔잔·집중 | Gymnopedie No 1, At Rest |

- 트랙은 로컬에 캐시되어 반복 다운로드 없이 재사용됩니다
- FFmpeg `amix` 필터로 음성(1.0) + 음악(0.12) 볼륨 믹싱
- 영상 설명에 `Music by Kevin MacLeod (incompetech.com)` 자동 포함
- 배경음악 실패 시 영상 진행에 영향 없음 (음악 없이 계속)

## 컨텐츠 발굴 (CommunityService)

파이프라인 실행마다 국내 커뮤니티에서 소재를 수집해 Claude 프롬프트에 주입합니다.

| 사이트 | 용도 |
|--------|------|
| 에펨코리아 핫게 | 웃긴썰 소재 |
| 에펨코리아 연애게시판 | 판결썰 소재 |
| DC인사이드 베스트갤 | 웃긴썰 소재 |
| DC 연애갤 | 판결썰 소재 |
| 보배드림 유머 | 웃긴썰 소재 |
| 루리웹 베스트 | 웃긴썰 소재 |
| 네이트판 연애 | 판결썰 소재 |
| 클리앙 모두의공원 | 웃긴썰 소재 |

크롤링 실패 시 curated seed pool(웃긴썰 40개+, 판결썰 40개+)로 자동 폴백, 2시간 캐시.

## 프로젝트 구조

```
youtube-short/
├── backend/
│   ├── src/
│   │   ├── content/        # Claude AI 스크립트 생성 + 카테고리 정의
│   │   ├── community/      # 커뮤니티 크롤링 + 시드풀 (컨텐츠 발굴팀)
│   │   ├── music/          # 배경음악 관리 (Kevin MacLeod CC0 다운로드·캐시·믹싱)
│   │   ├── tts/            # ElevenLabs / Google Wavenet-D / edge-tts 음성 합성
│   │   ├── footage/        # Pexels API 실사 영상 다운로드 + 프레임 추출
│   │   ├── video/          # FFmpeg 영상 조립 + 배경음악 믹싱 + 자막 프레임 생성
│   │   ├── thumbnail/      # sharp 기반 커스텀 썸네일 생성
│   │   ├── youtube/        # YouTube Data API 업로드 + OAuth + 채널 조회
│   │   ├── uploads/        # 업로드 이력 CRUD
│   │   ├── scheduler/      # cron 스케줄러 + 파이프라인 실행 + Discord 알림
│   │   ├── analytics/      # 채널 성과 분석 (카테고리별 성과·경쟁사 벤치마킹)
│   │   ├── trends/         # Google Trends 트렌딩 키워드 수집
│   │   ├── agent/          # 채널 관리 AI 에이전트
│   │   └── prisma/         # PrismaService
│   ├── docker-entrypoint.sh
│   └── fly.toml
├── frontend/               # React 대시보드 (Vercel)
│   └── src/
│       ├── pages/          # DashboardPage, HistoryPage, AnalyticsPage
│       ├── components/     # UploadCard, StatusBadge, Sidebar
│       ├── hooks/          # useUploads, useSchedulerStatus
│       └── stores/         # Zustand 상태
└── README.md
```

## 환경변수

```env
# DB
DATABASE_URL=postgresql://...

# AI
ANTHROPIC_API_KEY=sk-ant-...

# TTS — ElevenLabs (Creator 플랜 이상 필요, 없으면 Google TTS로 자동 폴백)
ELEVENLABS_API_KEY=sk_...

# YouTube OAuth
YOUTUBE_CLIENT_ID=...
YOUTUBE_CLIENT_SECRET=...
YOUTUBE_REDIRECT_URI=https://youtube-shorts-jw.fly.dev/youtube/callback
YOUTUBE_REFRESH_TOKEN=...   # /youtube/auth 인증 후 발급

# Google Cloud TTS (웃긴썰·이거누구잘못임? 폴백용)
GOOGLE_CREDENTIALS_B64=...  # base64 인코딩된 서비스 계정 JSON

# Pexels (영상 배경)
PEXELS_API_KEY=...

# Discord 알림
DISCORD_WEBHOOK_URL=...
```

Fly.io 배포 시 `fly secrets set KEY=VALUE --app youtube-shorts-jw` 로 주입합니다.

## YouTube OAuth 인증 (초기 1회 / 토큰 만료 시)

```bash
# 1. 브라우저에서 접속 (OAuth 앱 게시 상태여야 토큰 영구 유지)
open https://youtube-shorts-jw.fly.dev/youtube/auth

# 2. Google 로그인 → 권한 허용
# 3. 표시된 refresh_token 저장
fly secrets set YOUTUBE_REFRESH_TOKEN=1//... --app youtube-shorts-jw
```

토큰 만료(`invalid_grant`) 시 Discord로 재인증 안내 자동 발송됩니다.

YouTube Studio → 설정 → 채널 → 기능 자격 → **중급 기능**에서 커스텀 썸네일 활성화 필요합니다.

## API 엔드포인트

| 메서드 | 경로 | 설명 |
|--------|------|------|
| POST | /scheduler/trigger | 파이프라인 즉시 실행 (`body: { category? }`) |
| POST | /scheduler/retry/:id | 실패 업로드 재시도 |
| GET | /scheduler/status | 현재 실행 상태 |
| GET | /uploads | 업로드 이력 목록 |
| GET | /uploads/stats | 통계 (성공률 등) |
| GET | /uploads/failed | 실패 목록 |
| GET | /analytics | 채널 성과 분석 |
| GET | /youtube/auth | YouTube OAuth 인증 시작 |
| GET | /youtube/callback | OAuth 콜백 |

### 수동 트리거 예시

```bash
# 유익한영상 즉시 실행
curl -X POST https://youtube-shorts-jw.fly.dev/scheduler/trigger \
  -H "Content-Type: application/json" \
  -d '{"category": "유익한영상"}'

# 웃긴썰 즉시 실행
curl -X POST https://youtube-shorts-jw.fly.dev/scheduler/trigger \
  -H "Content-Type: application/json" \
  -d '{"category": "Funny Stories"}'

# 이거누구잘못임? 즉시 실행
curl -X POST https://youtube-shorts-jw.fly.dev/scheduler/trigger \
  -H "Content-Type: application/json" \
  -d '{"category": "이거누구잘못임?"}'

# 실패 업로드 재시도
curl -X POST https://youtube-shorts-jw.fly.dev/scheduler/retry/{uploadId}
```

## 업로드 상태 흐름

```
PENDING → SCRIPT_GENERATED → AUDIO_GENERATED → VIDEO_ASSEMBLED → UPLOADING → PUBLISHED
                                                                            ↘ FAILED
```

## 중복 방지

파이프라인 시작 시 채널 기존 영상 최대 50개 제목 + DB 이력 10개를 Claude 프롬프트에 포함합니다.

## Fly.io 운영 참고

```bash
# 로그 확인
fly logs --app youtube-shorts-jw

# DB 강제 시작 (자동 중지된 경우)
fly machines start --app youtube-shorts-jw-db

# 시크릿 설정
fly secrets set KEY=VALUE --app youtube-shorts-jw

# 배포
fly deploy --app youtube-shorts-jw
```

DB keepalive 크론 (`DbKeepaliveService`)이 4분마다 `SELECT 1`을 실행하여 Fly.io Postgres 자동 중지를 방지합니다.

## 에이전트 하네스 구조

### Harness 플러그인이란?

이 프로젝트는 **[revfactory/harness](https://github.com/revfactory/harness)** — Claude Code 마켓플레이스 플러그인(v1.2.0) — 으로 에이전트 팀 아키텍처를 설계했습니다.

Harness는 "하네스 구성해줘" 한 문장으로 도메인 설명을 에이전트 팀 구조로 변환해주는 **팀 아키텍처 팩토리**입니다. 6가지 패턴 중 하나를 골라 에이전트 정의와 스킬을 자동 생성합니다.

```bash
/plugin marketplace add revfactory/harness
/plugin install harness-marketplace
# 설치 후 → "하네스 구성해줘" 한 마디로 아래 파일 전체 자동 생성
```

**6가지 아키텍처 패턴:**

| 패턴 | 설명 |
|------|------|
| **파이프라인** ← 이 프로젝트 | 순차 의존 작업 (콘텐츠 생성 → TTS → 영상 → 업로드) |
| 팬아웃/팬인 | 병렬 독립 작업 후 결과 합산 |
| 전문가 풀 | 상황별 에이전트 선택 호출 |
| 생성-검증 | 생성 후 품질 검수 루프 |
| 감독자 | 중앙 에이전트가 동적 분배 |
| 계층적 위임 | 상위→하위 재귀적 위임 |

이 프로젝트는 **파이프라인 패턴**을 채택했습니다. 오케스트레이터가 각 에이전트를 순서대로 호출하고, 앞 단계 결과가 다음 에이전트의 입력이 됩니다.

### 하네스 구성 파일 구조

Harness 플러그인이 생성한 실제 파일들입니다. 각 파일이 Claude 세션에 자동 로딩되어 에이전트 팀을 구성합니다.

```
youtube-short/
├── CLAUDE.md                              ← 세션 시작 시 자동 로딩, 트리거 규칙 등록
└── .claude/
    ├── agents/
    │   ├── content-engineer.md            ← 콘텐츠 도메인 전담 에이전트
    │   ├── media-engineer.md              ← 영상·음성 도메인 전담 에이전트
    │   └── platform-engineer.md          ← 인프라·배포 도메인 전담 에이전트
    └── skills/
        ├── yt-shorts-dev/
        │   └── SKILL.md                  ← 오케스트레이터 스킬 (개발 작업 라우팅)
        └── channel-analyze/
            └── SKILL.md                  ← 채널 분석 스킬 (성과 분석 → 전략 도출)
```

**작동 원리:**

```
"배경음악이 안 들어가" 입력
    ↓
CLAUDE.md 읽음 → yt-shorts-dev 스킬 트리거
    ↓
SKILL.md 분석: "영상 도메인 → media-engineer"
    ↓
Agent({ model: "opus", prompt: media-engineer.md + 요청 })
    ↓
media-engineer가 music.service.ts, video.service.ts 수정 → 완료 보고
```

**에이전트 오피스 — 누가 무엇을 맡는가:**

> 이 프로젝트에는 에이전트가 두 층으로 나뉩니다.
> - **하네스 에이전트** (`content-engineer` / `media-engineer` / `platform-engineer`): Claude Code 세션에서 코드를 수정하는 개발 담당자
> - **파이프라인 에이전트** (Agent 1~5): 실제 서버에서 매일 자동 실행되는 NestJS 서비스

```
┌─────────────────────────────────────────────────────────────────────────┐
│                       하네스 에이전트 (개발 조율)                         │
│                                                                         │
│  content-engineer          media-engineer         platform-engineer     │
│  ─────────────────         ──────────────         ─────────────────     │
│  콘텐츠 코드 담당            미디어 코드 담당          인프라/배포 담당       │
│                                                                         │
│  담당 파이프라인:            담당 파이프라인:          담당 파이프라인:       │
│  ┌─────────────┐           ┌─────────────┐        ┌──────────────┐     │
│  │  Agent 1    │           │  Agent 2    │        │   Agent 3    │     │
│  │ 컨텐츠발굴팀  │           │  영상제작자   │        │ 수익화연구자  │     │
│  └─────────────┘           └─────────────┘        └──────────────┘     │
│                                                   ┌──────────────┐     │
│  담당 코드:                 담당 코드:               │   Agent 4    │     │
│  content/                 tts/                   │  분석에이전트  │     │
│  community/               music/                 └──────────────┘     │
│  trends/                  footage/               ┌──────────────┐     │
│                           video/                 │   Agent 5    │     │
│                           thumbnail/             │ 채널관리에이전트│     │
│                                                  └──────────────┘     │
│                                                                        │
│                                                  담당 코드:             │
│                                                  scheduler/            │
│                                                  youtube/              │
│                                                  analytics/            │
│                                                  agent/                │
│                                                  Dockerfile, fly.toml  │
└────────────────────────────────────────────────────────────────────────┘
```

| 하네스 에이전트 | 관리하는 파이프라인 에이전트 | 담당 코드 | 핵심 제약 |
|--------------|-------------------|---------|---------|
| `content-engineer` | Agent 1 (컨텐츠 발굴팀) | content/, community/, trends/ | 제목 30자 이내, #Shorts 미포함, 1인칭 유지 |
| `media-engineer` | Agent 2 (영상제작자) | tts/, music/, footage/, video/, thumbnail/ | 음성 1.0 / 음악 0.12 비율, TTS 폴백 순서 고정 |
| `platform-engineer` | Agent 3·4·5 (업로드·분석·채널관리) + 스케줄러 | scheduler/, youtube/, analytics/, agent/, Dockerfile, fly.toml | 크론 UTC 기준, pnpm@10.28.0 고정, 시크릿 하드코딩 금지 |

---

### 패키지 구성

| 패키지 | 버전 | 역할 |
|--------|------|------|
| `@anthropic-ai/sdk` | ^0.39.0 | Claude API — 콘텐츠 생성·채널 분석 에이전트 두뇌 |
| `@nestjs/websockets` | ^11.1.28 | WebSocket 서버 (에이전트 이벤트 실시간 브로드캐스트) |
| `@nestjs/platform-socket.io` | ^11.1.28 | Socket.IO 어댑터 |
| `socket.io` | ^4.8.3 | 프론트엔드 대시보드와 실시간 에이전트 상태 통신 |

---

### 파이프라인 흐름

```
                       ╔══════════════════════════════════════════════════╗
                       ║         platform-engineer 관할 (인프라·스케줄링)    ║
                       ╠══════════════════════════════════════════════════╣
[SchedulerService — 오케스트레이터]          scheduler/scheduler.service.ts
  │  cron 4회/일 또는 POST /scheduler/trigger
  │                     ╚══════════════════════════════════════════════════╝
  │
  │  ╔═══════════════════════════════════════╗
  │  ║    content-engineer 관할 (콘텐츠)      ║
  ├─→ [Agent 1: 컨텐츠 발굴팀]               content/content.service.ts
  │     community/community.service.ts (커뮤니티 크롤링)
  │     trends/trends.service.ts (Google Trends)
  │     Claude claude-sonnet-4-6 호출
  │     → 제목 / 스크립트 / 태그 / 설명 / Pexels 쿼리
  │  ╚═══════════════════════════════════════╝
  │
  │  ╔═══════════════════════════════════════╗
  │  ║    media-engineer 관할 (영상·음성)      ║
  ├─→ [Agent 2: 영상제작자]
  │   ├── tts/tts.service.ts                  (TTS 음성 합성)
  │   ├── music/music.service.ts              (배경음악 선택·캐시)
  │   ├── footage/footage.service.ts          (Pexels footage 다운로드)
  │   ├── video/image.service.ts              (자막 프레임 PNG 생성)
  │   └── video/video.service.ts              (FFmpeg MP4 조립)
  │     → uploadId.mp4
  │  ╚═══════════════════════════════════════╝
  │
  │  ╔═══════════════════════════════════════╗
  │  ║    platform-engineer 관할 (업로드·수익)  ║
  ├─→ [Agent 3: 수익화연구자]                 youtube/youtube.service.ts
  │     thumbnail/thumbnail.service.ts (썸네일 생성·설정)
  │     쿠팡 파트너스 어필리에이트 블록 삽입
  │     → YouTube 업로드 + 썸네일 설정
  │  ╚═══════════════════════════════════════╝
  │
  └─→ Discord 웹훅 완료 알림

╔═══════════════════════════════════════╗
║  platform-engineer 관할 (분석·채널관리) ║
[Agent 4: 분석 에이전트]                     analytics/analytics.service.ts
  매주 일요일 04:00 KST (또는 온디맨드)
  YouTube Stats API → DB 이력 → Claude 통합 분석
  → 카테고리별 성과 / 경쟁사 벤치마킹 / 다음 콘텐츠 주제 5개

[Agent 5: 채널 관리 에이전트]                agent/agent.service.ts
  Claude Tool Use 루프 (stop_reason=tool_use 동안 반복)
  도구 5종:
    search_trending_shorts    — 트렌딩 쇼츠 검색
    get_channel_videos        — 내 채널 영상 + 통계 조회
    get_upload_db_history     — DB 업로드 이력 분석
    search_competitor_channels — 경쟁 채널 구독자·영상 수 비교
    get_video_details         — 특정 영상 상세 통계
  → 주간 채널 분석 보고서(JSON) 반환
╚═══════════════════════════════════════╝

[이벤트 허브]                                agent-events/agent-events.gateway.ts
  Socket.IO WebSocket, namespace: /agents
  emit('agent:event', { agent, status, message, category, result, timestamp })
  → 프론트엔드 대시보드 3개 카드 실시간 업데이트 (idle → working → done)
```

---

### 에이전트 상세 설명

#### Agent 1 — 컨텐츠 발굴팀 `[담당: content-engineer]`
**파일:** `backend/src/content/content.service.ts`, `community/community.service.ts`, `trends/trends.service.ts`

파이프라인의 첫 번째 에이전트. Claude를 호출해 영상 스크립트와 메타데이터를 생성합니다.

- **입력:** 카테고리 + 최근 업로드 제목(중복 방지) + 커뮤니티 크롤링 소재 + Google Trends
- **동작:**
  - `CommunityService`가 에펨코리아·DC인사이드·네이트판 등 8개 커뮤니티를 크롤링해 오늘의 핫 소재를 수집 (2시간 캐시, 실패 시 curated seed pool 폴백)
  - `TrendsService`가 Google 한국 트렌딩 키워드를 수집
  - `ContentService`가 카테고리별 전용 프롬프트로 Claude에게 콘텐츠 생성 요청
  - 테마별 주제 로테이션으로 중복 방지 (키워드 겹침 점수 최소 주제 우선 선택)
- **출력:** `{ title, description, script, category, tags, pexelsQuery }`
- **모델:** `claude-sonnet-4-6`, max_tokens 1400

#### Agent 2 — 영상제작자 `[담당: media-engineer]`
**파일:** `backend/src/tts/`, `music/`, `footage/`, `video/`

음성·배경음악·영상을 조립해 최종 MP4를 만드는 에이전트.

**2-1. TtsService — 음성 합성**
- ElevenLabs `eleven_multilingual_v2` 우선 시도 (Creator 플랜 필요)
  - Funny Stories → Adam voice / 이거누구잘못임? → Josh / 유익한영상 → Arnold
- 실패 시 Google Cloud TTS `ko-KR-Wavenet-D` (남성, pitch -2.0, rate 1.05) 폴백
- 유익한영상은 `edge-tts ko-KR-HyunsuNeural` 폴백
- 출력: `uploadId.mp3` + `uploadId.vtt` (자막 타이밍)

**2-2. MusicService — 배경음악**
- 카테고리별 Kevin MacLeod CC0 트랙 무작위 선택
- 로컬 캐시 (`generated/audio/music_cache/`) — 반복 다운로드 없음
- 다운로드 실패 시 배경음악 없이 영상 계속 진행

**2-3. FootageService + VideoService — 영상 조립**
- Pexels API로 `pexelsQuery` 기반 실사 footage 다운로드
- `ImageService`가 footage 프레임마다 자막 오버레이 PNG 생성 (훅 프레임 1장 + 자막 프레임 N장)
- FFmpeg concat demuxer로 PNG 시퀀스 → MP4 조립
- FFmpeg `amix` 필터로 음성(1.0) + 배경음악(0.12) 믹싱
- Pexels 실패 시 정적 그라데이션 배경으로 폴백

#### Agent 3 — 수익화연구자 `[담당: platform-engineer]`
**파일:** `backend/src/youtube/youtube.service.ts`, `thumbnail/thumbnail.service.ts`

완성된 MP4를 YouTube에 올리고 수익화 요소를 삽입합니다.

- **YouTube 업로드:** googleapis `videos.insert` — 제목/설명/태그/카테고리 설정
- **썸네일:** sharp로 SVG → JPEG 생성 후 `thumbnails.set` API로 설정
- **쿠팡 파트너스:** 카테고리별 추천 상품 링크 3개를 영상 설명에 자동 삽입
- **재인증 감지:** `invalid_grant` 에러 발생 시 Discord로 재인증 안내 자동 발송

#### Agent 4 — 분석 에이전트 `[담당: platform-engineer]`
**파일:** `backend/src/analytics/analytics.service.ts`

채널 성과를 분석하고 다음 콘텐츠 방향을 제시합니다.

- **실행 주기:** 매주 일요일 04:00 KST (자동) + 서버 기동 후 1분 (초기 분석) + 온디맨드
- **동작:**
  1. DB에서 최근 100개 업로드 이력 조회
  2. YouTube Stats API로 조회수·좋아요·댓글 수집
  3. 일당조회수(= 조회수 ÷ 게시일수)로 성과 정규화
  4. 카테고리별 평균 성과 계산
  5. 경쟁 채널 벤치마킹 (카테고리별 쿼리 3개, 상위 쇼츠 검색)
  6. Claude에게 데이터 전달 → 제목 패턴·개선 전략·추천 주제 5개·프롬프트 힌트 생성
- **출력:** `ChannelInsight` — 다음 콘텐츠 생성 시 `analyticsHints`로 ContentService에 주입

#### Agent 5 — 채널 관리 에이전트 (Tool Use) `[담당: platform-engineer]`
**파일:** `backend/src/agent/agent.service.ts`, `agent/tools/youtube.tools.ts`

Claude의 **Tool Use** 기능을 활용해 YouTube API를 자율적으로 탐색하고 보고서를 작성합니다.

- **특징:** Claude가 필요한 도구를 스스로 선택하고 결과를 보며 다음 도구를 결정하는 **에이전트 루프**
- **루프 구조:**
  ```
  Claude 호출 → stop_reason=tool_use → 도구 실행 → 결과 전달 → Claude 재호출
                → stop_reason=end_turn → 최종 JSON 보고서 반환
  ```
- **도구 5종:**
  - `search_trending_shorts` — 키워드별 트렌딩 쇼츠 검색
  - `get_channel_videos` — 내 채널 영상 목록 + 구독자·조회수 통계
  - `get_upload_db_history` — DB 카테고리별 성공률 분석
  - `search_competitor_channels` — 경쟁 채널 구독자·영상 수 비교
  - `get_video_details` — 특정 영상 조회수·좋아요·태그 상세 조회

---

### 실시간 상태 흐름 (WebSocket)

프론트엔드 대시보드는 Socket.IO로 `/agents` 네임스페이스에 접속해 에이전트 상태를 실시간으로 표시합니다.

```
SchedulerService.runPipeline()
  agentEvents.emit('content',      'working', 'Google 트렌딩 분석 중...')
  agentEvents.emit('content',      'done',    '"편의점 알바 실화임??"')
  agentEvents.emit('production',   'working', '음성 합성 시작...')
  agentEvents.emit('production',   'working', 'Pexels 영상 소재 검색 중...')
  agentEvents.emit('monetization', 'working', '쿠팡 링크 삽입 중...')
  agentEvents.emit('monetization', 'done',    '완료! https://youtu.be/...')
```

대시보드에서 `content` / `production` / `monetization` 3개 카드가 **idle → working → done** 순으로 색상이 변경됩니다.

## 변경 이력

| 날짜 | 내용 |
|------|------|
| 2026-08-04 | 채널 분석: TOP 5 전부 Funny Stories → 스토리 포맷 강화, AI&Tech·Life Hacks 제거 |
| 2026-08-09 | 카테고리 개편: Finance Tips·Quick Facts → 유익한영상 통합, 이거누구잘못임? 신설 |
| 2026-08-09 | 웃긴썰·이거누구잘못임? 1인칭 시점 전환, 커뮤니티 크롤링 모듈 추가 |
| 2026-08-09 | VTT 파싱 버그 수정 (전체 스크립트 한 프레임 쏟아짐), 자막 문장 단위 표시로 변경 |
| 2026-09-09 | 웃긴썰 하루 2회 업로드 (10:00 KST 아침 추가) → 총 4개/일 |
| 2026-09-09 | ElevenLabs TTS 통합 (eleven_multilingual_v2, 카테고리별 voice: Adam/Josh/Arnold) |
| 2026-09-09 | MusicService 추가: Kevin MacLeod CC0 배경음악 자동 삽입 (FFmpeg amix 믹싱) |
| 2026-09-09 | category DB 저장 버그 수정 (UpdateUploadDto category 누락 → analytics 카테고리 분석 정상화) |
| 2026-09-09 | 영상 제목 30자 이내 단축, #Shorts 제목에서 제거 (클릭률 최적화) |
| 2026-09-09 | analytics take 100개로 확대, Dockerfile pnpm@10.28.0 버전 고정 |
| 2026-09-10 | Harness 플러그인 작동 원리 분석 및 하네스 구성 파일 구조(.claude/agents/, .claude/skills/) README 문서화 |

## 주의사항

- YouTube Data API 쿼터: 업로드 1회당 약 1,600 유닛 (기본 10,000/일 → 최대 6회/일)
- ElevenLabs는 Creator 플랜($22/월) 이상에서 API TTS 사용 가능. 미설정 시 Google TTS / edge-tts로 자동 폴백
- `.env`, `credentials/` 폴더는 절대 커밋하지 마세요
- Pexels 영상 배경은 상업적 이용 가능 라이선스입니다
- Kevin MacLeod 트랙 사용 시 영상 설명에 `Music by Kevin MacLeod (incompetech.com)` 표기 필수 (CC BY 3.0)
