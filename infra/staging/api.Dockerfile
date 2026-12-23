# Dress My Wound API + background workers (notifications, bookings, orders, wound maintenance).
# Build from the repository root:  docker build -f infra/staging/api.Dockerfile -t dmw-api .
FROM node:22.22.0-bookworm-slim
RUN npm install -g pnpm@10.28.0 && npm cache clean --force
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
# Production dependencies of the API only, exactly as locked.
# The workspace installs optional peers of better-auth (Next.js, React Native, Expo): the server never
# loads them, so they are removed here; the import check below fails the build if that ever changes.
RUN pnpm install --frozen-lockfile --prod --filter "@ghayarly/api..." && pnpm store prune && rm -rf /root/.local/share/pnpm \
 && cd node_modules && rm -rf next @next react-native react-native-* @react-native @react-native-* expo expo-* @expo @expo-google-fonts \
    hermes-* @rolldown rolldown vite vitest @vitest @img sharp react-devtools-core react-dom typescript lightningcss lightningcss-* @playwright playwright playwright-core metro metro-* @babel
COPY packages/shared packages/shared
COPY apps/api/src apps/api/src
COPY apps/api/db apps/api/db
COPY apps/api/tsconfig.json apps/api/
COPY tsconfig.base.json ./
ENV NODE_ENV=production
WORKDIR /app/apps/api
RUN node --import tsx -e "import('./src/server.ts').then(() => process.exit(0), (e) => { console.error(e); process.exit(1); })"
USER node
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=4s --start-period=40s --retries=5 CMD ["node", "-e", "fetch('http://127.0.0.1:4000/ready').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "--import", "tsx", "src/index.ts"]
