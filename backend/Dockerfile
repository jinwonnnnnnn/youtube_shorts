FROM node:20-alpine AS builder

RUN apk add --no-cache python3 make g++

WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN npm install -g pnpm && pnpm install --frozen-lockfile

COPY . .
RUN pnpm build

# --- runtime ---
FROM node:20-alpine

# FFmpeg 설치
RUN apk add --no-cache ffmpeg

WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN npm install -g pnpm && pnpm install --frozen-lockfile --prod

COPY --from=builder /app/dist ./dist
COPY prisma ./prisma
COPY prisma.config.ts ./

RUN mkdir -p generated/videos generated/audio

ENV NODE_ENV=production
EXPOSE 4000

CMD ["node", "dist/main"]
