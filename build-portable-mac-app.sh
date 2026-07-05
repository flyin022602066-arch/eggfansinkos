#!/bin/zsh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
APP_NAME="InkOS Writing Hub.app"
OUT_ROOT="/Users/xxx/inkos-hub"
STAGE="$OUT_ROOT/InkOS-Writing-Hub-Portable"
APP="$STAGE/$APP_NAME"
RES="$APP/Contents/Resources"
MACOS="$APP/Contents/MacOS"
NODE_VERSION="22.22.1"
NODE_DIST="node-v$NODE_VERSION-darwin-arm64"
NODE_TARBALL="/tmp/inkos-runtime-check/$NODE_DIST.tar.xz"
NODE_URL="https://nodejs.org/dist/v$NODE_VERSION/$NODE_DIST.tar.xz"
ZIP_PATH="$OUT_ROOT/InkOS-Writing-Hub-mac-portable.zip"

rm -rf "$STAGE" "$ZIP_PATH"
mkdir -p "$MACOS" "$RES/runtime" "$RES/project-template"

if [ ! -f "$NODE_TARBALL" ]; then
  mkdir -p "$(dirname "$NODE_TARBALL")"
  curl -L -o "$NODE_TARBALL" "$NODE_URL"
fi

TMP_NODE="$(mktemp -d)"
tar -xf "$NODE_TARBALL" -C "$TMP_NODE"
ditto "$TMP_NODE/$NODE_DIST" "$RES/runtime/node"
rm -rf "$TMP_NODE"

mkdir -p "$RES/runtime/node/lib/node_modules/@actalk"
ditto "/opt/homebrew/opt/node@22/lib/node_modules/@actalk/inkos" "$RES/runtime/node/lib/node_modules/@actalk/inkos"

rsync -a "$ROOT/" "$RES/project-template/" \
  --exclude '.env' \
  --exclude '.inkos/secrets.json' \
  --exclude '.inkos/session.json' \
  --exclude '.inkos/sessions/' \
  --exclude '.inkos/logs/' \
  --exclude 'node_modules/' \
  --exclude '.DS_Store' \
  --exclude '*/.DS_Store' \
  --exclude '.write.lock' \
  --exclude '*/.write.lock' \
  --exclude 'InkOS Studio.app/' \
  --exclude 'InkOS Writing Hub.app/' \
  --exclude '启动 InkOS Studio.command' \
  --exclude 'build-portable-mac-app.sh'

find "$RES/project-template" -name '.DS_Store' -o -name '.write.lock' -delete
rm -rf "$RES/project-template/.inkos/sessions" "$RES/project-template/.inkos/logs"
rm -f "$RES/project-template/.inkos/secrets.json" "$RES/project-template/.inkos/session.json"

cat > "$APP/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>zh_CN</string>
  <key>CFBundleDisplayName</key>
  <string>InkOS Writing Hub</string>
  <key>CFBundleExecutable</key>
  <string>InkOSWritingHub</string>
  <key>CFBundleIdentifier</key>
  <string>local.inkos.writing-hub.portable</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>InkOS Writing Hub</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>1.0</string>
  <key>CFBundleVersion</key>
  <string>1</string>
  <key>LSMinimumSystemVersion</key>
  <string>12.0</string>
</dict>
</plist>
PLIST

cat > "$MACOS/InkOSWritingHub" <<'LAUNCHER'
#!/bin/zsh
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
RES="$APP_DIR/Resources"
NODE="$RES/runtime/node/bin/node"
INKOS="$RES/runtime/node/lib/node_modules/@actalk/inkos/dist/index.js"
DATA_DIR="$HOME/Library/Application Support/InkOS Writing Hub"
PROJECT_DIR="$DATA_DIR/writing-hub"
PORT="${INKOS_PORT:-4567}"

export PATH="$RES/runtime/node/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export INKOS_PORT="$PORT"

dialog() {
  /usr/bin/osascript -e "display dialog \"$1\" buttons {\"好\"} default button \"好\" with title \"InkOS Writing Hub\"" >/dev/null 2>&1 || true
}

mkdir -p "$DATA_DIR"

if [ ! -d "$PROJECT_DIR" ]; then
  ditto "$RES/project-template" "$PROJECT_DIR"
fi

mkdir -p "$PROJECT_DIR/.inkos" "$PROJECT_DIR/.inkos/logs"
cd "$PROJECT_DIR"

if [ ! -f ".env" ]; then
  cp "env.example" ".env" 2>/dev/null || touch ".env"
  chmod 600 ".env" 2>/dev/null || true
fi

if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  open "http://localhost:$PORT" >/dev/null 2>&1 || true
  exit 0
fi

nohup "$NODE" "$INKOS" studio --port "$PORT" > "$PROJECT_DIR/.inkos/logs/studio.log" 2>&1 &
sleep 2

if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  open "http://localhost:$PORT" >/dev/null 2>&1 || true
else
  open "$PROJECT_DIR/.inkos/logs/studio.log" >/dev/null 2>&1 || true
  dialog "启动失败，已打开日志文件。"
  exit 1
fi
LAUNCHER

chmod +x "$MACOS/InkOSWritingHub"
chmod -R u+rwX,go+rX "$APP"
plutil -lint "$APP/Contents/Info.plist" >/dev/null

(cd "$OUT_ROOT" && ditto -c -k --norsrc --keepParent "$(basename "$STAGE")" "$ZIP_PATH")
echo "$ZIP_PATH"
