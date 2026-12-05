<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/branding/digix-logo-wordmark-a-dark.svg">
    <img src="docs/assets/branding/digix-logo-wordmark-a.svg" alt="DigiX Lab" width="300">
  </picture>

  <p><strong>A configurable foundation for business applications and workflows.</strong></p>
  <p>English · <a href="README.vi.md">Tiếng Việt</a></p>
</div>

## Overview

DigiX Lab brings together a web application, a tenant-aware API, identity, workflow, and object storage in a reproducible local environment. The repository also contains product specifications and designs for a configurable ERP/CRM application builder.

**This is a development environment, not a production deployment or a claim that the full product specification is complete.** The API includes application drafts and publishing, runtime and business modules, and tenant-scoped access controls. The web application defaults to `APP_CONFIG_API_MODE=mock`; connecting its runtime to published applications requires configuration and data. Optional third-party AI is disabled by default. See the [documentation index](docs/README.md) for design documents and their individual implementation status.

### Architecture

```text
Browser → Next.js / Auth.js → APISIX Gateway → NestJS API → PostgreSQL
                     ↘ Keycloak (OIDC)                ↘ Flowable (workflow)
                                                       ↘ SeaweedFS (S3-compatible files)
                                                       ↘ ClamAV (file scanning)
```

- **Web:** Next.js UI, authentication, registration, dashboard, and application screens.
- **Gateway and identity:** APISIX routes API requests and validates Keycloak tokens; the API checks authorization and tenant membership again.
- **API and data:** NestJS services, versioned PostgreSQL migrations, tenant-scoped business data, and application configuration.
- **Supporting services:** Flowable for processes, SeaweedFS for private file storage, and ClamAV for upload scanning.

## Quick start

**Requirements:** Docker Engine and Docker Compose v2, access to container registries and npm packages for the first build, and enough disk space for the images and volumes. Default host ports are `3000`, `3001`, `8080`, `8082`, `8333`, and `12535`; change the corresponding `*_PORT` values in `.env` if needed.

From the repository root:

```sh
cp .env.example .env
# Replace the example passwords and secrets in .env with unique local values.
docker compose up --build --wait
```

| Service | Local URL | Purpose |
| --- | --- | --- |
| Web | <http://localhost:3000> | UI and sign-in |
| Gateway health | <http://localhost:3001/health> | API and database health |
| Keycloak | <http://localhost:8080> | Development OIDC realm `digix` |
| Flowable REST | <http://localhost:8082/flowable-rest> | Local workflow integration |
| SeaweedFS S3 | <http://localhost:8333> | Object storage; unauthenticated root access may return `AccessDenied` |

The API and PostgreSQL do **not** publish host ports. Database migrations run before the API starts. To check the web-to-API path, open <http://localhost:3000/status>; the gateway health endpoint should return `{"status":"ok","database":"ok"}`.

### Build from source and run outside the source tree

**Configure before building:** copy `.env.example` to `.env`, replace the sample passwords/secrets, and set any required options. No headers or source files need editing. `compose.yaml` builds the API and web images from `apps/api` and `apps/web`: their Dockerfiles run `npm ci` and `npm run build` with standard tools. Supporting services use third-party registry images. Docker Engine, Compose v2, and network access for the initial image/package downloads are required.

To verify that the built images run **without the `apps/` source tree**, use a separate runtime directory (POSIX shell; start at the repository root):

```sh
docker compose -p digix-portable build api web web-app
run_dir=$(mktemp -d "${TMPDIR:-/tmp}/digix-run.XXXXXX")
cp compose.yaml "$run_dir/"
mkdir -p "$run_dir/infra"
cp -R infra/keycloak infra/apisix "$run_dir/infra/"
cp .env "$run_dir/.env"
chmod 600 "$run_dir/.env"
cd "$run_dir"
docker compose -p digix-portable up --no-build --wait
curl --fail http://localhost:3001/health
curl --fail http://localhost:3000/status
```

The runtime directory contains only `compose.yaml`, `.env`, and the Keycloak/APISIX configuration needed for bind mounts; it contains **no `apps/` source code**. Keep the `digix-portable` project name to reuse the built images. Default ports must be available; if the root stack is already running, stop it with `docker compose down` from the repository root first. Stop the separate stack with `docker compose -p digix-portable down` from `run_dir` (volumes are preserved). Protect `run_dir/.env`, which contains secrets, and remove the temporary directory when finished. This demonstrates source-independent runtime on the **same Docker host**, not a production deployment package.

To stop without deleting local data:

```sh
docker compose down
```

**Do not use `docker compose down -v` unless you intend to delete the project's local database and storage volumes.** The stack binds host-facing ports to `127.0.0.1` and uses local HTTP; do not expose it to the public Internet without a separate deployment and security configuration. Never commit `.env`, passwords, or access tokens.

## Development

For live reload, use the base Compose file **and** the development override in this order:

```sh
docker compose -f compose.yaml -f compose.dev.yaml up --build --wait
```

The override alone is not a complete stack. Next.js and NestJS watch local source files; the default `docker compose up` above instead builds production-style images **for local use only**. The `Makefile` defaults to the live-reload configuration:

```sh
make help
make up             # start the dev stack and wait for health checks
make ps
make logs SVC=api
make test           # API and web tests in running dev containers
make lint
make typecheck
make down           # preserve volumes
```

`make setup` creates `.env` only if it does not exist. Set `ENV=prod` to make Make targets use only `compose.yaml`; this is **not** a production deployment profile. For demo login data, set a private `DEMO_USER_PASSWORD` in `.env` and run `docker compose --profile demo run --rm auth-demo-seed` (or `make seed`).

## Verification and troubleshooting

With the default Compose stack running:

```sh
sh infra/apisix/smoke-test.sh
docker compose exec -T api npm run smoke:m1:core
docker compose ps
docker compose logs --tail=100 gateway api web db
```

The gateway smoke script exercises health and authentication boundaries; an optional `ACCESS_TOKEN` enables an authenticated `/v1/me` check. The core smoke test checks PostgreSQL, object storage, and workflow integration. Neither is a full end-to-end product acceptance test.

If startup fails, check Docker Engine, `.env` secrets, container health, and service logs. If the web UI cannot reach the API, start with <http://localhost:3001/health>. Changing database credentials after volumes already exist will not reinitialize the existing accounts.

## Repository guide

| Path | Contents |
| --- | --- |
| [`apps/web/`](apps/web/README.md) | Web application and frontend setup |
| [`apps/api/`](apps/api/README.md) | API, authentication, database, and integrations |
| [`infra/`](infra/) | Gateway, identity, AI integration, and smoke tooling |
| [`docs/`](docs/README.md) | Product, engineering, and delivery documentation |
| [`docs/assets/branding/`](docs/assets/branding/README.md) | Logo concepts and usage notes |
| [`compose.yaml`](compose.yaml), [`compose.dev.yaml`](compose.dev.yaml), [`Makefile`](Makefile) | Local stack and development commands |

The wordmark shown above uses branding concept A, which is a **proposal**, not a formally approved identity.

## Bug tracker and contributing

- **Issue / Bug tracker:** Report bugs or request features via [GitHub Issues](https://github.com/open-digix/open-digix/issues).
- **Contributing:** See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md) for guidelines and security disclosures.
- **Changelog:** See [CHANGELOG.md](CHANGELOG.md).

## License

This project is licensed under the **Apache License, Version 2.0** (see the full text in [LICENSE](LICENSE)).

The Apache-2.0 license is chosen so anyone can freely use, study, modify, and redistribute the software—including for commercial and enterprise deployments—while preserving copyright notices, license headers, and patent protection for contributors and users. Third-party dependencies and fonts (such as `Be Vietnam Pro` under SIL OFL 1.1) remain subject to their respective open-source licenses.
