FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates libfontconfig1 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --no-audit
COPY shared shared
COPY backend backend
RUN npm run generate && mkdir private && chown node:node private
USER node
CMD ["node","--import","tsx","backend/src/api.ts"]
