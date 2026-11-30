-- 채널 2개 운영 (main: 땃쥐노땃쥐 썰 채널, world: 어라운드월드 해외 지식 채널)
ALTER TABLE "Upload" ADD COLUMN "channel" TEXT NOT NULL DEFAULT 'main';
CREATE INDEX "Upload_channel_createdAt_idx" ON "Upload"("channel", "createdAt");
