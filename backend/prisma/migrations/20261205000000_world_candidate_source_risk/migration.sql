-- 후보 출처(tiktok/instagram/douyin/youtube…) + 유튜브 재업로드 판정 위험 메모
-- 12/05: 유튜브에서 가져온 허락 영상 2개가 조회수 0 → 유튜브에 없는 곳(틱톡·인스타·더우인) 원본으로 전환
ALTER TABLE "WorldCandidate" ADD COLUMN "source" TEXT;
ALTER TABLE "WorldCandidate" ADD COLUMN "riskNote" TEXT;
UPDATE "WorldCandidate" SET "source" = 'youtube',
  "riskNote" = '유튜브에 이미 있는 영상 — 재업로드로 판정돼 노출되지 않을 가능성이 높아요 (12/03·12/04 조회수 0)'
  WHERE "videoUrl" LIKE '%youtube.com%';
