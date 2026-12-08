#!/bin/sh
# 从备份恢复：scripts/restore.sh backups/botc-xxx.sql.gz
# 会覆盖当前数据库里的所有房间和对局；恢复后重启后端，让内存里的房间从库里重新载入。
set -eu
cd "$(dirname "$0")/.."
[ $# -eq 1 ] && [ -f "$1" ] || { echo "用法：scripts/restore.sh 备份文件.sql.gz"; exit 1; }
if [ "${YES:-}" != "1" ]; then
  printf "将用 %s 覆盖当前数据库，确定吗？输入 yes 继续：" "$1"
  read -r ans
  [ "$ans" = "yes" ] || { echo "已取消"; exit 1; }
fi
gunzip -c "$1" | docker compose exec -T db psql -q -v ON_ERROR_STOP=1 -U botc botc
docker compose restart botc
echo "已恢复：$1"
