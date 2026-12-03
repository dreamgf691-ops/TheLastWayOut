#!/usr/bin/env bash
# Regenerate every app icon from build-assets/icon.svg (+ icon-foreground.svg).
# Outputs:
#   build-assets/icon.png            512  (electron-builder linux + window icon)
#   build-assets/icon-256.png        256  (small uses)
#   build-assets/icon.ico            multi-size Windows icon (16..256)
#   android mipmap ic_launcher*      legacy + round + adaptive foreground
#   android adaptive background      dark colour
# Requires ImageMagick (`convert`).
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")/.."
BA=build-assets
RES=android/app/src/main/res

echo "rasterising $BA/icon.svg ..."
# Full-bleed PNG (rounded corners are in the art; electron/linux use the PNG directly)
convert -background none "$BA/icon.svg" -resize 512x512 "$BA/icon.png"
convert -background none "$BA/icon.svg" -resize 256x256 "$BA/icon-256.png"

# Windows .ico with the standard ladder of sizes (all frames from the vector)
convert -background none "$BA/icon.svg" -define icon:auto-resize=256,128,64,48,32,24,16 "$BA/icon.ico"
echo "wrote $BA/icon.png, $BA/icon-256.png, $BA/icon.ico"

# ---- Android launcher icons ----
# Legacy square / round: sizes per density (mdpi 48 .. xxxhdpi 192)
declare -A SZ=([mdpi]=48 [hdpi]=72 [xhdpi]=96 [xxhdpi]=144 [xxxhdpi]=192)
# Adaptive foreground: 108dp grid => mdpi 108 .. xxxhdpi 432
declare -A FGSZ=([mdpi]=108 [hdpi]=162 [xhdpi]=216 [xxhdpi]=324 [xxxhdpi]=432)

for d in mdpi hdpi xhdpi xxhdpi xxxhdpi; do
  s=${SZ[$d]}; fg=${FGSZ[$d]}
  # legacy square: full art, rounded corners baked in
  convert -background none "$BA/icon.svg" -resize ${s}x${s} "$RES/mipmap-$d/ic_launcher.png"
  # round: same art (the launcher masks it to a circle; the dark bg fills the corners)
  convert -background none "$BA/icon.svg" -resize ${s}x${s} "$RES/mipmap-$d/ic_launcher_round.png"
  # adaptive foreground: transparent, centred figure inside the safe zone
  convert -background none "$BA/icon-foreground.svg" -resize ${fg}x${fg} "$RES/mipmap-$d/ic_launcher_foreground.png"
done
echo "wrote android legacy/round/foreground at all densities"

# ---- Android splash screens ----
# Dark background with the app icon centred, so a cold start never flashes the
# white Capacitor logo. Each splash keeps its existing pixel dimensions.
for f in $(find "$RES" -name splash.png); do
  dims=$(identify -format '%wx%h' "$f" 2>/dev/null || true)
  [ -z "$dims" ] && continue
  w=${dims%x*}; h=${dims#*x}
  short=$(( w < h ? w : h ))
  icon=$(( short * 38 / 100 ))                       # icon ~38% of the short edge
  convert -size ${w}x${h} xc:'#07080a' \
    \( "$BA/icon.png" -resize ${icon}x${icon} \) \
    -gravity center -composite "$f"
done
echo "wrote android splash screens (dark + centred icon)"
