#!/bin/sh
# Download a dump from the private postgres-backups folder in Spaces, then:
# KUBECONFIG=/path/to/kubeconfig ./scripts/restore-postgres.sh /path/to/bonvoy.dump
set -eu

if [ "$#" -ne 1 ] || [ ! -s "$1" ]; then
  echo "Usage: $0 path/to/downloaded.dump" >&2
  exit 1
fi

# createdb must succeed before pg_restore runs, so an existing database is never overwritten.
database="bonvoy_restore_$(date -u +%Y%m%d_%H%M%S)_$$"
kubectl -n bonvoy exec postgres-0 -- createdb -U bonvoy -T template0 "$database"
kubectl -n bonvoy exec -i postgres-0 -- pg_restore -U bonvoy -d "$database" \
  --single-transaction --no-owner --no-privileges < "$1"
echo "Restored database: $database"
kubectl -n bonvoy exec postgres-0 -- psql -U bonvoy -d "$database" \
  -c 'SELECT count(*) AS applied_migrations FROM _prisma_migrations;'
