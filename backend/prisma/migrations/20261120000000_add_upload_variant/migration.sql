-- 업로드별 실제 사용 그림체·목소리 기록 (실험 비교 / 분석 에이전트 급락 원인 추정용)
ALTER TABLE "Upload" ADD COLUMN "visualStyle" TEXT;
ALTER TABLE "Upload" ADD COLUMN "voice" TEXT;

-- 백필: 로그·WORKLOG로 확인된 구간만 (그 이전은 불확실 → NULL)
-- 11/13: OpenAI 크레딧 소진 → 일러스트 실패(다크테마 폴백) + Google Wavenet-D 남성 폴백
UPDATE "Upload" SET "visualStyle" = 'dark-theme', "voice" = 'google-wavenet-d'
  WHERE "createdAt" >= '2026-11-13T00:00:00Z' AND "createdAt" < '2026-11-14T00:00:00Z';
-- 11/14~11/16: 크레딧 충전 후 파스텔 + OpenAI coral 1.2배속
UPDATE "Upload" SET "visualStyle" = 'cute', "voice" = 'openai-coral-1.2'
  WHERE "createdAt" >= '2026-11-14T00:00:00Z' AND "createdAt" < '2026-11-17T00:00:00Z';
-- 11/17~11/19: 회색 선화(반전) + Chirp 3 HD Aoede 1.1배속
UPDATE "Upload" SET "visualStyle" = 'lineart-face-dark', "voice" = 'chirp-aoede-1.1'
  WHERE "createdAt" >= '2026-11-17T00:00:00Z' AND "createdAt" < '2026-11-20T00:00:00Z';
