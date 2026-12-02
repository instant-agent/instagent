# The cloud desktop (11-01): Node 22, Debian's own Chromium, a virtual screen (Xvfb) and CJK fonts, and poppler's
# pdftotext for PDFs too large for a Worker (11-02), in a Cloudflare
# Container (andbot-join/wrangler.toml [[containers]], class Desk in worker.js). The repository-root build context
# includes the shared logger; the root .dockerignore limits it to the image's runtime files.
FROM node:22-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      chromium xvfb xauth tini ca-certificates poppler-utils \
      fonts-noto-cjk fonts-noto-color-emoji fonts-liberation \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app/andbot-join/desk
COPY andbot-join/desk/package.json andbot-join/desk/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

# the shared reader code, laid out as in the repo (desk/server.mjs imports ../read-page.js); andbot-join's package.json
# only marks those files as ES modules, nothing is installed from it
COPY andbot-join/package.json andbot-join/reader-timeout.js andbot-join/read-page.js andbot-join/social-pictures.js andbot-join/social-http.js andbot-join/extract.js andbot-join/sites.js andbot-join/sources.js andbot-join/quality.js andbot-join/note-lang.js /app/andbot-join/
COPY andbot-join/desk/server.mjs ./
COPY relink-relay/live/observability.js relink-relay/live/rpc-log-contracts.js relink-relay/live/http-routing.js relink-relay/live/public-fetch.js /app/relink-relay/live/

ENV PORT=8080 CHROME_PATH=/usr/bin/chromium NODE_ENV=production
EXPOSE 8080
# tini reaps Chromium's child processes; xvfb-run gives the server a screen (DISPLAY) for the headed browser
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["xvfb-run", "--auto-servernum", "--server-args=-screen 0 1920x1080x24 -nolisten tcp", "node", "server.mjs"]
