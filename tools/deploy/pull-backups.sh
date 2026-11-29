#!/usr/bin/env bash
# 在你的 Mac 上运行：先让服务器备份一次，再把服务器上所有备份下载到仓库的 backups/ 文件夹。
#   ./tools/deploy/pull-backups.sh
# backups/ 不提交到 git（.gitignore 里加了）。
source "$(dirname "$0")/common.sh"

step "服务器上备份一次"
remote "bash $AOI_ROOT/current/tools/deploy/server-backup.sh"

step "下载到 backups/"
mkdir -p "$REPO_DIR/backups"
remote "cd $AOI_ROOT/backups && tar -c aoi-*.sqlite" | tar -x -C "$REPO_DIR/backups"
ls -lt "$REPO_DIR/backups" | head -6
echo "（一共 $(ls "$REPO_DIR"/backups/aoi-*.sqlite | wc -l | tr -d ' ') 份）"
