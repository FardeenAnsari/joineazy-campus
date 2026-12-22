# Multi-stage production build for the Joineazy Campus Express + TypeScript API.

FROM node:20-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

# Copy compiled JavaScript and SQL migration files (read at runtime by migrate.ts).
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/src/db/migrations ./dist/db/migrations

EXPOSE 4100
CMD ["sh", "-c", "node dist/db/migrate.js && ([ \"$SEED_ON_START\" = \"true\" ] && node dist/db/seed.js || true) && node dist/localServer.js"]
