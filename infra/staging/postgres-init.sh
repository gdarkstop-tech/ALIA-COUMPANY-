#!/usr/bin/env bash
# First start only: creates the three least-privilege roles and the staging database.
set -euo pipefail
GHAYARLY_OWNER_PASSWORD="$(cat /run/secrets/db_owner_password)" \
GHAYARLY_APP_PASSWORD="$(cat /run/secrets/db_app_password)" \
GHAYARLY_AUTH_PASSWORD="$(cat /run/secrets/db_auth_password)" \
GHAYARLY_DATABASES=dmw_staging PSQL="psql -U postgres" bash /opt/dmw/db-bootstrap.sh
