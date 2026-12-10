FROM node:22-alpine AS builder
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY prisma ./prisma
RUN npx prisma generate

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app

COPY package*.json ./
RUN npm ci

ENV NODE_ENV=production

COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/dist ./dist
COPY prisma ./prisma

EXPOSE 4000

# Jalankan migrasi skema (db push) & seeder idempotent sebelum menyalakan API
CMD ["sh", "-c", "npx prisma db push --skip-generate && npm run prisma:seed && node dist/server.js"]
