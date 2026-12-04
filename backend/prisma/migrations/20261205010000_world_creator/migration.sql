-- 어라운드월드 크리에이터 목록 (틱톡) — 검색으로 자동 발견·등록, 매일 최근 영상 확인. 전체 허락 시 새 영상 자동 예약
CREATE TABLE "WorldCreator" (
    "id" TEXT NOT NULL,
    "platform" TEXT NOT NULL DEFAULT 'tiktok',
    "handle" TEXT NOT NULL,
    "displayName" TEXT,
    "profileUrl" TEXT NOT NULL,
    "foundVia" TEXT,
    "blanketPermission" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "youtubeRisk" TEXT,
    "lastCheckedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WorldCreator_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "WorldCreator_platform_handle_key" ON "WorldCreator"("platform", "handle");
