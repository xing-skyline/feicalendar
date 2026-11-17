#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
for application in release/mac-arm64/FeiCalendar.app release/mac/FeiCalendar.app; do
  if [ -d "$application" ]; then
    exec open "$application"
  fi
done
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
if [ ! -d node_modules ]; then
  npm ci
fi
npm run build
exec npm start
