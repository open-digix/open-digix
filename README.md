<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/branding/digix-logo-wordmark-a-dark.svg">
    <img src="docs/assets/branding/digix-logo-wordmark-a.svg" alt="DigiX Lab" width="300">
  </picture>

  <p><strong>Assemble just-enough ERP/CRM applications on a shared DX-OS core.</strong></p>
  <p>English · <a href="README.vi.md">Tiếng Việt</a></p>
</div>

## Table of contents

- [Overview](#overview)
  - [The DX-OS Lab three-tier architecture](#the-dx-os-lab-three-tier-architecture)
  - [H-P-D-I in the running system](#h-p-d-i-in-the-running-system)
  - [DTI and HPDI: what this README does not claim](#dti-and-hpdi-what-this-readme-does-not-claim)
- [Quick start](#quick-start)
  - [Build from source and run outside the source tree](#build-from-source-and-run-outside-the-source-tree)
- [Development](#development)
- [Verification and troubleshooting](#verification-and-troubleshooting)
- [Repository guide](#repository-guide)
- [Bug tracker and contributing](#bug-tracker-and-contributing)
- [License](#license)

## Overview

DigiX Lab is an open-source implementation of the **DX-OS Lab** model from _Hệ điều hành doanh nghiệp số (DX-OS)_. DX-OS is not a computer operating system; it is a lean enterprise architecture that connects four control spaces — **H · P · D · I** — so that each business can assemble **just-enough ERP/CRM applications** on one shared core instead of buying a monolithic ERP.

The project follows the DX-OS **assembly architecture**: a stable, connected data core; business capabilities plugged in through published contracts; and an interface layer a tenant can reconfigure without forking the core. Its intended direction is the DX-OS **uncoupling** path, where control moves from human instinct (H) to process (P), data (D) and intelligence (I) while **H stays in the loop** — intelligence advises within permissions, and people keep the final decision.

**This is a development environment, not a production deployment or a claim that the full product specification is complete.** The API includes application drafts and publishing, runtime and business modules, and tenant-scoped access controls. The web application connects directly to the live API through the APISIX gateway; operating published applications requires a running API stack, tenant/application configuration, and data. Optional third-party AI is disabled by default. See the [documentation index](docs/README.md) for design documents and their individual implementation status.

### The DX-OS Lab three-tier architecture

| Tier                                   | DX-OS role                                                                 | In this repository                                                                                                                                            | Boundary                                                                                |
| -------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| **1 — Headless service core**          | Shared services for every tenant and application                           | Keycloak/OIDC identity, APISIX gateway, tenant-aware NestJS API, versioned PostgreSQL migrations, Flowable workflows, SeaweedFS files, ClamAV scanning, audit | No end-user business UI; the gateway never replaces authorization checks inside the API |
| **2 — H-P-D-I design and workspace**   | Where a tenant assembles the interface and operates published applications | Next.js web application, builder for pages/layouts/components, permission-aware runtime, H-P-D-I workspace                                                    | Data is reached only through the gateway and APIs that re-check permissions             |
| **3 — Feature catalog and connectors** | Selectable ERP/CRM capabilities                                            | Feature modules such as employees, attendance, payroll, CRM, inventory, materials, and purchase requests                                                      | No rebuilding SSO or the gateway; no module reads another tenant's data                 |

![architecture](./docs/product/design/digix-architecture.svg)

### H-P-D-I in the running system

| Control space        | Question in the product                                                | How DigiX represents it                                                                                           |
| -------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| **H · Human**        | Who is responsible, what may I do, and what is waiting for me?         | Tenant membership and roles, assignment, approval steps, and the audited actor on every change                    |
| **P · Process**      | Which step is this record in, and what are its conditions and outputs? | Versioned application configuration, Flowable definitions, draft-to-publish lifecycle, and idempotent transitions |
| **D · Data**         | Where does this evidence come from, and when was it updated?           | Tenant-scoped PostgreSQL records, versioned migrations, S3-compatible object storage, provenance, and audit       |
| **I · Intelligence** | Is there a suggestion with a source, inside my permissions?            | Optional assistant over permitted sources; disabled by default; never approves, grants access, or sends data out  |

### DTI and HPDI: what this README does not claim

**DTI** measures the digital assets a business already has; **HPDI** measures where control actually sits. They are not the same ladder, and a high DTI does not prove that manual work has been released. DigiX does not derive an HPDI ratio or a DTI score from the number of modules, screens, or published applications: the mapping formula in the source material is not published, and the product specification does not require an HPDI scoring dashboard. Design documents state implementation status individually in the [documentation index](docs/README.md).

## Quick start

**Requirements:** Docker Engine and Docker Compose v2, access to container registries and npm packages for the first build, and enough disk space for the images and volumes. Default host ports are `3000`, `3001`, `8080`, `8082`, `8333`, and `12535`; change the corresponding `*_PORT` values in `.env` if needed.

From the repository root:

```sh
cp .env.example .env
# Replace the example passwords and secrets in .env with unique local values.
docker compose up --build --wait
```

| Service        | Local URL                             | Purpose                                                               |
| -------------- | ------------------------------------- | --------------------------------------------------------------------- |
| Web            | <http://localhost:3000>               | UI and sign-in                                                        |
| Gateway health | <http://localhost:3001/health>        | API and database health                                               |
| Keycloak       | <http://localhost:8080>               | Development OIDC realm `digix`                                        |
| Flowable REST  | <http://localhost:8082/flowable-rest> | Local workflow integration                                            |
| SeaweedFS S3   | <http://localhost:8333>               | Object storage; unauthenticated root access may return `AccessDenied` |

The API and PostgreSQL do **not** publish host ports. Database migrations run before the API starts. Check the stack with `curl --fail http://localhost:3001/health` (API and database through the gateway; expected `{"status":"ok","database":"ok"}`) and open the web app at <http://localhost:3000/>. The `/status` smoke page exists only in development mode (`compose.dev.yaml`); production images return 404 for it.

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
curl --fail -o /dev/null http://localhost:3000/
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

| Path                                                                                           | Contents                                             |
| ---------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| [`apps/web/`](apps/web/README.md)                                                              | Web application and frontend setup                   |
| [`apps/api/`](apps/api/README.md)                                                              | API, authentication, database, and integrations      |
| [`infra/`](infra/)                                                                             | Gateway, identity, AI integration, and smoke tooling |
| [`docs/`](docs/README.md)                                                                      | Product, engineering, and delivery documentation     |
| [`docs/assets/branding/`](docs/assets/branding/README.md)                                      | Logo concepts and usage notes                        |
| [`compose.yaml`](compose.yaml), [`compose.dev.yaml`](compose.dev.yaml), [`Makefile`](Makefile) | Local stack and development commands                 |

The wordmark shown above uses branding concept A, which is a **proposal**, not a formally approved identity.

## Bug tracker and contributing

- **Issue / Bug tracker:** Report bugs or request features via [GitHub Issues](https://github.com/open-digix/open-digix/issues).
- **Contributing:** See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md) for guidelines and security disclosures.
- **Changelog:** See [CHANGELOG.md](CHANGELOG.md).

## License

This project is licensed under the **GNU Affero General Public License v3.0 or later (AGPL-3.0-or-later)** (see [LICENSE](LICENSE)).

You may use, study, modify, and redistribute the software, including commercially, under the AGPL's terms. If you distribute a modified version, you must make its corresponding source available under the same license; modified versions offered to users over a network must also offer those users access to their corresponding source. Third-party dependencies and fonts (such as `Be Vietnam Pro` under SIL OFL 1.1) retain their own licenses. Previously distributed versions under Apache-2.0 remain available under that license.
