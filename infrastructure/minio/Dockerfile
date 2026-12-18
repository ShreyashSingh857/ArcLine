# Build the official MinIO client from its pinned release commit for local bootstrap.
FROM golang:1.24.8-bookworm@sha256:4ed690d6649d63c312b99a6120025ec79ce3b542968a37da53d6236c7c61a848 AS build
RUN git init /src && cd /src && git remote add origin https://github.com/minio/mc.git && git fetch --depth 1 origin 7394ce0dd2a80935aded936b09fa12cbb3cb8096 && git checkout --detach FETCH_HEAD && test "$(git rev-parse HEAD)" = 7394ce0dd2a80935aded936b09fa12cbb3cb8096
WORKDIR /src
RUN CGO_ENABLED=0 go build -o /out/mc .
FROM alpine:3.20@sha256:d9e853e87e55526f6b2917df91a2115c36dd7c696a35be12163d44e6e2a4b6bc
COPY --from=build /out/mc /usr/local/bin/mc
COPY bootstrap.sh /usr/local/bin/bootstrap.sh
ENTRYPOINT ["/bin/sh", "/usr/local/bin/bootstrap.sh"]
