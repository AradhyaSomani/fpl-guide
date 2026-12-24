#!/usr/bin/env bash
# Daily refresh: newest data, retrain, predict, news. Needs: pip install -r requirements.txt
# Optional: ./refresh.sh extra-news.json adds hand-picked stories; RETEST=1 also reruns the accuracy test (about 5 minutes).
set -euo pipefail
cd "$(dirname "$0")/engine"; export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
prev="$(mktemp)"; cp ../site/data.json "$prev" 2>/dev/null || echo '{"players":[]}' > "$prev"
extra=(); [ -n "${1:-}" ] && extra=(--add "$1")
# If the new data is missing or damaged, yesterday's predictions stay and the news still updates.
python3 predict.py --fresh || echo "::warning::Predictions were not updated today. The message above says why."
[ "${RETEST:-0}" = 1 ] && python3 evaluate.py && cp /tmp/accuracy.json ../site/accuracy.json
# Optional: TEAM_ID=1234567 saves that team as site/team.json, so a copy of the site without the lookup function opens on it
[ -n "${TEAM_ID:-}" ] && NODE_USE_ENV_PROXY=1 node my-team.cjs "$TEAM_ID" ../site/team.json
python3 news.py --prev "$prev" ${extra[@]+"${extra[@]}"}
