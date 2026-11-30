-- 어라운드월드 후보: 해외 유튜브 인기 영상 → 사용자가 원작자 허락을 받으면 체크 → 제작·업로드
CREATE TABLE "WorldCandidate" (
    "id" TEXT NOT NULL,
    "videoUrl" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "channelTitle" TEXT NOT NULL,
    "channelUrl" TEXT NOT NULL,
    "thumbnailUrl" TEXT,
    "views" INTEGER NOT NULL DEFAULT 0,
    "keyword" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "uploadUrl" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WorldCandidate_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "WorldCandidate_videoUrl_key" ON "WorldCandidate"("videoUrl");
