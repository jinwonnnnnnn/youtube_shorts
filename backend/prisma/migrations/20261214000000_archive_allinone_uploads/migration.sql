-- 12/14: 2번 채널을 새 채널 "올인포월드"로 교체 (올인원은 12/01~ 쇼츠 피드 노출 0으로 일시 중지)
-- 기존 올인원 업로드 기록은 채널 'allinone'으로 보관 → 새 채널(world)의 분석·자동 정리·대시보드에 섞이지 않게
UPDATE "Upload" SET "channel" = 'allinone' WHERE "channel" = 'world';
