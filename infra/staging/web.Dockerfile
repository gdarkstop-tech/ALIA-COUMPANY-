# The app rendered for the browser: the private test website (ADR 0026). Static files only.
FROM node:22.22.0-bookworm-slim AS build
RUN npm install -g pnpm@10.28.0
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc tsconfig.base.json ./
COPY apps/mobile/package.json apps/mobile/
COPY packages packages
RUN pnpm install --frozen-lockfile --filter "@ghayarly/mobile..."
COPY apps/mobile apps/mobile
ARG STAGING_DOMAIN
# Same address for pages and API, so the session cookie stays first-party.
RUN test -n "$STAGING_DOMAIN" && cd apps/mobile \
 && CI=1 EXPO_NO_TELEMETRY=1 NODE_ENV=production APP_VARIANT=preview EXPO_PUBLIC_API_URL="https://app.$STAGING_DOMAIN" \
    npx expo export --platform web --output-dir /site

FROM caddy:2.10-alpine
COPY infra/staging/web.Caddyfile /etc/caddy/Caddyfile
COPY --from=build /site /srv
# The stock binary may bind low ports; this container has no capabilities, so drop that marker.
RUN cp /usr/bin/caddy /tmp/caddy && mv /tmp/caddy /usr/bin/caddy
USER nobody
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=5 CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/"]
