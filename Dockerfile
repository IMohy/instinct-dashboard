# Build the front end, then ship it with the dependency-free Node server.
FROM node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev --no-audit --no-fund || npm install --no-audit --no-fund
COPY . .
RUN npm run build

FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json ./
COPY server.js ./
COPY agent ./agent
COPY bin ./bin
COPY config ./config
COPY demo ./demo
COPY --from=build /app/dist ./dist
EXPOSE 3000
CMD ["node", "server.js"]
