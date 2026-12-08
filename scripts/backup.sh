#!/bin/sh
# 备份 Docker 里的 PostgreSQL：scripts/backup.sh [输出目录，默认 ./backups]
# 定时备份（crontab）：0 4 * * * cd /path/to/botc && scripts/backup.sh /backup
# 加 KEEP=N 只保留最近 N 份（默认 14）。
set -eu
cd "$(dirname "$0")/.."
out="${1:-backups}"
keep="${KEEP:-14}"
mkdir -p "$out"
file="$out/botc-$(date +%Y%m%d-%H%M%S).sql.gz"
# --clean --if-exists：恢复时先删再建，可以直接覆盖到已有的库
docker compose exec -T db pg_dump -U botc --clean --if-exists botc | gzip > "$file.tmp"
mv "$file.tmp" "$file"
echo "已备份：$file（$(du -h "$file" | cut -f1)）"
ls -1t "$out"/botc-*.sql.gz | tail -n +"$((keep + 1))" | while read -r old; do rm -f "$old"; echo "删除旧备份：$old"; done
