#!/usr/bin/env bash
# Re-encode every shipped voice clip to Opus @ 32 kbps mono.
#
# Why: the source clips are Vorbis @ ~96 kbps mono (44100 Hz), ~56 MB total.
# They are spoken dialogue, not music, so Opus @ 32 kbps mono is transparent for
# this content and cuts the payload by roughly half. Browsers and Electron all
# decode Opus in an .ogg container.
#
# Usage:
#   tools/reencode-voice.sh            # in place, with a .bak-vorbis backup dir
#   tools/reencode-voice.sh --dry-run  # report sizes only
#   tools/reencode-voice.sh --restore  # put the Vorbis originals back
#
# The script is idempotent: a clip already tagged as Opus is skipped.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")/.."

SRC=public/voice
# Backups live on the same filesystem as the repo (portable), not /tmp which is
# often a small tmpfs. Override with TLWO_VOICE_BACKUP if needed.
BACKUP=${TLWO_VOICE_BACKUP:-.voice-vorbis-backup}
DRY=0; RESTORE=0
for a in "$@"; do case "$a" in --dry-run) DRY=1;; --restore) RESTORE=1;; esac; done

if [ "$RESTORE" = 1 ]; then
  [ -d "$BACKUP" ] || { echo "no backup at $BACKUP"; exit 1; }
  cp -a "$BACKUP"/. "$SRC"/
  echo "restored Vorbis originals from $BACKUP"
  exit 0
fi

command -v ffmpeg >/dev/null || { echo "ffmpeg is required"; exit 1; }

codec() { ffprobe -v error -select_streams a:0 -show_entries stream=codec_name -of default=nw=1:nk=1 "$1" 2>/dev/null || echo "?"; }

total_before=0; total_after=0; n=0; skipped=0
mkdir -p "$BACKUP"
while IFS= read -r -d '' f; do
  rel=${f#"$SRC"/}
  before=$(stat -c %s "$f")
  total_before=$((total_before + before))
  if [ "$(codec "$f")" = "opus" ]; then skipped=$((skipped+1)); total_after=$((total_after + before)); continue; fi
  if [ "$DRY" = 1 ]; then
    # 32 kbps ≈ 4000 bytes/s; use the real duration for an accurate estimate
    dur=$(ffprobe -v error -show_entries format=duration -of default=nw=1:nk=1 "$f" 2>/dev/null || echo 0)
    est=$(awk -v d="$dur" 'BEGIN{printf "%d", d*4000}')
    total_after=$((total_after + est)); n=$((n+1)); continue
  fi
  mkdir -p "$BACKUP/$(dirname "$rel")"
  [ -e "$BACKUP/$rel" ] || cp -p "$f" "$BACKUP/$rel"
  tmp="$f.opus.tmp"
  ffmpeg -y -hide_banner -loglevel error -i "$f" -c:a libopus -b:a 32k -ac 1 -application voip -f opus "$tmp"
  mv "$tmp" "$f"
  after=$(stat -c %s "$f"); total_after=$((total_after + after)); n=$((n+1))
done < <(find "$SRC" -name '*.ogg' -print0)

awk -v b="$total_before" -v a="$total_after" -v n="$n" -v s="$skipped" 'BEGIN{
  printf "encoded %d clips (%d already opus), %.1f MB -> %.1f MB (saved %.1f MB, %.0f%%)\n",
    n, s, b/1048576, a/1048576, (b-a)/1048576, (b-a)*100/(b?b:1)
}'
