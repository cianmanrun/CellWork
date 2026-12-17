FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npm run check && npm test && npm run build
FROM node:24-bookworm-slim
WORKDIR /app
COPY --from=build /app/dist/public ./public
COPY server.js rpc.js ledger.js anchor.js schema.sql package.json ./
COPY tools/backup.js tools/chain-check.js tools/commitment.js tools/admin.js tools/verify.js tools/identity.js ./tools/
RUN mkdir data && chown node:node data
USER node
ENV HOST=0.0.0.0 PORT=4173 DB=/app/data/runs.sqlite
VOLUME /app/data
EXPOSE 4173
HEALTHCHECK CMD node -e "fetch('http://127.0.0.1:4173/api/health').then(r=>process.exit(r.ok?0:1))"
CMD ["node","server.js"]
