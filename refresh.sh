#!/usr/bin/env bash
# Daily refresh: newest data, retrain, predict, news. Needs: pip install -r requirements.txt
# Optional: ./refresh.sh extra-news.json adds hand-picked stories; RETEST=1 repeats the accuracy test (about 5 minutes) even if no gameweek has finished since the last one.
set -euo pipefail
cd "$(dirname "$0")/engine"; export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
prev="$(mktemp)"; cp ../site/data.json "$prev" 2>/dev/null || echo '{"players":[]}' > "$prev"
extra=(); [ -n "${1:-}" ] && extra=(--add "$1")
# Today's news first, because a missed training session lowers a player's chance of playing. It runs again at the end to add changed injury flags.
python3 news.py ${extra[@]+"${extra[@]}"} || true
# If the new data is missing or damaged, yesterday's predictions stay and the news still updates.
if python3 predict.py --fresh; then
  python3 evaluate.py || echo "::warning::The accuracy test was not updated. The message above says why."      # runs only after a gameweek has finished
else
  echo "::warning::Predictions were not updated today. The message above says why."
fi
# Optional: TEAM_ID=1234567 saves that team as site/team.json, so a copy of the site without the lookup function opens on it
[ -n "${TEAM_ID:-}" ] && NODE_USE_ENV_PROXY=1 node my-team.cjs "$TEAM_ID" ../site/team.json
python3 news.py --prev "$prev" ${extra[@]+"${extra[@]}"}
