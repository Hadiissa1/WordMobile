#!/usr/bin/env bash
# Sauvegarde logique de la base WordMobile.
#
#   DATABASE_URL=postgres://... scripts/backup.sh <dossier>
#
# Produit dans <dossier> :
#   public.dump   les données de WordMobile (schéma public), format pg_dump
#                 « custom » (compressé, restaurable table par table) ;
#   auth.dump     les comptes Supabase Auth (schéma auth), s'il existe ;
#   auth-users    le nombre de comptes dans auth.dump ;
#   counts.tsv    le nombre de lignes de chaque table, pour vérifier une
#                 restauration.
#
# Il faut une connexion avec le rôle propriétaire (pg_dump doit tout lire,
# y compris sous la sécurité au niveau des lignes), et un pg_dump de version
# au moins égale à celle du serveur (PG_DUMP=/chemin/vers/pg_dump).
# Le contenu n'est jamais affiché : seulement des tailles et des comptes.
set -euo pipefail

out="${1:?usage : backup.sh <dossier>}"
: "${DATABASE_URL:?DATABASE_URL manquant}"
PG_DUMP="${PG_DUMP:-pg_dump}"
PSQL="${PSQL:-psql}"
mkdir -p "$out"
umask 077

"$PG_DUMP" --dbname="$DATABASE_URL" --format=custom --schema=public \
  --no-owner --file="$out/public.dump"

has_auth=$("$PSQL" "$DATABASE_URL" -XAtq -c \
  "SELECT count(*) FROM pg_namespace WHERE nspname = 'auth'")
if [ "$has_auth" = "1" ]; then
  # Données seules : la structure du schéma auth appartient à Supabase.
  "$PG_DUMP" --dbname="$DATABASE_URL" --format=custom --schema=auth \
    --data-only --no-owner --file="$out/auth.dump"
  "$PSQL" "$DATABASE_URL" -XAtq -v ON_ERROR_STOP=1 \
    -c "SELECT count(*) FROM auth.users" > "$out/auth-users"
fi

# Comptes exacts de chaque table du schéma public.
"$PSQL" "$DATABASE_URL" -XAtq -v ON_ERROR_STOP=1 <<'SQL' > "$out/counts.tsv"
SELECT format('SELECT %L || E''\t'' || count(*) FROM public.%I;', c.relname, c.relname)
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
 ORDER BY c.relname
\gexec
SQL

echo "sauvegarde faite :"
ls -l "$out" | awk 'NR>1 {print "  " $NF " (" $5 " octets)"}'
echo "  $(wc -l < "$out/counts.tsv") tables comptées"
