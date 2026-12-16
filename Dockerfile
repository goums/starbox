# Activity-feed producer image: distroless (no shell), non-root, read-only-filesystem friendly.
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci --ignore-scripts
COPY tsconfig.json vite.server.config.ts ./
COPY src ./src
COPY server ./server
RUN npx vite build --config vite.server.config.ts

FROM gcr.io/distroless/nodejs24-debian13:nonroot
WORKDIR /app
COPY --from=build /app/dist-server ./dist-server
ENV NODE_ENV=production FEED_HOST=0.0.0.0 FEED_PORT=8787
EXPOSE 8787
USER nonroot
CMD ["dist-server/cli.mjs", "feed"]
