FROM node:24-alpine AS builder
WORKDIR /app
COPY frontend/ ./frontend/
COPY shared/ ./shared/
RUN node frontend/build.mjs

FROM nginxinc/nginx-unprivileged:stable-alpine
COPY --from=builder /app/build/frontend/ /usr/share/nginx/html/
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=5 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
