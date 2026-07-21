#!/bin/sh
set -e

# Google TTS 자격증명 파일을 환경변수에서 복원
if [ -n "$GOOGLE_CREDENTIALS_B64" ]; then
  mkdir -p ./credentials
  echo "$GOOGLE_CREDENTIALS_B64" | base64 -d > ./credentials/google-tts.json
fi

# DB 마이그레이션 실행 (신규 배포 시 자동 적용)
echo "[startup] Running DB migrations..."
npx prisma migrate deploy 2>&1 || echo "[startup] Migration warning (may be first run)"

exec node dist/main
