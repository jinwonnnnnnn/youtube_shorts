-- 어라운드월드 후보: 해외 유튜브 인기 영상 + 한국어 제목·대본 초안 → 사용자가 허락받음 체크 후 업로드 버튼
CREATE TABLE "WorldCandidate" (
    "id" TEXT NOT NULL,
    "videoUrl" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "channelTitle" TEXT NOT NULL,
    "channelUrl" TEXT NOT NULL,
    "thumbnailUrl" TEXT,
    "views" INTEGER NOT NULL DEFAULT 0,
    "keyword" TEXT,
    "sourceDescription" TEXT,
    "draftTitle" TEXT,
    "draftScript" TEXT,
    "draftDescription" TEXT,
    "draftTags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "permitted" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "uploadUrl" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WorldCandidate_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "WorldCandidate_videoUrl_key" ON "WorldCandidate"("videoUrl");
