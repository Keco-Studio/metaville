FROM node:22-bookworm-slim AS build
# For the one part that may have to be compiled.
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
WORKDIR /town
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/sim/package.json packages/sim/
COPY packages/minds/package.json packages/minds/
COPY packages/server/package.json packages/server/
COPY packages/web/package.json packages/web/
RUN npm ci --no-audit --no-fund
COPY tsconfig.base.json ./
COPY packages packages
RUN npm run build -w packages/web && npm prune --omit=dev --no-audit --no-fund

FROM node:22-bookworm-slim
WORKDIR /town
COPY --from=build /town ./
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
# Reachable from outside the container only. Which port of the machine leads here is decided when it is started.
ENV NODE_ENV=production METAVILLE_KEY_FILES=off METAVILLE_HOST=0.0.0.0 METAVILLE_PORT=8797 METAVILLE_DB=/data/world.db METAVILLE_BILLING_DB=/data/billing.db
EXPOSE 8797
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s CMD ["node", "-e", "fetch('http://127.0.0.1:8797/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "--import", "tsx", "packages/server/src/run.ts"]
