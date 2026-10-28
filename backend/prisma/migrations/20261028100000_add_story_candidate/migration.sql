-- StoryCandidate: 업로드 전 승인 큐
CREATE TYPE "CandidateStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'USED');

CREATE TABLE "StoryCandidate" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "storyText" TEXT NOT NULL,
    "sourceUrl" TEXT,
    "source" TEXT,
    "status" "CandidateStatus" NOT NULL DEFAULT 'PENDING',
    "category" TEXT NOT NULL DEFAULT 'Funny Stories',
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StoryCandidate_pkey" PRIMARY KEY ("id")
);
