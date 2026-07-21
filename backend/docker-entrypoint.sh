#!/bin/sh
set -e

echo "[entrypoint] Starting..."
echo "[entrypoint] DATABASE_URL set: $([ -n "$DATABASE_URL" ] && echo YES || echo NO)"
echo "[entrypoint] NODE_ENV: $NODE_ENV"

# Google TTS 자격증명 파일을 환경변수에서 복원
if [ -n "$GOOGLE_CREDENTIALS_B64" ]; then
  mkdir -p ./credentials
  echo "$GOOGLE_CREDENTIALS_B64" | base64 -d > ./credentials/google-tts.json
  echo "[entrypoint] Google credentials restored"
fi

echo "[entrypoint] Checking dist..."
ls dist/main.js 2>/dev/null && echo "[entrypoint] dist/main.js found" || echo "[entrypoint] dist/main.js MISSING"
ls dist/prisma/prisma.service.js 2>/dev/null && echo "[entrypoint] prisma.service.js found" || echo "[entrypoint] prisma.service.js MISSING"

echo "[entrypoint] Running app..."
exec node dist/main
