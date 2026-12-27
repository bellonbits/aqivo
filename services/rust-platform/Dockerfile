# Multi-stage Dockerfile for Aqivo independent Rust services (store-api, analytics-api, flowpilot-api)
FROM rust:1-bookworm AS builder

ARG SERVICE=flowpilot-api
WORKDIR /app

COPY Cargo.toml Cargo.lock ./
COPY crates ./crates

RUN cargo build --release --bin "${SERVICE}" && \
    cp "/app/target/release/${SERVICE}" /usr/local/bin/aqivo-service

FROM debian:bookworm-slim AS runtime

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && \
    rm -rf /var/lib/apt/lists/* && \
    useradd -r -u 10001 -s /sbin/nologin aqivo

COPY --from=builder /usr/local/bin/aqivo-service /usr/local/bin/aqivo-service

USER aqivo
ENV RUST_LOG=info
CMD ["/usr/local/bin/aqivo-service"]
