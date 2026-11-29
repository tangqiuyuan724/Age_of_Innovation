#!/usr/bin/env bash
# 在你的 Mac 上运行：登录到服务器，或者在服务器上执行一条命令。
#   ./tools/deploy/ssh.sh                          登录进去（exit 退出）
#   ./tools/deploy/ssh.sh pm2 logs aoi --lines 50  看游戏服务器最近的日志
source "$(dirname "$0")/common.sh"
exec ssh "${SSH_OPTS[@]}" "$SSH_USER@$SERVER_IP" "$@"
