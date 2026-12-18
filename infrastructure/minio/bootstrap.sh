#!/bin/sh
set -eu
: "${MINIO_ROOT_USER:?}"
: "${MINIO_ROOT_PASSWORD:?}"
: "${MODULEHUB_S3_SECRET:?}"
: "${ARCLINE_S3_SECRET:?}"
for i in $(seq 1 60); do
  if mc alias set local http://minio:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null 2>&1; then break; fi
  sleep 2
done
mc alias set local http://minio:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null
mc mb --ignore-existing local/modulehub-modules local/arcline-artifacts
mc anonymous set none local/modulehub-modules
mc anonymous set none local/arcline-artifacts
mc admin user add local modulehub-app "$MODULEHUB_S3_SECRET" >/dev/null
mc admin user add local arcline-artifacts-app "$ARCLINE_S3_SECRET" >/dev/null
for entry in 'modulehub-modules modulehub-app' 'arcline-artifacts arcline-artifacts-app'; do
  set -- $entry
  bucket=$1
  user=$2
  cat > "/tmp/$bucket.json" <<EOF
{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Action":["s3:GetBucketLocation","s3:ListBucket"],"Resource":["arn:aws:s3:::$bucket"]},{"Effect":"Allow","Action":["s3:GetObject","s3:PutObject","s3:DeleteObject"],"Resource":["arn:aws:s3:::$bucket/*"]}]}
EOF
  mc admin policy create local "arcline-$bucket" "/tmp/$bucket.json" >/dev/null
  mc admin policy attach local "arcline-$bucket" --user "$user" >/dev/null
done
echo "Private buckets and scoped users configured."
