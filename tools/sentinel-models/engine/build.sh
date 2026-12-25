#!/bin/sh
cd "$(dirname "$0")" && clang --target=wasm32 -O3 -msimd128 -mbulk-memory -fno-builtin-memcpy -fno-builtin-memset -nostdlib -Wl,--no-entry -Wl,--strip-all -Wl,--import-memory -o ../../../public/sentinel/data/eye.wasm eye.c
