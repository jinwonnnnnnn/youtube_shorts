#!/bin/sh
# Google TTS 자격증명 파일을 환경변수에서 복원
if [ -n "$GOOGLE_CREDENTIALS_B64" ]; then
  mkdir -p ./credentials
  echo "$GOOGLE_CREDENTIALS_B64" | base64 -d > ./credentials/google-tts.json
fi

exec node dist/main
