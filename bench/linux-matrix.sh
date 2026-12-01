#!/usr/bin/env bash
# Full Linux matrix: Chrome for Testing without and with Form Guard.
set -euo pipefail
RUNS=${RUNS:-10}
OUT=${OUT:-results/$(date -u +%Y-%m-%d)-linux}
CHROME=${CHROME:-/usr/bin/google-chrome}
node bench/run.ts --browser "$CHROME" --label chrome-cft --guard off --runs "$RUNS" --out "$OUT"
node bench/run.ts --browser "$CHROME" --label chrome-cft --guard on  --runs "$RUNS" --out "$OUT"
python3 bench/analyse.py "$OUT"
