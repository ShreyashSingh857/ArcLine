#!/bin/sh
set -eu

# The official PostgreSQL image runs this script only for a fresh data volume.
psql --username "$POSTGRES_USER" --dbname postgres --set=ON_ERROR_STOP=1 \
  --set=arcline_password="$ARCLINE_DB_PASSWORD" \
  --set=modulehub_password="$MODULEHUB_DB_PASSWORD" <<'SQL'
CREATE ROLE arcline_app LOGIN PASSWORD :'arcline_password';
CREATE ROLE modulehub_app LOGIN PASSWORD :'modulehub_password';
CREATE DATABASE arcline OWNER arcline_app;
CREATE DATABASE modulehub OWNER modulehub_app;
REVOKE CONNECT ON DATABASE arcline FROM PUBLIC;
REVOKE CONNECT ON DATABASE modulehub FROM PUBLIC;
GRANT CONNECT ON DATABASE arcline TO arcline_app;
GRANT CONNECT ON DATABASE modulehub TO modulehub_app;
SQL
