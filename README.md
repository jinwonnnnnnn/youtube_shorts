# YouTube Shorts 자동화 시스템

AI가 매일 유튜브 쇼츠 영상 **3개**를 자동 생성하고 업로드하는 풀스택 자동화 파이프라인입니다.

## 동작 방식

```
매일 12:00 KST — 유익한영상
매일 20:00 KST — 웃긴썰 (Funny Stories)
매일 22:00 KST — 이거누구잘못임?
        ↓
① CommunityService → 에펨코리아·DC인사이드·보배드림·루리웹·네이트판 등 크롤링 (2시간 캐시)
        ↓
② Claude AI → 스크립트/제목/설명/태그 생성 (커뮤니티 시드 + 중복 방지: 채널 기존 영상 50개 비교)
        ↓
③ TTS 음성 합성
   - 웃긴썰·이거누구잘못임?: Google Cloud TTS Wavenet-D (남성, pitch -2.0)
   - 유익한영상: Edge TTS (ko-KR-HyunsuNeural)
        ↓
④ Pexels API → 주제 관련 실사 영상 다운로드
        ↓
⑤ FFmpeg → 세로 영상(540×960, MP4) 조립
   - 문장 단위 자막 오버레이 (2줄 이내, 자연스러운 읽기 단위)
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
| 음성합성 | Google Cloud TTS Wavenet-D (웃긴썰·판결썰) / edge-tts HyunsuNeural (유익한영상) |
| 커뮤니티 크롤링 | 에펨코리아·DC인사이드·보배드림·루리웹·클리앙·네이트판 (콘텐츠 소재 발굴) |
| 영상 배경 | Pexels Video API (실사 footage 자동 다운로드) |
| 영상조립 | FFmpeg (concat demuxer + libx264) |
| 썸네일 | sharp (SVG → JPEG 자동 생성 후 YouTube API로 설정) |
| 업로드 | YouTube Data API v3 (googleapis) |
| 스케줄링 | @nestjs/schedule (cron) |
| 알림 | Discord 웹훅 (업로드 완료 / 재인증 필요 시) |
| 배포 | Fly.io (backend + postgres) / Vercel (frontend) |

## 업로드 스케줄 (하루 3개)

| 시간 (KST) | UTC | 카테고리 | 타겟 | 음성 |
|-----------|-----|---------|------|------|
| 12:00 | 03:00 | 유익한영상 | 20-40대 | Edge TTS HyunsuNeural |
| 20:00 | 11:00 | 웃긴썰 (Funny Stories) | 20-30대 | Google Wavenet-D 남성 |
| 22:00 | 13:00 | 이거누구잘못임? | 20-30대 | Google Wavenet-D 남성 |

### 카테고리별 포맷

**웃긴썰 (Funny Stories)**
- 커뮤니티 베스트글 스타일 1인칭 실화 나레이션
- 오프닝: "야 나 오늘 진짜 황당한 거 겪었는데"
- 구조: 내 상황 설명 → 황당한 전개 → 반전/결말
- 제목 공식: `[장소]에서 겪은 거 실화임? 결말 [감정 반응]`
- 마무리: "공감되면 좋아요 눌러요~"
- 소재: DC인사이드, 에펨코리아 핫게, 보배드림 유머 스타일

**이거누구잘못임?**
- 연애·데이트 갈등 1인칭 판결 포맷
- 오프닝: "야 나 진짜 이게 맞는건지 모르겠어서"
- 구조: 1인칭으로 상황 설명 → 두 입장 공정하게 제시 → "님들 생각은 어때요?"
- 소재: 데이트 비용, 연락 패턴, 이성친구 갈등, 기념일, SNS 갈등 등
- 소재 출처: 네이트판, DC 연애갤, 에펨코리아 연애게시판

**유익한영상**
- 재테크·심리학·과학·역사 꿀팁 정보형
- 첫 문장에 충격/숫자로 시선 잡기, 구체적 수치 2개 이상
- 마무리: "좋아요와 구독 부탁드려요!"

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
│   │   ├── tts/            # Google Wavenet-D / edge-tts 음성 합성
│   │   ├── footage/        # Pexels API 실사 영상 다운로드 + 프레임 추출
│   │   ├── video/          # FFmpeg 영상 조립 + 문장 단위 자막 프레임 생성
│   │   ├── thumbnail/      # sharp 기반 커스텀 썸네일 생성
│   │   ├── youtube/        # YouTube Data API 업로드 + OAuth + 채널 조회
│   │   ├── uploads/        # 업로드 이력 CRUD
│   │   ├── scheduler/      # cron 스케줄러 + 파이프라인 실행 + Discord 알림
│   │   ├── analytics/      # 채널 성과 분석
│   │   ├── trends/         # Google Trends 트렌딩 키워드 수집
│   │   ├── agent/          # 채널 관리 AI 에이전트
│   │   └── prisma/         # PrismaService
│   ├── docker-entrypoint.sh
│   └── fly.toml
├── frontend/               # React 대시보드 (Vercel)
│   └── src/
│       ├── pages/          # DashboardPage, HistoryPage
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

# YouTube OAuth
YOUTUBE_CLIENT_ID=...
YOUTUBE_CLIENT_SECRET=...
YOUTUBE_REDIRECT_URI=https://youtube-shorts-jw.fly.dev/youtube/callback
YOUTUBE_REFRESH_TOKEN=...   # /youtube/auth 인증 후 발급

# Google Cloud TTS (웃긴썰·이거누구잘못임?)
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

## 변경 이력

| 날짜 | 내용 |
|------|------|
| 2026-08-04 | 채널 분석: TOP 5 전부 Funny Stories → 스토리 포맷 강화, AI&Tech·Life Hacks 제거 |
| 2026-08-09 | 카테고리 개편: Finance Tips·Quick Facts → 유익한영상 통합, 이거누구잘못임? 신설 |
| 2026-08-09 | 웃긴썰·이거누구잘못임? 1인칭 시점 전환, 커뮤니티 크롤링 모듈 추가 |
| 2026-08-09 | VTT 파싱 버그 수정 (전체 스크립트 한 프레임 쏟아짐), 자막 문장 단위 표시로 변경 |

## 주의사항

- YouTube Data API 쿼터: 업로드 1회당 약 1,600 유닛 (기본 10,000/일 → 최대 6회/일)
- `.env`, `credentials/` 폴더는 절대 커밋하지 마세요
- Pexels 영상 배경은 상업적 이용 가능 라이선스입니다
