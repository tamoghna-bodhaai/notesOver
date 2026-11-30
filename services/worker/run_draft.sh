#!/usr/bin/env bash
# End-to-end draft using the real app: Next.js /api/extract -> /api/script -> worker (voice, animate, compose).
# usage: ./run_draft.sh <image|pdf> <voice_ref_audio> [run_name] [length=short|medium|deep] [style=intuitive|rigorous]
set -euo pipefail
IMG=$(realpath "$1"); REF=$(realpath "$2"); NAME=${3:-draft}; LEN=${4:-medium}; STYLE=${5:-intuitive}
HERE=$(cd "$(dirname "$0")" && pwd); RUN="$HERE/runs/$NAME"; mkdir -p "$RUN"
APP=${APP_URL:-http://localhost:3000}

if ! curl -sf "$APP/api/health" >/dev/null; then
  echo "[driver] starting web app (npm run dev)"; (cd "$HERE/../.." && npm run dev >"$RUN/web.log" 2>&1 &)
  for _ in $(seq 60); do curl -sf "$APP/api/health" >/dev/null && break; sleep 2; done
fi

if [ ! -s "$RUN/extract.json" ]; then
  echo "[driver] POST /api/extract"; curl -sf -F "file=@$IMG" "$APP/api/extract" -o "$RUN/extract.json"
fi
python3 -c "import json,sys;json.dump(json.load(open(sys.argv[1]))['problems'][0],open(sys.argv[2],'w'),indent=2)" "$RUN/extract.json" "$RUN/problem.json"

if [ ! -s "$RUN/script.json" ]; then
  echo "[driver] POST /api/script ($LEN, $STYLE)"
  python3 -c "import json,sys;p=json.load(open(sys.argv[1]));print(json.dumps({'problem':p['text'],'answer':p.get('answer'),'length':sys.argv[2],'style':sys.argv[3]}))" "$RUN/problem.json" "$LEN" "$STYLE" \
    | curl -sf -H 'Content-Type: application/json' -d @- "$APP/api/script" -o "$RUN/script.json"
fi

echo "[driver] worker: voicing -> animating -> finalizing"
cd "$HERE" && uv run python pipeline.py "$RUN/problem.json" "$RUN/script.json" "$REF" --out "$RUN"
