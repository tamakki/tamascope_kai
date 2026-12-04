#!/usr/bin/env bash
set -euo pipefail

sources=(.build/source/{swedate,swehouse,swejpl,swemmoon,swemplan,sweph,swephlib,swecl,swehel}.c)
flags=(-O2 -I.build/source)
if [[ "${1:-}" == "browser" ]]; then
  mkdir -p .build/browser
  emcc "${flags[@]}" tools/browser-ephemeris.c "${sources[@]}" \
    --no-entry -sENVIRONMENT=web -sMODULARIZE=1 -sEXPORT_ES6=1 -sFORCE_FILESYSTEM=1 \
    -sEXPORTED_RUNTIME_METHODS=FS,cwrap,HEAPF64 -o .build/browser/ephemeris.mjs
  exit
fi

mkdir -p .build/output

cc "${flags[@]}" tools/compare-ephemeris.c "${sources[@]}" -lm -o .build/output/native
emcc "${flags[@]}" tools/compare-ephemeris.c "${sources[@]}" \
  -sENVIRONMENT=node -sEXIT_RUNTIME=1 --preload-file .build/ephe@/ephe \
  -o .build/output/wasm.cjs
.build/output/native .build/ephe > .build/output/native.tsv
(cd .build/output && node wasm.cjs /ephe > wasm.tsv)
