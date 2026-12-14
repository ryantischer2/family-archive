FROM node:24-alpine
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4080 DATA_DIR=/data API_ONLY=true
WORKDIR /app
COPY backend/ ./backend/
COPY shared/ ./shared/
COPY examples/ ./examples/
COPY scripts/ ./scripts/
COPY server.mjs client.mjs package.json library.json ./
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 4080
HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:4080/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "backend/server.mjs"]
