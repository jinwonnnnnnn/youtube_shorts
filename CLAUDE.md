# YouTube Shorts 자동화 시스템

## 하네스: YouTube Shorts Dev

**목표:** 한국어 YouTube Shorts 자동 생성·업로드 파이프라인 운영 및 개선

**트리거:**
- 파이프라인 버그·기능 추가·콘텐츠 개선 등 개발 작업 → `yt-shorts-dev` 스킬 사용
- 채널 성과 분석·전략 수립 → `channel-analyze` 스킬 사용
- 단순 질문(파일 위치, 구조 설명)은 직접 응답 가능

**핵심 제약사항:**
- API 키(ANTHROPIC_API_KEY, YOUTUBE_*, ELEVENLABS_API_KEY 등) 절대 코드에 하드코딩 금지
- `fly deploy`, `git push` 등 배포 명령은 반드시 사용자 승인 후 실행
- pnpm 버전 `10.28.0` 고정 — 변경 금지
- 크론 시간은 UTC 기준으로 작성 (KST = UTC+9)

**배포 전 필수 체크리스트:**
1. `WORKLOG.md` 업데이트 — 변경 내용·원인·해결 기록 (날짜: YYYY-MM-DD)
2. `pnpm build` 통과 확인
3. 사용자 승인 받고 `fly deploy`

**변경 이력:**
| 날짜 | 변경 내용 | 대상 | 사유 |
|------|----------|------|------|
| 2026-09-09 | 초기 하네스 구성 | 전체 | YouTube Shorts 자동화 프로젝트 하네스 적용 |
