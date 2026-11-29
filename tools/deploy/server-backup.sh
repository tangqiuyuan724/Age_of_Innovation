#!/usr/bin/env bash
# 在服务器上运行：把存档复制一份到 /srv/aoi/backups/，只留最近 30 份。
# 每天凌晨 4 点自动跑一次；deploy.sh、restore.sh 动存档之前也会先跑一次。
set -euo pipefail

DB=/srv/aoi/data/aoi.sqlite
DIR=/srv/aoi/backups

if [ ! -f "$DB" ]; then
    echo "$(date '+%F %T') 还没有存档，不用备份"
    exit 0
fi

out="$DIR/aoi-$(date +%Y%m%d-%H%M%S).sqlite"
# 用 sqlite3 自己的 .backup：游戏服务器正在写存档的时候复制也不会坏
sqlite3 "$DB" ".backup '$out'"
echo "$(date '+%F %T') 备份好了：$out（$(du -h "$out" | cut -f1)）"

# 只留最新的 30 份
ls -1t "$DIR"/aoi-*.sqlite | tail -n +31 | xargs -r rm -f
