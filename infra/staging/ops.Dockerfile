# Backups (pg_dump → age encryption → optional off-site copy) and the uptime monitor.
FROM alpine:3.22
RUN apk add --no-cache bash postgresql16-client age rclone curl jq openssl coreutils tini
COPY infra/staging/backup.sh infra/staging/monitor.sh /ops/
RUN chmod 755 /ops/*.sh && adduser -D -u 10001 ops && mkdir /backups && chown ops /backups
USER ops
ENTRYPOINT ["/sbin/tini", "--"]
