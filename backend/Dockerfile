FROM node:20-alpine AS builder

RUN apk add --no-cache python3 make g++

WORKDIR /app
COPY backend/package.json backend/pnpm-lock.yaml ./
RUN npm install -g pnpm && pnpm install --frozen-lockfile

# prisma generate 먼저 (타입 생성)
COPY backend/prisma ./prisma
COPY backend/prisma.config.ts ./
RUN pnpm prisma generate

# 나머지 소스 복사 후 빌드
COPY backend/ .
RUN pnpm build

# --- runtime ---
FROM node:20-alpine

RUN apk add --no-cache ffmpeg

WORKDIR /app
COPY backend/package.json backend/pnpm-lock.yaml ./
RUN npm install -g pnpm && pnpm install --frozen-lockfile --prod

# 생성된 Prisma 클라이언트 복사 (prisma generate 결과물)
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma

COPY --from=builder /app/dist ./dist
COPY backend/prisma ./prisma
COPY backend/prisma.config.ts ./

RUN mkdir -p generated/videos generated/audio

ENV NODE_ENV=production
EXPOSE 4000

CMD ["node", "dist/main"]
