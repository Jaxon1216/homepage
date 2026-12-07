#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${CMS_BACKUP_DATABASE_URL:?Set CMS_BACKUP_DATABASE_URL explicitly}"
command -v pg_dump >/dev/null || { echo "pg_dump (PostgreSQL client) is required"; exit 1; }
dest="${1:-backups}"
mkdir -p "$dest"
file="$dest/homepage-$(date -u +%Y%m%dT%H%M%SZ).dump"
temp="${file}.partial"
trap 'rm -f "$temp"' EXIT
PGDATABASE="$CMS_BACKUP_DATABASE_URL" pg_dump --format=custom --no-owner --no-acl --file="$temp"
mv "$temp" "$file"
echo "Backup saved: $file"
