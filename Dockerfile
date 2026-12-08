FROM node:22-alpine

WORKDIR /app
COPY . .

# state (generated password, tokens, last payload, command queue) lives in /data
ENV PORT=3000 \
    DASH_HOME=/data \
    DATA_DIR=/data
VOLUME /data
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=4s --start-period=5s \
  CMD wget -qO- http://127.0.0.1:3000/healthz || exit 1

CMD ["node", "bin/cli.js"]
