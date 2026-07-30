# YouTube Shorts 자동화 시스템

AI가 매일 유튜브 쇼츠 영상 **2개**를 자동 생성하고 업로드하는 풀스택 자동화 파이프라인입니다.

## 동작 방식

```
매일 19:00 KST — 일반 카테고리 순환
매일 20:00 KST — 웃긴썰 고정
        ↓
① Claude AI → 스크립트/제목/설명/태그 생성 (중복 방지: 채널 기존 영상 50개 비교)
        ↓
② Edge TTS (ko-KR-HyunsuNeural) → 한국어 남성 음성(MP3) 합성
        ↓
③ Pexels API → 주제 관련 실사 영상 다운로드
        ↓
④ FFmpeg → 세로 영상(540×960, MP4) 조립 (Pexels 배경 + 자막 오버레이)
        ↓
⑤ YouTube Data API v3 → #Shorts 업로드 + 커스텀 썸네일 설정
```

## 기술 스택

| 영역 | 기술 |
|------|------|
| Backend | NestJS + TypeScript + Prisma 7 (pg adapter) |
| Frontend | React 18 + Vite + TypeScript + Tailwind v4 |
| 상태관리 | Zustand + TanStack Query |
| DB | PostgreSQL (Fly.io managed) |
| AI 스크립트 | Claude API (claude-sonnet-4-6) |
| 음성합성 | edge-tts (ko-KR-HyunsuNeural, 무료) |
| 영상 배경 | Pexels Video API (실사 footage 자동 다운로드) |
| 영상조립 | FFmpeg (concat demuxer + libx264) |
| 썸네일 | sharp (자동 생성 후 YouTube API로 설정) |
| 업로드 | YouTube Data API v3 (googleapis) |
| 스케줄링 | @nestjs/schedule (cron) |
| 배포 | Fly.io (backend + postgres) / Vercel (frontend) |

## 업로드 스케줄 (하루 5개)

| 시간 (KST) | 카테고리 | 타겟 시청자 | 제목 공식 |
|-----------|---------|-----------|---------|
| 12:00 | Finance Tips | 30-40대 직장인 | 구체적 금액 + "모르면 손해" |
| 19:00 | AI & Technology | 20-40대 직장인/대학생 | 도구명 + "즉시 써먹는" |
| 20:00 | Funny Stories (웃긴썰) | 20-30대 전반 | [장소]에서 [사람]이 실화임? 결말 |
| 21:00 | Life Hacks | 20-30대 전반 | "의외로 모르는" + X분 만에 |
| 22:00 | Quick Facts | 15-30대 | "실수로 발명됐는데" + 충격 사실 |

> Health & Fitness는 2026-07-31 채널 분석 결과 삭제. 경쟁 채널이 실제 운동 시연 영상으로 평균 1,455만뷰를 기록해 텍스트 기반 자동화로는 경쟁 불가 판단.

각 카테고리는 매일 해당 시간에 자동 업로드됩니다.

### 웃긴썰 카테고리

스토리 나레이션 형식 (교육 정보형과 완전히 다른 포맷):
- 오프닝: "야 이거 진짜 실화인데~" 구어체
- 구조: 상황 설정 → 사건 전개 → 반전/결말 (반전 필수)
- 제목 공식: `[장소]에서 [사람]이 [충격 행동] 실화임? 결말 [감정]`
- 테마 색상: 노란색 계열 (#ffcc00) + 😂 이모지
- 소재: 직장썰, 소개팅썰, 알바썰, 군대썰, 여행썰 등
- 음성: Google Cloud TTS Wavenet-D (남성, pitch -2.0)

## 프로젝트 구조

```
youtube-short/
├── backend/                    # NestJS API 서버
│   ├── prisma/
│   │   ├── schema.prisma       # Upload 모델 + UploadStatus enum
│   │   └── migrations/         # Prisma 마이그레이션 파일
│   ├── src/
│   │   ├── content/            # Claude API 스크립트 생성 + 카테고리 정의
│   │   ├── tts/                # edge-tts 음성 합성 (HyunsuNeural)
│   │   ├── footage/            # Pexels API 실사 영상 다운로드 + 프레임 추출
│   │   ├── video/              # FFmpeg 영상 조립 (자막 프레임 생성)
│   │   ├── thumbnail/          # sharp 기반 커스텀 썸네일 생성
│   │   ├── youtube/            # YouTube Data API 업로드 + OAuth + 채널 조회
│   │   ├── uploads/            # 업로드 이력 CRUD
│   │   ├── scheduler/          # cron 스케줄러 + 파이프라인 실행
│   │   ├── analytics/          # 채널 성과 분석 + 경쟁 채널 벤치마킹
│   │   ├── trends/             # Google Trends 트렌딩 키워드 수집
│   │   ├── agent/              # 채널 관리 AI 에이전트
│   │   ├── db-keepalive.service.ts  # Fly.io Postgres 연결 유지 (4분마다 ping)
│   │   └── prisma/             # PrismaService (pg pool + keepAlive)
│   ├── generated/              # 생성된 음성/영상 파일 (gitignore)
│   ├── docker-entrypoint.sh    # DB 대기 + 마이그레이션 + 앱 시작
│   └── fly.toml                # Fly.io 배포 설정
├── frontend/                   # React 대시보드
│   └── src/
│       ├── pages/              # DashboardPage, HistoryPage
│       ├── components/         # UploadCard, StatusBadge, Sidebar
│       ├── hooks/              # useUploads, useSchedulerStatus
│       ├── stores/             # Zustand 상태
│       └── lib/                # axios API 클라이언트
└── fly.toml                    # (backend 내)
```

## 환경변수

```env
# DB
DATABASE_URL=postgresql://...

# AI
ANTHROPIC_API_KEY=sk-ant-...

# YouTube OAuth
YOUTUBE_CLIENT_ID=...
YOUTUBE_CLIENT_SECRET=...
YOUTUBE_REDIRECT_URI=https://youtube-shorts-jw.fly.dev/youtube/callback
YOUTUBE_REFRESH_TOKEN=...   # /youtube/auth 인증 후 발급

# Pexels (영상 배경)
PEXELS_API_KEY=...

# Discord 알림 (선택)
DISCORD_WEBHOOK_URL=...
```

Fly.io 배포 시 `fly secrets set KEY=VALUE` 로 주입합니다.  
Google TTS 자격증명은 `GOOGLE_CREDENTIALS_B64` (base64 인코딩) 로 주입합니다.

## YouTube OAuth 인증 (초기 1회)

```bash
# 1. 브라우저에서 접속
open https://youtube-shorts-jw.fly.dev/youtube/auth

# 2. Google 로그인 → 권한 허용
# 3. 표시된 refresh_token을 fly secrets set 으로 저장
fly secrets set YOUTUBE_REFRESH_TOKEN=1//...
```

필요 OAuth 스코프: `youtube`, `youtube.upload`, `youtubepartner`

YouTube Studio → 설정 → 채널 → 기능 자격 → **중급 기능**에서 커스텀 썸네일 활성화 필요합니다.

## API 엔드포인트

| 메서드 | 경로 | 설명 |
|--------|------|------|
| POST | /scheduler/trigger | 파이프라인 즉시 실행 (`body: { category? }`) |
| POST | /scheduler/retry/:id | 실패/중단 업로드 재시도 |
| GET | /scheduler/status | 현재 실행 상태 |
| GET | /uploads | 업로드 이력 목록 |
| GET | /uploads/stats | 통계 (성공률 등) |
| GET | /uploads/failed | 실패 목록 |
| GET | /analytics | 채널 성과 분석 |
| POST | /analytics/analyze | 분석 즉시 실행 |
| GET | /youtube/auth | YouTube OAuth 인증 시작 |
| GET | /youtube/callback | OAuth 콜백 (redirect URI) |

### 수동 트리거 예시

```bash
# 오늘 순환 카테고리로 즉시 실행
curl -X POST https://youtube-shorts-jw.fly.dev/scheduler/trigger

# 특정 카테고리 지정
curl -X POST https://youtube-shorts-jw.fly.dev/scheduler/trigger \
  -H "Content-Type: application/json" \
  -d '{"category": "Funny Stories"}'

# 실패 업로드 재시도
curl -X POST https://youtube-shorts-jw.fly.dev/scheduler/retry/{uploadId}
```

## 업로드 상태 흐름

```
PENDING → SCRIPT_GENERATED → AUDIO_GENERATED → VIDEO_ASSEMBLED → UPLOADING → PUBLISHED
                                                                            ↘ FAILED
```

## 중복 방지

파이프라인 시작 시 채널 기존 영상 최대 50개의 제목을 조회하여 Claude 프롬프트에 포함합니다.  
DB 이력 10개도 함께 비교하여 같거나 유사한 주제는 생성하지 않습니다.

## Fly.io 운영 참고

```bash
# 로그 확인
fly logs --app youtube-shorts-jw

# DB 강제 시작 (자동 중지된 경우)
fly machines start --app youtube-shorts-jw-db

# Postgres autostop 비활성화 (최초 1회)
fly machines update <machine-id> --autostop=off --app youtube-shorts-jw-db

# 시크릿 설정
fly secrets set KEY=VALUE --app youtube-shorts-jw
```

DB keepalive 크론 (`DbKeepaliveService`)이 4분마다 `SELECT 1`을 실행하여 Fly.io Postgres 자동 중지를 방지합니다.

## 주의사항

- YouTube Data API 쿼터: 업로드 1회당 약 1,600 유닛 (기본 10,000/일 → 최대 6회/일)
- `.env`, `credentials/` 폴더는 절대 커밋하지 마세요
- Pexels 영상 배경은 상업적 이용 가능 라이선스입니다
