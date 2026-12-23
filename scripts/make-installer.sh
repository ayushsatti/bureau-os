#!/usr/bin/env bash
# Builds release/Bureau-Setup-<version>.exe from release/win-unpacked using makensis (no Wine needed).
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=$(node -p "require('./package.json').version")
NSIS_DIR=${NSIS_DIR:-$(ls -d ~/.cache/electron-builder/nsis-3*/nsis-3*/ 2>/dev/null | head -1)}
if command -v makensis >/dev/null 2>&1 && [ -z "${NSIS_DIR}" ]; then MAKENSIS=makensis; else MAKENSIS="${NSIS_DIR}linux/makensis"; export NSISDIR="${NSIS_DIR}"; fi
cd desktop
"$MAKENSIS" -V2 -DVERSION="$VERSION" installer.nsi
