#!/bin/sh
# 必要な物: clang と wasm-ld (18以上)、typescript (tsc)、esbuild
set -e
D=$(cd "$(dirname "$0")" && pwd); cd "$D"; rm -rf "$D/dist"; mkdir -p "$D/dist/out"
clang --target=wasm32 -O3 -fno-unroll-loops -msimd128 -mbulk-memory -mnontrapping-fptoint -ffreestanding -fno-builtin-memset -fno-builtin-memcpy -nostdlib -Wall \
  -Wl,--no-entry -Wl,--export=__heap_base -Wl,--strip-all -Wl,--export-dynamic -Wl,-z,stack-size=65536 -o dist/core.wasm src/core.c
printf 'export const wasmBase64 = "%s";\n' "$(base64 -w0 dist/core.wasm)" > src/wasm.ts
tsc
esbuild dist/index.js --bundle --minify --format=esm --banner:js='/*! eardsp, MIT License, Copyright (c) 2026 hamaup. Follows librosa, ISC License, Copyright (c) 2013--2023 librosa development team; loudness filters as in libebur128, MIT License, Copyright (c) 2011 Jan Kokemueller. Full texts: THIRD_PARTY_LICENSES */' --outfile=dist/out/index.js --log-level=error
esbuild dist/rhythm.js dist/onsets.js dist/engine.js --bundle --splitting --format=esm --outdir="${DEV:-dist/dev}" --log-level=error
rm -rf dist/dev; rm -f dist/*.js dist/core.wasm dist/wasm.d.ts dist/weights*.d.ts dist/onsets.d.ts dist/loudness.d.ts dist/engine.d.ts dist/rhythm.d.ts; mv dist/out/* dist/; rmdir dist/out
echo "index: gzip $(gzip -9c dist/index.js | wc -c) bytes"
