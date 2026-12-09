# Pin the major version of the Node LTS line. Bump it on purpose, after CI passes on the new version.
FROM node:26-alpine

WORKDIR /app

COPY package.json package-lock.json ./
# --ignore-scripts: no native addon is compiled, because SQLite comes from node:sqlite.
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY src ./src

ENV NODE_ENV=production \
    PORT=3000

# The app creates its SQLite directory at start, and root owns /etc, so create it here for the node user.
RUN mkdir -p /etc/todos && chown node:node /etc/todos

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

# Run node directly, not through npm: npm does not forward SIGTERM, so the graceful shutdown would never run.
CMD ["node", "src/index.js"]
