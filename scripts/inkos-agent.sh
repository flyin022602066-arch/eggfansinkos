#!/bin/bash
# InkOS Agent Wrapper for OpenClaw
# Usage: ./inkos-agent.sh "写第一章" [book-id]

cd ~/inkos-hub/writing-hub

BOOK_ID="${2:-测试小说}"
MESSAGE="$1"

if [ -z "$MESSAGE" ]; then
  echo "用法: $0 \"指令\" [书籍ID]"
  exit 1
fi

echo "📖 InkOS 智能写作代理"
echo "━━━━━━━━━━━━━━━━━━━━"
echo "书籍: $BOOK_ID"
echo "指令: $MESSAGE"
echo ""
echo "⏳ 正在处理..."

# Run inkos interact with JSON output
RESULT=$(inkos interact --json --message "$MESSAGE" --book "$BOOK_ID" 2>&1)

# Check if it's valid JSON
if echo "$RESULT" | python3 -c "import sys,json; json.load(sys.stdin)" 2>/dev/null; then
  # Extract response text
  RESPONSE=$(echo "$RESULT" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('responseText',''))" 2>/dev/null)
  
  if [ -n "$RESPONSE" ]; then
    echo "$RESPONSE"
  else
    echo "❌ 未获取到有效回复"
    echo "原始输出: $RESULT"
  fi
else
  echo "❌ 执行失败"
  echo "$RESULT"
fi
