#!/usr/bin/env bash
# Sauvegarde la base en ligne décrite dans scripts/backup.env.
#
#   PGPASSWORD=... scripts/backup-online.sh <dossier>
#
# Le mot de passe passe par l'environnement, jamais par l'adresse : il n'y a
# donc rien à encoder, et il n'apparaît pas dans la liste des processus.
# La connexion est chiffrée et le certificat de Supabase est vérifié.
set -euo pipefail

out="${1:?usage : backup-online.sh <dossier>}"
: "${PGPASSWORD:?PGPASSWORD manquant (mot de passe de la base)}"
here="$(cd "$(dirname "$0")" && pwd)"
. "$here/backup.env"
export PGSSLMODE="${PGSSLMODE:-verify-full}"
export PGSSLROOTCERT="${PGSSLROOTCERT:-$here/../crates/server/supabase-ca-2021.crt}"
export PGCONNECT_TIMEOUT=20

# Supabase place un projet derrière l'un de ses poolers : le premier qui
# connaît le projet est le bon.
for host in $BACKUP_DATABASE_HOSTS; do
  url="postgresql://$BACKUP_DATABASE_USER@$host/postgres"
  if "${PSQL:-psql}" "$url" -XAtqc 'SELECT 1' >/dev/null; then
    echo "connexion : $host"
    DATABASE_URL="$url" exec "$here/backup.sh" "$out"
  fi
done
echo "::error::Aucune sauvegarde : connexion à la base refusée (mot de passe changé ou projet en pause ?)" >&2
exit 1
