# syntax=docker/dockerfile:1
# Image du serveur WordMobile (crates/server), pour Render ou tout hébergeur
# qui lance des conteneurs.
#
#   docker build -t wordmobile-server .
#   docker run --rm -p 8080:8080 -e PORT=8080 -e DATABASE_URL=... wordmobile-server
#
# Deux étapes : on compile avec la chaîne Rust complète, puis on copie le
# seul binaire dans une image minimale (distroless) : pas de shell, pas de
# gestionnaire de paquets, utilisateur sans droits. Moins il y a de choses
# dans l'image, moins il y a à attaquer.

FROM rust:1-slim-bookworm AS build
WORKDIR /src
# Seuls les fichiers utiles à la compilation (voir .dockerignore).
COPY Cargo.toml Cargo.lock ./
COPY crates ./crates
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/src/target \
    cargo build --release --locked -p wordmobile-server \
 && cp target/release/wordmobile-server /wordmobile-server

FROM gcr.io/distroless/cc-debian12:nonroot
COPY --from=build /wordmobile-server /usr/local/bin/wordmobile-server
USER nonroot:nonroot
ENV LOG_FORMAT=json \
    RUST_LOG=info
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/wordmobile-server"]
CMD ["serve"]
