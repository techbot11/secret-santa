#!/bin/sh
# Re-renders the share image and touch icon from the HTML sources in this folder.
set -e
cd "$(dirname "$0")/../.."
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
"$CHROME" --headless=new --disable-gpu --hide-scrollbars --allow-file-access-from-files --force-device-scale-factor=1 \
  --window-size=1200,630 --virtual-time-budget=3000 --screenshot=public/og.png "file://$PWD/scripts/og/og.html"
"$CHROME" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
  --window-size=180,180 --screenshot=public/apple-touch-icon.png "file://$PWD/scripts/og/icon.html"
