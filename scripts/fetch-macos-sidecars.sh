#!/usr/bin/env bash
set -euo pipefail

# Fetches static FFmpeg/FFprobe builds from ffmpeg.martin-riedl.de for the
# current Mac architecture. Those builds include GPL components (x264/x265),
# so review THIRD_PARTY_NOTICES.md and comply with GPLv3 before redistributing
# the resulting app.

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="$ROOT/src-tauri/binaries"
mkdir -p "$DEST"

case "$(uname -m)" in
  arm64) ARCH="arm64"; TRIPLE="aarch64-apple-darwin" ;;
  x86_64) ARCH="amd64"; TRIPLE="x86_64-apple-darwin" ;;
  *) echo "Unsupported architecture: $(uname -m)" >&2; exit 1 ;;
esac

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

for TOOL in ffmpeg ffprobe; do
  TARGET="$DEST/${TOOL}-${TRIPLE}"
  if [ -f "$TARGET" ] && [ "${1:-}" != "--force" ]; then
    echo "$TARGET already exists (pass --force to replace it)."
    continue
  fi
  URL="https://ffmpeg.martin-riedl.de/redirect/latest/macos/${ARCH}/snapshot/${TOOL}.zip"
  echo "Downloading $TOOL from $URL"
  curl -fL --retry 3 -o "$TMP/${TOOL}.zip" "$URL"
  rm -rf "$TMP/${TOOL}"
  mkdir -p "$TMP/${TOOL}"
  unzip -q "$TMP/${TOOL}.zip" -d "$TMP/${TOOL}"
  BIN="$(find "$TMP/${TOOL}" -type f -name "$TOOL" | head -n 1)"
  if [ -z "$BIN" ]; then echo "Could not find $TOOL in the downloaded archive." >&2; exit 1; fi
  cp "$BIN" "$TARGET"
  chmod +x "$TARGET"
done

echo "Done. Ensure FFmpeg/FFprobe license and source notices are included in your release."
