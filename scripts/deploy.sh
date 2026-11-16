#!/usr/bin/env bash
# 안전 배포 — 커밋·푸시 안 된 코드가 운영에 올라가는 것을 막는다.
# (2026-11 사고: 미푸시 코드를 fly deploy → 원본 소실. WORKLOG 2026-11-14 참고)
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"
APP="youtube-shorts-jw"

fail() { echo "❌ 배포 중단: $1" >&2; exit 1; }

branch="$(git rev-parse --abbrev-ref HEAD)"
[ "$branch" = "main" ] || fail "main 브랜치가 아님 (현재: $branch)"

[ -z "$(git status --porcelain)" ] || { git status --short; fail "커밋 안 된 변경이 있음 → 커밋 후 다시 실행"; }

git fetch -q origin main
local_sha="$(git rev-parse HEAD)"
remote_sha="$(git rev-parse origin/main)"
[ "$local_sha" = "$remote_sha" ] || fail "로컬 main과 origin/main이 다름 → git push(또는 pull) 후 다시 실행"

echo "✅ git 상태 OK ($(git log -1 --format='%h %s'))"

echo "▶ 단위 테스트 + 빌드 확인..."
( cd backend && pnpm test && rm -f tsconfig.build.tsbuildinfo && pnpm build )

echo "▶ fly deploy ($APP)..."
fly deploy -a "$APP" "$@"
