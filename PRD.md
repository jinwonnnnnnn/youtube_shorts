# PRD — YouTube Shorts 자동화 시스템

**GitHub** : https://github.com/jinwonnnnnnn/youtube_shorts  
**사용 AI 툴** : Claude Code (코드 작성 · 디버깅 · 아키텍처 설계), Claude API (스크립트 생성), Google Cloud TTS / Edge TTS (음성 합성)

---

## 1. 배경 및 문제 정의

유튜브 쇼츠는 알고리즘 특성상 **업로드 빈도**가 조회수에 직접 영향을 준다. 하지만 스크립트 작성 → 음성 녹음 → 영상 편집 → 업로드의 전 과정을 사람이 직접 하면 1개 영상에 2~3시간이 소요된다.

> **"하루 5개 쇼츠를 사람 손 없이 자동으로 만들고 올릴 수 없을까?"**

---

## 2. 목표

| 목표 | 측정 기준 |
|------|---------|
| 콘텐츠 완전 자동화 | 사람 개입 없이 스크립트 → 영상 → 업로드 완료 |
| 하루 5개 카테고리별 정시 업로드 | 각 카테고리 지정 시간(KST) ±5분 이내 |
| 영상 1개 생성 시간 2분 이내 | FFmpeg 인코딩 포함 |
| 안정적 운영 | 파이프라인 실패율 10% 미만 |

---

## 3. 사용자 (본인)

- 콘텐츠를 매일 직접 만들 시간이 없는 1인 크리에이터
- 채널 성장을 위해 업로드 빈도를 높이고 싶지만 리소스가 부족한 상황

---

## 4. 핵심 기능 요구사항

### 4-1. 콘텐츠 생성 (Claude API)
- 5개 카테고리(Finance Tips / AI & Technology / Funny Stories / Life Hacks / Quick Facts)별 스크립트 자동 생성
- 채널 기존 영상 50개 제목 조회 → 중복 주제 방지
- 카테고리별 제목 공식 적용 (분석된 고조회수 패턴 반영)

### 4-2. 음성 합성 (TTS)
- 일반 카테고리 : Edge TTS `ko-KR-HyunsuNeural` (무료, 남성)
- Funny Stories : Google Cloud TTS `ko-KR-Wavenet-D` (남성, pitch -2.0)

### 4-3. 영상 조립 (FFmpeg + Pexels)
- Pexels API로 주제 관련 실사 영상 자동 검색 · 다운로드 (최대 3클립)
- 자막 프레임 자동 생성 (sharp 라이브러리, 카테고리별 테마 색상)
- FFmpeg concat demuxer로 세로 영상(540×960) 조립

### 4-4. 자동 업로드 (YouTube Data API v3)
- 카테고리별 최적 시간에 @Cron 자동 실행
- 커스텀 썸네일 자동 생성 · 설정
- 업로드 완료 시 Discord 웹훅 알림

### 4-5. 운영 대시보드 (React)
- 업로드 이력 · 상태 조회
- 실패 건 재시도 버튼
- 채널 성과 분석

---

## 5. 업로드 스케줄

| 시간 (KST) | 카테고리 | 제목 공식 |
|-----------|---------|---------|
| 12:00 | Finance Tips | 구체적 금액 + "모르면 손해" |
| 19:00 | AI & Technology | 도구명 + "즉시 써먹는" |
| 20:00 | Funny Stories | [장소]에서 실화임? 결말 충격 |
| 21:00 | Life Hacks | "의외로 모르는" + X분 만에 |
| 22:00 | Quick Facts | 충격 사실 + 우연/발명 패턴 |

---

## 6. 기술 스택

```
Frontend   React 18 + Vite + TypeScript + Tailwind v4 + Zustand + TanStack Query
Backend    NestJS + TypeScript + Prisma 7 (PostgreSQL)
AI         Claude API (claude-sonnet-4-6) — 스크립트 생성
TTS        Edge TTS (무료) / Google Cloud TTS Wavenet-D
영상 배경   Pexels Video API
영상 조립   FFmpeg (libx264, ultrafast preset)
썸네일     sharp
업로드     YouTube Data API v3 (OAuth 2.0)
스케줄     @nestjs/schedule (Cron)
배포       Fly.io (backend + PostgreSQL) / Vercel (frontend)
알림       Discord Webhook
```

---

## 7. 시스템 아키텍처

```
[Cron 발동 - 카테고리별 지정 시간]
        │
        ▼
[1] Claude API → 스크립트 / 제목 / 설명 / 태그 생성
        │  (채널 기존 영상 50개 제목으로 중복 방지)
        ▼
[2] TTS → MP3 음성 파일 + VTT 자막 생성
        │
        ▼
[3] Pexels API → 실사 배경 영상 다운로드 (최대 3클립)
    sharp → 자막 오버레이 프레임 PNG 생성 (카테고리 테마)
    FFmpeg → 세로 영상(540×960) 조립
        │
        ▼
[4] YouTube API → 업로드 + 썸네일 설정
        │
        ▼
[5] Discord Webhook → 업로드 완료 알림
    PostgreSQL → 이력 저장
```

---

## 8. 주요 기술 문제 해결 사례

### ① FFmpeg 프레임 미생성 버그
- **문제** : 영상 끝부분 seek 시 FFmpeg이 exit code 0으로 정상 종료하면서 파일을 생성하지 않음
- **해결** : 파일 존재 여부 + 크기 검증 추가, 실패 시 t=0으로 재시도. 추가로 `safeSeek()`로 duration-1초 이내 클램핑

### ② 인코딩 12분 → 2분 단축
- **문제** : Fly.io shared CPU에서 HD 클립 5개 기본 preset 인코딩
- **해결** : 클립 최대 3개 제한 + `-preset ultrafast -crf 28` 적용

### ③ Claude 응답 JSON 파싱 실패
- **문제** : 스크립트 내 이스케이프 안 된 개행문자로 JSON.parse 오류
- **해결** : 제어문자 정제 로직 + 폴백 파싱 (개행 → \\n 치환)

### ④ 데이터 기반 카테고리 최적화
- **문제** : Health & Fitness 카테고리가 경쟁 채널(평균 1,455만뷰, 실제 운동 시연) 대비 조회수 미미
- **해결** : 채널 데이터 분석 후 해당 카테고리 삭제, 고성과 카테고리(Funny Stories - 평균 대비 10~17배) 패턴을 프롬프트에 반영

---

## 9. 결과

| 지표 | 수치 |
|------|------|
| 총 자동 업로드 영상 수 | 44개 |
| 최고 조회수 단일 영상 | 2,414뷰 |
| 일평균 업로드 | 5개 (완전 자동) |
| 영상 1개 생성 시간 | 약 90초 |
| 사람 개입 시간 | 0분/일 |

---

## 10. AI 코딩 툴 활용 방식

이 프로젝트는 **Claude Code**를 단순 코드 자동완성이 아닌 **개발 파트너**로 활용했습니다.

- **아키텍처 설계** : 파이프라인 전체 구조를 Claude와 논의하며 설계
- **버그 디버깅** : 로그 분석 → 원인 가설 → 코드 수정을 Claude와 반복
- **데이터 분석** : 채널 성과 데이터를 Claude가 분석 → 카테고리 전략 수정
- **프롬프트 엔지니어링** : 조회수 높은 영상 패턴을 Claude 스크립트 생성 프롬프트에 반영

> AI 툴 덕분에 혼자서 풀스택(NestJS + React) + 인프라(Fly.io) + 영상처리(FFmpeg) + AI 통합을 2주 만에 완성할 수 있었습니다.

---

**GitHub** : https://github.com/jinwonnnnnnn/youtube_shorts
