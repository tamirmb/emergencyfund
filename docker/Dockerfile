# Single image: the API serves the built web app. Build from the repo root:
#   docker build -f docker/Dockerfile -t emergencyfund .
FROM node:22-slim AS build
WORKDIR /app
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile && pnpm build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    WEB_DIST_DIR=/app/web \
    MIGRATIONS_DIR=/app/drizzle
COPY --from=build /app/apps/api/dist ./
COPY --from=build /app/apps/web/dist ./web
COPY --from=build /app/packages/db/drizzle ./drizzle
USER node
EXPOSE 3000
CMD ["node", "index.js"]
