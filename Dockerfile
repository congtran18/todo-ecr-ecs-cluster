# Pin the major version of the Node LTS line. Bump it on purpose, after CI passes on the new version.
# Digest pins the exact multi-arch index. Refresh it on purpose: docker buildx imagetools inspect node:26-alpine.
FROM node:26-alpine@sha256:454d0b047f8c94058fee4e5c4c05c6ff84eb61989321c334cbb6f343f295a9eb

WORKDIR /app

COPY package.json package-lock.json ./
# --ignore-scripts: no native addon is compiled, because SQLite comes from node:sqlite.
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY src ./src
# AWS RDS CA bundle. The app checks the database certificate against it when MYSQL_SSL_CA_FILE is set.
COPY certs ./certs

ENV NODE_ENV=production \
    PORT=3000

# The app creates its SQLite directory at start, and root owns /etc, so create it here for the node user.
RUN mkdir -p /etc/todos && chown node:node /etc/todos

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

# Run node directly, not through npm: node is the only process in the container, so ECS's SIGTERM reaches the graceful shutdown in src/index.js with no wrapper in between.
CMD ["node", "src/index.js"]
