FROM node:22-bookworm-slim AS web

WORKDIR /build/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
# The portal reads the shared relationship vocabulary.
COPY plugins/contexture/skills/contexture-maintain/ontology.json ../plugins/contexture/skills/contexture-maintain/ontology.json
COPY plugins/contexture/skills/contexture-maintain/scripts/solution* ../plugins/contexture/skills/contexture-maintain/scripts/
RUN npm run build

FROM rust:1.92.0-bookworm AS builder

WORKDIR /build
COPY Cargo.toml Cargo.lock ./
COPY plugins/contexture/skills/contexture/references/handbook-authoring.md ./plugins/contexture/skills/contexture/references/handbook-authoring.md
COPY plugins/contexture/skills/contexture-maintain/scripts ./plugins/contexture/skills/contexture-maintain/scripts
# The service embeds the relationship vocabulary and builds the MCP App page from the shared theme and logo.
COPY plugins/contexture/skills/contexture-maintain/ontology.json ./plugins/contexture/skills/contexture-maintain/ontology.json
COPY plugins/contexture/skills/setup/inspector/contexture-inspect.svg ./plugins/contexture/skills/setup/inspector/contexture-inspect.svg
COPY web/src/theme.css ./web/src/theme.css
COPY src ./src
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/build/target \
    cargo build --locked --release && cp target/release/contexture /build/contexture

FROM nginxinc/nginx-unprivileged:stable-alpine AS atlas
COPY LICENSE LICENSE-MIT-legacy /usr/share/doc/contexture/
COPY --from=web /build/web/dist /usr/share/nginx/html
COPY docker/atlas.conf /etc/nginx/conf.d/default.conf

FROM debian:bookworm-slim AS api
COPY LICENSE LICENSE-MIT-legacy /usr/share/doc/contexture/

# Optional fixed HTTPS provider adapter. No host CLI or credential directory.
COPY --from=web /usr/local/bin/node /usr/local/bin/node
ENV CONTEXTURE_NODE=/usr/local/bin/node

COPY --from=builder /build/contexture /usr/local/bin/contexture
USER 65532:65532
EXPOSE 4780
ENTRYPOINT ["contexture"]
ENV CONTEXTURE_CONTAINER=1
CMD ["serve", "--bind", "0.0.0.0:4780"]

# Retain the existing source-build deployment for contributors.
FROM api AS combined
COPY --from=web /build/web/dist /opt/contexture/web
ENV CONTEXTURE_UI_DIR=/opt/contexture/web
