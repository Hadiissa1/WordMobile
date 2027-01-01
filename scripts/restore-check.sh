#!/usr/bin/env bash
# Restaure une sauvegarde faite par backup.sh dans une base VIDE, puis
# vérifie qu'elle est complète et toujours protégée.
#
#   TARGET_URL=postgres://.../base_vide scripts/restore-check.sh <dossier>
#
# Vérifications : chaque table a exactement le nombre de lignes noté au
# moment de la sauvegarde ; chaque table de données a toujours la sécurité
# au niveau des lignes ; l'historique des migrations est présent ; les
# comptes Supabase Auth se relisent en entier (sans être restaurés : leur
# schéma appartient à Supabase).
# Sert à la fois au test automatique de chaque sauvegarde et à une vraie
# restauration après incident (voir docs/16-mise-en-ligne.md).
set -euo pipefail

dir="${1:?usage : restore-check.sh <dossier>}"
: "${TARGET_URL:?TARGET_URL manquant (base vide où restaurer)}"
PG_RESTORE="${PG_RESTORE:-pg_restore}"
PSQL="${PSQL:-psql}"
psql_t() { "$PSQL" "$TARGET_URL" -XAtq -v ON_ERROR_STOP=1 "$@"; }

tables=$(psql_t -c "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                     WHERE n.nspname = 'public' AND c.relkind IN ('r','p')")
if [ "$tables" != "0" ]; then
  echo "refus : la base cible n'est pas vide ($tables tables dans public)" >&2
  exit 1
fi

# Les droits et les règles de la sauvegarde citent des rôles (wordmobile_app,
# rôles Supabase...). Ceux qui manquent sont créés sans droit de connexion.
# On ne lit que les instructions de droits et de règles, pas le corps des
# fonctions.
roles=$("$PG_RESTORE" --no-owner -f - "$dir/public.dump" \
  | grep -E '^(GRANT|REVOKE|ALTER DEFAULT PRIVILEGES|CREATE POLICY|  *TO )' \
  | grep -oE '(TO|FROM|FOR ROLE) [a-z_][a-z0-9_]*' \
  | awk '{print $NF}' | sort -u || true)
for r in $roles wordmobile_app; do
  case "$r" in public|current_user|session_user|pg_*) continue ;; esac
  psql_t -c "DO \$\$ BEGIN
               IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '$r') THEN
                 CREATE ROLE \"$r\" NOLOGIN NOBYPASSRLS;
               END IF;
             END \$\$;" >/dev/null
done

# Le schéma public existe déjà dans toute base neuve : on saute sa création
# (et son commentaire), on restaure tout le reste.
list=$(mktemp)
trap 'rm -f "$list"' EXIT
"$PG_RESTORE" --list "$dir/public.dump" \
  | grep -vE '^[0-9]+; [0-9]+ [0-9]+ (SCHEMA|COMMENT) - (public|SCHEMA public) ' > "$list"
"$PG_RESTORE" --dbname="$TARGET_URL" --no-owner --exit-on-error --use-list="$list" "$dir/public.dump"

fail=0
while IFS=$'\t' read -r table expected; do
  got=$(psql_t -c "SELECT count(*) FROM public.\"$table\"")
  if [ "$got" != "$expected" ]; then
    echo "ÉCART : $table : $got lignes restaurées, $expected attendues" >&2
    fail=1
  fi
done < "$dir/counts.tsv"

no_rls=$(psql_t -c "SELECT string_agg(c.relname, ', ') FROM pg_class c
                     JOIN pg_namespace n ON n.oid = c.relnamespace
                    WHERE n.nspname = 'public' AND c.relkind IN ('r','p')
                      AND NOT c.relrowsecurity AND c.relname <> '_sqlx_migrations'")
if [ -n "$no_rls" ]; then
  echo "ÉCART : tables sans sécurité par ligne après restauration : $no_rls" >&2
  fail=1
fi

migrations=$(psql_t -c "SELECT count(*) FROM _sqlx_migrations WHERE success")
if [ "$migrations" -lt 1 ]; then
  echo "ÉCART : historique des migrations absent" >&2
  fail=1
fi

if [ -f "$dir/auth.dump" ]; then
  "$PG_RESTORE" -f /dev/null "$dir/auth.dump"
  expected=$(cat "$dir/auth-users")
  got=$("$PG_RESTORE" --data-only --table=users -f - "$dir/auth.dump" \
    | awk '/^COPY /{on=1; next} /^\\\.$/{on=0} on{n++} END{print n+0}')
  if [ "$got" != "$expected" ]; then
    echo "ÉCART : comptes : $got dans la sauvegarde, $expected attendus" >&2
    fail=1
  fi
fi

if [ "$fail" != "0" ]; then
  echo "restauration NON conforme" >&2
  exit 1
fi
echo "restauration vérifiée : $(wc -l < "$dir/counts.tsv") tables, comptes identiques, sécurité par ligne active, $migrations migrations"
