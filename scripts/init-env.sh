#!/usr/bin/env bash
# Crea .env desde .env.example con secretos aleatorios (no se versionan).
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -f .env ]]; then echo ".env ya existe; no se sobrescribe."; exit 0; fi
rand() { openssl rand -hex "$1" 2>/dev/null || head -c "$1" /dev/urandom | od -An -tx1 | tr -d ' \n'; }
SECRET=$(rand 32); PG=$(rand 12)
sed -e "s/^SHARE_TOKEN_SECRET=.*/SHARE_TOKEN_SECRET=$SECRET/" \
    -e "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$PG/" \
    -e "s#^DATABASE_URL=postgres://thinknex:[^@]*@#DATABASE_URL=postgres://thinknex:$PG@#" \
    .env.example > .env
echo ".env creado con SHARE_TOKEN_SECRET y POSTGRES_PASSWORD aleatorios."
