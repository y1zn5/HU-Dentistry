FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --no-audit
COPY frontend frontend
COPY shared shared
COPY tsconfig.json ./
RUN node_modules/.bin/vite build --config frontend/vite.config.ts && node_modules/.bin/vite build --config frontend/vite.config.ts --mode staff
FROM nginx:alpine
COPY --from=build /app/frontend/dist /usr/share/nginx/html
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
