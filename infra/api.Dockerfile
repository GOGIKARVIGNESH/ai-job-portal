FROM node:24.22.1-bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/contracts/package.json packages/contracts/package.json
RUN npm ci
COPY . .
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build npm run db:generate && npm run build
FROM build AS migrate
CMD ["node", "scripts/migrate.mjs"]
FROM build AS pruned
RUN npm prune --omit=dev
FROM node:24.22.1-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
WORKDIR /app
COPY --from=pruned --chown=node:node /app/node_modules ./node_modules
COPY --from=pruned --chown=node:node /app/package.json ./package.json
COPY --from=pruned --chown=node:node /app/packages/contracts ./packages/contracts
COPY --from=pruned --chown=node:node /app/apps/api ./apps/api
COPY --from=pruned --chown=node:node /app/apps/web/dist ./apps/web/dist
RUN mkdir -p /private/resumes && chown node:node /private/resumes && chmod 700 /private/resumes
USER node
EXPOSE 3000
CMD ["node", "apps/api/dist/server.js"]
