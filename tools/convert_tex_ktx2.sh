#!/usr/bin/env bash
# Batch-convert public/tex/*.jpg PBR textures to KTX2 (Basis Universal) for mobile GPU compression.
# Requires KTX-Software (`ktx` v4.3+ or `toktx`). Install from:
#   https://github.com/KhronosGroup/KTX-Software/releases
#
# Usage:
#   ./tools/convert_tex_ktx2.sh [--force] [--uastc-diff] [dir]
#
# Defaults:
#   - *_diff.jpg  -> sRGB, mipmapped, ETC1S (small download; pass --uastc-diff for UASTC)
#   - *_nor.jpg   -> linear, mipmapped, UASTC (preserves normal vector precision)
#   - *_rough.jpg -> linear, mipmapped, UASTC (preserves roughness precision)

set -euo pipefail

FORCE=0
UASTC_DIFF=0
TEX_DIR="public/tex"

for arg in "$@"; do
  case "$arg" in
    --force) FORCE=1 ;;
    --uastc-diff) UASTC_DIFF=1 ;;
    *) TEX_DIR="$arg" ;;
  esac
done

if command -v ktx >/dev/null 2>&1; then
  TOOL="ktx"
elif command -v toktx >/dev/null 2>&1; then
  TOOL="toktx"
else
  echo "Error: neither 'ktx' nor 'toktx' found in PATH." >&2
  echo "Install KTX-Software from https://github.com/KhronosGroup/KTX-Software/releases" >&2
  exit 1
fi

if [[ ! -d "$TEX_DIR" ]]; then
  echo "Error: texture directory '$TEX_DIR' not found." >&2
  exit 1
fi

shopt -s nullglob
count=0
skipped=0

for src in "$TEX_DIR"/*.jpg; do
  dst="${src%.jpg}.ktx2"
  if [[ "$FORCE" -eq 0 && -f "$dst" && "$dst" -nt "$src" ]]; then
    skipped=$((skipped + 1))
    continue
  fi

  base="$(basename "$src")"
  is_diff=0
  if [[ "$base" == *_diff.jpg ]]; then
    is_diff=1
  fi

  echo "[$TOOL] $src -> $dst"
  if [[ "$TOOL" == "ktx" ]]; then
    if [[ "$is_diff" -eq 1 ]]; then
      if [[ "$UASTC_DIFF" -eq 1 ]]; then
        ktx create --format R8G8B8A8_SRGB --assign-oetf srgb --generate-mipmap --encode uastc --uastc-quality 2 --zstd 18 "$src" "$dst"
      else
        ktx create --format R8G8B8A8_SRGB --assign-oetf srgb --generate-mipmap --encode basis-lz --qlevel 192 "$src" "$dst"
      fi
    else
      ktx create --format R8G8B8A8_UNORM --assign-oetf linear --generate-mipmap --encode uastc --uastc-quality 2 --zstd 18 "$src" "$dst"
    fi
  else
    if [[ "$is_diff" -eq 1 ]]; then
      if [[ "$UASTC_DIFF" -eq 1 ]]; then
        toktx --t2 --srgb --genmipmap --uastc 2 --zcmp 18 "$dst" "$src"
      else
        toktx --t2 --srgb --genmipmap --bcmp --qlevel 192 "$dst" "$src"
      fi
    else
      toktx --t2 --linear --genmipmap --uastc 2 --zcmp 18 "$dst" "$src"
    fi
  fi
  count=$((count + 1))
done

echo "Done: converted $count texture(s), skipped $skipped up-to-date."
