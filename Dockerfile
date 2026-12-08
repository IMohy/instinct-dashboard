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
EXPOSE 3000
CMD ["node", "server.js"]
