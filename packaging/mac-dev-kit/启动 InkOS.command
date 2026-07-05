#!/bin/zsh
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
ARCH="$(uname -m)"
if [ "$ARCH" = "x86_64" ]; then
  RUNTIME_DIR="$ROOT_DIR/runtime/node-x64"
else
  RUNTIME_DIR="$ROOT_DIR/runtime/node-arm64"
fi
NODE="$RUNTIME_DIR/bin/node"
INKOS="$RUNTIME_DIR/lib/node_modules/@actalk/inkos/dist/index.js"
WORKSPACE="$ROOT_DIR/workspace"
TEMPLATE="$ROOT_DIR/workspace-template"
PORT="${INKOS_PORT:-4567}"
LOG_DIR="$WORKSPACE/.inkos/logs"
LOG_FILE="$LOG_DIR/studio.log"

export PATH="$RUNTIME_DIR/bin:/usr/bin:/bin:/usr/sbin:/sbin"

echo "InkOS macOS 开发版启动器"
echo "目录: $ROOT_DIR"
echo "架构: $ARCH"
echo "端口: $PORT"
echo ""

if [ ! -x "$NODE" ]; then
  echo "缺少内置 Node 运行时: $NODE"
  read -r "?按回车退出..."
  exit 1
fi

if [ ! -f "$INKOS" ]; then
  echo "缺少 InkOS 软件文件: $INKOS"
  read -r "?按回车退出..."
  exit 1
fi

if [ ! -d "$WORKSPACE" ]; then
  echo "首次启动，正在创建 workspace..."
  mkdir -p "$WORKSPACE"
  ditto "$TEMPLATE" "$WORKSPACE"
fi

mkdir -p "$LOG_DIR" "$WORKSPACE/books"
cd "$WORKSPACE"

if [ ! -f ".env" ]; then
  cp "env.example" ".env" 2>/dev/null || touch ".env"
  chmod 600 ".env" 2>/dev/null || true
fi

if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "端口 $PORT 已有服务在运行，直接打开浏览器。"
  open "http://localhost:$PORT" >/dev/null 2>&1 || true
  read -r "?按回车退出..."
  exit 0
fi

echo "正在启动 InkOS Studio..."
echo "模型通道和 API Key 请在网页界面里填写。"
echo "TAVILY_API_KEY 是可选搜索 key，不填也可以启动。"
echo "日志: $LOG_FILE"
echo ""

"$NODE" "$INKOS" studio --port "$PORT" > "$LOG_FILE" 2>&1 &
PID=$!

cleanup() {
  if kill -0 "$PID" >/dev/null 2>&1; then
    kill "$PID" >/dev/null 2>&1 || true
  fi
}
trap cleanup INT TERM

for i in {1..30}; do
  if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
    echo "InkOS Studio 已启动: http://localhost:$PORT"
    open "http://localhost:$PORT" >/dev/null 2>&1 || true
    echo ""
    echo "请保持此窗口打开；关闭窗口后 InkOS 服务会停止。"
    echo "需要停止时，直接关闭此窗口即可。"
    wait "$PID"
    STATUS=$?
    echo ""
    echo "InkOS Studio 已停止，退出码: $STATUS"
    echo ""
    echo "最近日志："
    tail -80 "$LOG_FILE" 2>/dev/null || true
    echo ""
    read -r "?按回车退出..."
    exit "$STATUS"
  fi
  if ! kill -0 "$PID" >/dev/null 2>&1; then
    echo "InkOS Studio 启动失败。"
    echo ""
    echo "最近日志："
    tail -80 "$LOG_FILE" 2>/dev/null || true
    echo ""
    read -r "?按回车退出..."
    exit 1
  fi
  sleep 1
done

echo "InkOS Studio 在 30 秒内没有监听端口 $PORT。"
echo ""
echo "最近日志："
tail -120 "$LOG_FILE" 2>/dev/null || true
echo ""
read -r "?按回车退出..."
exit 1
