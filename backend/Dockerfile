FROM node:20-alpine AS builder

RUN apk add --no-cache python3 make g++

WORKDIR /app
# 빌드 컨텍스트 = repo 루트이므로 backend/ 경로 명시
COPY backend/package.json backend/pnpm-lock.yaml ./
RUN npm install -g pnpm && pnpm install --frozen-lockfile

COPY backend/ .
RUN pnpm build

# --- runtime ---
FROM node:20-alpine

RUN apk add --no-cache ffmpeg

WORKDIR /app
COPY backend/package.json backend/pnpm-lock.yaml ./
RUN npm install -g pnpm && pnpm install --frozen-lockfile --prod

COPY --from=builder /app/dist ./dist
COPY backend/prisma ./prisma
COPY backend/prisma.config.ts ./

RUN mkdir -p generated/videos generated/audio

ENV NODE_ENV=production
EXPOSE 4000

CMD ["node", "dist/main"]
