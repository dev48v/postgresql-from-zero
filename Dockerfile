# STEP 11 — Production image. Just Node — Postgres is a separate
# managed Render service this time (no co-location heroics like
# Day 30, because Render offers free managed Postgres).
#
# Two stages: build (compile TS), runtime (slim with prod deps).

# ---------- Stage 1: build ----------
FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json ./
COPY server/package.json ./server/
RUN npm install --workspace=server --include=dev
COPY server ./server
RUN npm run build --workspace=server \
  && npm prune --workspace=server --omit=dev

# ---------- Stage 2: runtime ----------
FROM node:22-alpine
WORKDIR /app

# npm workspaces hoist all deps into /app/node_modules — there's no
# /app/server/node_modules in the builder image. Copy hoisted tree
# + the server's compiled output.
COPY --from=builder /app/package.json /app/package.json
COPY --from=builder /app/node_modules /app/node_modules
COPY --from=builder /app/server/package.json /app/server/package.json
COPY --from=builder /app/server/dist /app/server/dist

# Render injects PORT. Default 8080 for local docker.
ENV PORT=8080 \
    NODE_ENV=production

# Run as the built-in non-root `node` user. node:alpine ships this
# pre-created — no useradd needed.
USER node
WORKDIR /app/server
EXPOSE 8080

# Migrate (idempotent — CREATE TABLE IF NOT EXISTS) before serving.
# A failed migration is a hard exit; better than serving 500s forever.
CMD ["sh", "-c", "node dist/scripts/migrate.js && node dist/index.js"]
