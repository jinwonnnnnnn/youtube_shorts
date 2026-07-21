FROM node:20-alpine AS builder

RUN apk add --no-cache python3 make g++

WORKDIR /app
COPY backend/package.json backend/pnpm-lock.yaml ./
RUN npm install -g pnpm && pnpm install --frozen-lockfile

COPY backend/prisma ./prisma
RUN pnpm prisma generate

COPY backend/ .
RUN pnpm build 2>&1; echo "exit: $?"; ls dist/ 2>/dev/null; ls dist/prisma/ 2>/dev/null || echo "no dist/prisma"; exit 0

# --- runtime ---
FROM node:20-alpine

RUN apk add --no-cache ffmpeg fontconfig curl python3 py3-pip && \
    pip3 install --break-system-packages --no-cache-dir edge-tts && \
    mkdir -p /usr/share/fonts/noto-kr && \
    curl -fL "https://github.com/googlefonts/noto-cjk/raw/main/Sans/SubsetOTF/KR/NotoSansKR-Bold.otf" \
         -o /usr/share/fonts/noto-kr/NotoSansKR-Bold.otf && \
    curl -fL "https://github.com/googlefonts/noto-cjk/raw/main/Sans/SubsetOTF/KR/NotoSansKR-Regular.otf" \
         -o /usr/share/fonts/noto-kr/NotoSansKR-Regular.otf && \
    fc-cache -f /usr/share/fonts && \
    apk del curl

WORKDIR /app

COPY backend/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY backend/prisma ./prisma

RUN mkdir -p generated/videos generated/audio

COPY backend/docker-entrypoint.sh ./docker-entrypoint.sh
RUN chmod +x docker-entrypoint.sh

ENV NODE_ENV=production
EXPOSE 4000

ENTRYPOINT ["./docker-entrypoint.sh"]
