#!/usr/bin/env bash
# Deploy an EXACT, pushed commit to Vercel Production from a clean worktree.
#   scripts/release/deploy-production.sh <commit-sha>
# Preflight: commit is on origin, tests pass, LIVE vars + pilot gate exist.
set -euo pipefail
COMMIT="${1:?usage: deploy-production.sh <commit-sha>}"
ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"

git fetch -q origin
SHA="$(git rev-parse --verify "$COMMIT^{commit}")"
git branch -r --contains "$SHA" | grep -q . || { echo "ABORT: $SHA no está en origin" >&2; exit 1; }

ENVS="$(vercel env ls production 2>/dev/null)"
for N in RECURRENTE_SECRET_KEY RECURRENTE_WEBHOOK_SECRET RECURRENTE_ENV BILLING_PILOT_GROUP_IDS VITE_BILLING_PILOT_GROUP_IDS; do
  grep -qE "^ +$N " <<<"$ENVS" || { echo "ABORT: falta $N en Vercel Production" >&2; exit 1; }
done

WT="$(mktemp -d)/f5-release-${SHA:0:7}"
git worktree add -q --detach "$WT" "$SHA"
trap 'git worktree remove --force "$WT" >/dev/null 2>&1 || true' EXIT
cp -R "$ROOT/.vercel" "$WT/.vercel"
(cd "$WT/frontend" && npm ci --silent && npx vitest run >/dev/null && echo "✓ tests OK en $SHA")
(cd "$WT" && vercel deploy --prod --yes >/dev/null)
echo "✓ Production desplegado desde $SHA"
vercel ls fut5-organizer --prod 2>/dev/null | grep -m1 -oE 'https://fut5-organizer-[a-z0-9]+-[a-z0-9-]+\.vercel\.app'
