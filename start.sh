#!/bin/sh
# Linux / macOS 启动入口。需要 Python 3。
# 服务启动后会尝试打开浏览器；保持本窗口打开，Ctrl+C 停止。
cd "$(dirname "$0")" || exit 1
exec python3 windows/server.py "$@"
