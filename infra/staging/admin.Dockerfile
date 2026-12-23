# Admin console (Next.js). The reverse proxy sends /v1 and /api/auth straight to the API; the
# rewrite below is only the in-network fallback.
FROM node:22.22.0-bookworm-slim AS build
RUN npm install -g pnpm@10.28.0
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc tsconfig.base.json ./
COPY apps/admin/package.json apps/admin/
COPY packages packages
RUN pnpm install --frozen-lockfile --filter "@ghayarly/admin..."
COPY apps/admin apps/admin
ENV NEXT_TELEMETRY_DISABLED=1 API_URL=http://api:4000
RUN pnpm --filter @ghayarly/admin build && rm -rf apps/admin/.next/cache \
 && cd node_modules && rm -rf react-native react-native-* @react-native @react-native-* expo expo-* @expo @expo-google-fonts hermes-* \
    @rolldown rolldown vite vitest @vitest react-devtools-core typescript @playwright playwright playwright-core metro metro-* .pnpm-workspace-state*

FROM node:22.22.0-bookworm-slim
WORKDIR /app
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/packages packages
COPY --from=build /app/apps/admin apps/admin
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
WORKDIR /app/apps/admin
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=5 CMD ["node", "-e", "fetch('http://127.0.0.1:3001/login').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "/app/node_modules/next/dist/bin/next", "start", "--port", "3001"]
