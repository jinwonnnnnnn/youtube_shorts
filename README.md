# YouTube Shorts 자동화 시스템

AI가 매일 유튜브 쇼츠 영상을 자동 생성하고 업로드하는 풀스택 자동화 파이프라인입니다.

## 동작 방식

```
매일 카테고리별 최적 시간에 자동 실행
        ↓
① Claude AI → 스크립트/제목/설명/태그 생성
        ↓
② Google TTS → 한국어 음성(MP3) 합성
        ↓
③ FFmpeg → 세로 영상(1080×1920, MP4) 조립
        ↓
④ YouTube Data API v3 → #Shorts 태그로 자동 업로드
```

## 기술 스택

| 영역 | 기술 |
|------|------|
| Backend | NestJS + TypeScript + Prisma 7 |
| Frontend | React 18 + Vite + TypeScript + Tailwind v4 |
| 상태관리 | Zustand + TanStack Query |
| DB | PostgreSQL (Docker) |
| AI 스크립트 | Claude API (claude-sonnet-4-6) |
| 음성합성 | Google Cloud TTS (ko-KR-Neural2-A) |
| 영상조립 | FFmpeg |
| 업로드 | YouTube Data API v3 (googleapis) |
| 스케줄링 | @nestjs/schedule (cron) |
| 배포 | Docker Compose |

## 카테고리별 업로드 스케줄

| 카테고리 | 타겟 시청자 | 업로드 시간 (KST) |
|---------|-----------|----------------|
| AI & Technology | 20-40대 직장인/대학생 | 매일 19:00 (퇴근 후) |
| Finance Tips | 30-40대 직장인 | 매일 12:00 (점심) |
| Health & Fitness | 20-40대 건강관심층 | 매일 07:00 (아침) |
| Life Hacks | 20-30대 전반 | 매일 21:00 (저녁) |
| Quick Facts | 10-20대 | 매일 22:00 (늦은 밤) |

5개 카테고리를 날짜 기반으로 순환하여 하루 1개 영상을 타겟 시청자 최적 시간에 업로드합니다.

## 채널 관리 에이전트

Claude가 자율적으로 도구를 사용해 주간 채널 분석 보고서를 생성합니다.

- 트렌딩 쇼츠 검색 및 인기 주제 파악
- 우리 채널 영상 성과 분석
- 경쟁 채널 벤치마킹
- 다음 주 콘텐츠 전략 권고

`POST /agent/analyze` 호출 시 실행됩니다.

## 프로젝트 구조

```
youtube-short/
├── backend/                    # NestJS API 서버 (port 4000)
│   ├── prisma/
│   │   ├── schema.prisma       # Upload 모델 + UploadStatus enum
│   │   └── prisma.config.ts    # Prisma 7 DB 설정
│   ├── src/
│   │   ├── content/            # Claude API 스크립트 생성
│   │   ├── tts/                # Google TTS 음성 합성
│   │   ├── video/              # FFmpeg 영상 조립
│   │   ├── youtube/            # YouTube Data API 업로드 + OAuth
│   │   ├── uploads/            # 업로드 이력 CRUD
│   │   ├── scheduler/          # cron 스케줄러 + 파이프라인
│   │   ├── agent/              # 채널 관리 AI 에이전트
│   │   └── prisma/             # PrismaService
│   ├── credentials/            # GCP 서비스 계정 키 (gitignore)
│   ├── generated/              # 생성된 음성/영상 파일 (gitignore)
│   └── .env                    # 환경변수 (gitignore)
├── frontend/                   # React 대시보드 (port 5173)
│   └── src/
│       ├── pages/              # DashboardPage, HistoryPage
│       ├── components/         # UploadCard, StatusBadge, Sidebar
│       ├── hooks/              # useUploads, useSchedulerStatus
│       ├── stores/             # Zustand 상태
│       └── lib/                # axios API 클라이언트
├── docker-compose.yml          # PostgreSQL 컨테이너
└── .env.example                # 환경변수 예시
```

## 시작하기

### 사전 요구사항

- Node.js 20+, pnpm
- Docker Desktop
- FFmpeg (`brew install ffmpeg`)
- Google Cloud 계정 (TTS API)
- Anthropic API 키
- YouTube Data API v3 OAuth 자격증명

### 설치

```bash
# 패키지 설치
cd backend && pnpm install
cd ../frontend && pnpm install

# DB 실행
docker compose up postgres -d

# DB 스키마 적용
cd backend && pnpm prisma db push && pnpm prisma:generate
```

### 환경변수 설정

```bash
cp backend/.env.example backend/.env
```

`.env` 파일에 다음 값을 입력합니다:

```env
DATABASE_URL=postgresql://postgres:password@localhost:5432/youtube_short
ANTHROPIC_API_KEY=sk-ant-...
GOOGLE_APPLICATION_CREDENTIALS=./credentials/google-tts.json
YOUTUBE_CLIENT_ID=...
YOUTUBE_CLIENT_SECRET=...
YOUTUBE_REDIRECT_URI=http://localhost:4000/youtube/callback
YOUTUBE_REFRESH_TOKEN=  # 아래 YouTube 인증 후 입력
```

### YouTube OAuth 최초 인증 (1회만)

```bash
# 백엔드 실행 후
cd backend && pnpm start:dev

# 브라우저에서 접속
open http://localhost:4000/youtube/auth
# → Google 로그인 → 화면에 표시된 refresh_token → .env에 저장
```

### 실행

```bash
# 터미널 1 - 백엔드
cd backend && pnpm start:dev

# 터미널 2 - 프론트엔드
cd frontend && pnpm dev
```

대시보드: http://localhost:5173

### 수동 즉시 업로드

```bash
curl -X POST http://localhost:4000/scheduler/trigger
```

또는 대시보드의 **"지금 업로드"** 버튼 클릭

## API 엔드포인트

| 메서드 | 경로 | 설명 |
|--------|------|------|
| POST | /scheduler/trigger | 파이프라인 즉시 실행 |
| GET | /scheduler/status | 현재 실행 상태 및 오늘 카테고리 |
| GET | /uploads | 업로드 이력 목록 |
| GET | /uploads/stats | 통계 (성공률 등) |
| GET | /uploads/:id | 업로드 상세 |
| POST | /agent/analyze | 채널 분석 에이전트 실행 |
| GET | /agent/schedule | 카테고리별 업로드 스케줄 |
| GET | /youtube/auth | YouTube OAuth 인증 시작 |

## 업로드 상태 흐름

```
PENDING → SCRIPT_GENERATED → AUDIO_GENERATED → VIDEO_ASSEMBLED → UPLOADING → PUBLISHED
                                                                            ↘ FAILED
```

## 주의사항

- YouTube Data API 쿼터: 업로드 1회당 1,600 유닛 소비 (기본 10,000/일 → 최대 6회)
- `.env`, `credentials/` 폴더는 절대 커밋하지 마세요
- FFmpeg에 `drawtext` 필터 사용 시 freetype 필요: `brew reinstall ffmpeg`
