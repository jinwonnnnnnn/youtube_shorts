-- 업로드 순서 = 허락 체크한 순서 (예전 updatedAt 기준은 초안 수정 시 순서가 뒤로 밀림)
ALTER TABLE "WorldCandidate" ADD COLUMN "permittedAt" TIMESTAMP(3);
UPDATE "WorldCandidate" SET "permittedAt" = "updatedAt" WHERE "permitted" = true;
