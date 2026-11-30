# The API server as a container image.
#
# Build from the REPOSITORY ROOT, not from server/, because the server also
# needs the db/ folder (schema and migrations):
#
#   docker build -f server/Dockerfile -t attendance-api .
#
# The image holds no secrets. Every setting comes from environment variables
# given when the container starts (see docs/deployment.md).

FROM node:24-slim

ENV NODE_ENV=production
WORKDIR /app

# Dependencies first, on their own layer: they are downloaded again only when
# the package files change, not on every code change. Tools used only for
# development and tests (Jest, the type checker) are left out.
COPY server/package.json server/package-lock.json server/
RUN cd server && npm ci --omit=dev && npm cache clean --force

COPY db db
COPY server/src server/src
COPY server/web server/web

WORKDIR /app/server

# Run as the image's unprivileged user, not as root.
USER node

EXPOSE 3000

# The host can ask this to see whether the server is alive.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

# Node is started directly, not through npm, so the "please stop" signal a
# host sends on every redeploy reaches the server and it can close cleanly.
CMD ["node", "src/index.ts"]
