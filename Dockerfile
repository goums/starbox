# Activity-feed producer image: distroless (no shell), non-root, read-only-filesystem friendly.
FROM node:24-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS build
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci --ignore-scripts
COPY tsconfig.json vite.server.config.ts ./
COPY src ./src
COPY server ./server
RUN npx vite build --config vite.server.config.ts

FROM gcr.io/distroless/nodejs24-debian13:nonroot@sha256:5fdb66b60fd1637afb585b529db7d4a3c58df77d6deecae93e6fb918844497fe
WORKDIR /app
COPY --from=build /app/dist-server ./dist-server
ENV NODE_ENV=production FEED_HOST=0.0.0.0 FEED_PORT=8787
EXPOSE 8787
USER nonroot
CMD ["dist-server/cli.mjs", "feed"]
