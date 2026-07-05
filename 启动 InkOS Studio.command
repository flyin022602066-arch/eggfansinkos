#!/bin/zsh
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$PROJECT_DIR"

PORT="${INKOS_PORT:-4567}"

echo "InkOS Studio 一键启动"
echo "项目目录: $PROJECT_DIR"
echo "端口: $PORT"
echo ""

export PATH="/opt/homebrew/bin:/usr/local/bin:/opt/homebrew/opt/node@22/bin:$PATH"

if ! command -v inkos >/dev/null 2>&1; then
  echo "未检测到 inkos 命令。"
  echo ""
  echo "请先安装 Node.js 22 和 InkOS："
  echo "  npm install -g @actalk/inkos"
  echo ""
  echo "安装完成后，再双击本文件启动。"
  read -r "?按回车退出..."
  exit 1
fi

if [ ! -f ".env" ]; then
  if [ -f "env.example" ]; then
    cp "env.example" ".env"
    chmod 600 ".env" 2>/dev/null || true
  else
    touch ".env"
    chmod 600 ".env" 2>/dev/null || true
  fi
  echo "已生成空的 .env。TAVILY_API_KEY 是可选项，可稍后按需填写。"
fi

LOCK_COUNT="$(find books -name '.write.lock' -type f 2>/dev/null | wc -l | tr -d ' ')"
if [ "$LOCK_COUNT" != "0" ]; then
  echo "检测到 $LOCK_COUNT 个历史写作锁，可能是上次异常退出留下的。"
  echo "如果确认没有其他 InkOS 正在写作，可以删除对应 .write.lock 后再启动。"
  find books -name '.write.lock' -type f 2>/dev/null
  read -r "?按回车继续启动，或按 Ctrl+C 取消..."
fi

if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "端口 $PORT 已经有服务在运行，直接打开浏览器。"
  open "http://localhost:$PORT" >/dev/null 2>&1 || true
  read -r "?按回车退出..."
  exit 0
fi

echo "正在启动 InkOS Studio..."
open "http://localhost:$PORT" >/dev/null 2>&1 || true
exec inkos studio --port "$PORT"
