-- CreateEnum
CREATE TYPE "UploadStatus" AS ENUM ('PENDING', 'SCRIPT_GENERATED', 'AUDIO_GENERATED', 'VIDEO_ASSEMBLED', 'UPLOADING', 'PUBLISHED', 'FAILED');

-- CreateTable
CREATE TABLE "Upload" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "script" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "tags" TEXT[],
    "status" "UploadStatus" NOT NULL DEFAULT 'PENDING',
    "youtubeId" TEXT,
    "youtubeUrl" TEXT,
    "videoPath" TEXT,
    "audioPath" TEXT,
    "errorMessage" TEXT,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "uploadedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Upload_pkey" PRIMARY KEY ("id")
);
