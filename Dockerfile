# The front end is built by Vite before the image is assembled (`npm run build`),
# and the runtime image carries no dependencies at all: one Node process, dist/
# and the agent scripts. Keeping npm out of the image also keeps the build
# reproducible on a host whose builder has no network.
FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
# state lives on a volume so a redeploy does not throw the last payload away
ENV DATA_DIR=/data
COPY package.json server.js ./
COPY agent ./agent
COPY bin ./bin
COPY config ./config
COPY demo ./demo
COPY public ./public
COPY dist ./dist
# The app only ever writes inside DATA_DIR, so it has no reason to run as root.
# Anything that gets code execution in this container should not land as uid 0
# beside the volume that holds the board's own state.
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 3000
CMD ["node", "server.js"]
