#!/usr/bin/env bash
# Save data/social/log.json (and any extra files given) to main without ever losing a log entry.
# Instead of "git pull --rebase" (which stops on a conflict), each try takes the log now on GitHub,
# merges this run's entries into it, and pushes. Extra files (e.g. weekly metrics) are copied over.
#   scripts/save-social-log.sh "commit message" [extra files...]
set -u
MSG="$1"; shift
TMP=$(mktemp -d)
cp data/social/log.json "$TMP/log.json"
for f in "$@"; do mkdir -p "$TMP/$(dirname "$f")"; cp "$f" "$TMP/$f" 2>/dev/null || true; done
git config user.name "sendfair-bot"
git config user.email "actions@users.noreply.github.com"
for i in 1 2 3 4 5; do
  git fetch -q origin main
  git reset -q --hard origin/main
  node scripts/merge-social-log.mjs "$TMP/log.json" data/social/log.json
  for f in "$@"; do [ -f "$TMP/$f" ] && cp "$TMP/$f" "$f"; done
  git add data/social/log.json "$@"
  if git diff --cached --quiet; then echo "No log change"; exit 0; fi
  git commit -qm "$MSG [skip ci]"
  if git push -q origin HEAD:main; then echo "Saved the social log (try $i)"; exit 0; fi
  echo "Push refused (try $i); trying again"; sleep $((i * 5))
done
echo "Could not save the social log after 5 tries"; exit 1
