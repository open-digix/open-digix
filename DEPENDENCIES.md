# Dependencies and Licenses

This document lists the third-party dependencies, development dependencies, and container infrastructure components used by **DigiX Lab** (licensed under [AGPL-3.0-or-later](LICENSE)), along with their versions and licenses.

> Package versions and licenses are derived from `apps/api/package.json`, `apps/web/package.json`, their corresponding `package-lock.json` / `node_modules` metadata, and the Docker Compose / Dockerfile definitions in this repository.

---

## 1. API (`apps/api`)

### Runtime Dependencies

| Package | Version Range | Resolved Version | License | Source / Homepage |
| --- | --- | --- | --- | --- |
| `@aws-sdk/client-s3` | `3.1168.0` | `3.1168.0` | Apache-2.0 | [aws/aws-sdk-js-v3](https://github.com/aws/aws-sdk-js-v3/tree/main/clients/client-s3) |
| `@nestjs/common` | `^11.0.1` | `11.2.8` | MIT | [nestjs.com](https://nestjs.com) |
| `@nestjs/core` | `^11.0.1` | `11.2.8` | MIT | [nestjs.com](https://nestjs.com) |
| `@nestjs/platform-express` | `^11.2.10` | `11.2.10` | MIT | [nestjs.com](https://nestjs.com) |
| `ajv` | `8.17.1` | `8.17.1` | MIT | [ajv.js.org](https://ajv.js.org) |
| `jose` | `6.2.15` | `6.2.15` | MIT | [panva/jose](https://github.com/panva/jose) |
| `pg` | `^8.23.1` | `8.23.1` | MIT | [brianc/node-postgres](https://github.com/brianc/node-postgres) |
| `reflect-metadata` | `^0.2.2` | `0.2.2` | Apache-2.0 | [rbuckton/reflect-metadata](http://rbuckton.github.io/reflect-metadata) |
| `rxjs` | `^7.8.1` | `7.8.2` | Apache-2.0 | [rxjs.dev](https://rxjs.dev) |

### Development Dependencies

| Package | Version Range | Resolved Version | License | Source / Homepage |
| --- | --- | --- | --- | --- |
| `@eslint/eslintrc` | `^3.2.0` | `3.3.7` | MIT | [eslint/eslintrc](https://github.com/eslint/eslintrc#readme) |
| `@eslint/js` | `^9.18.0` | `9.39.5` | MIT | [eslint.org](https://eslint.org) |
| `@nestjs/cli` | `^11.0.0` | `11.0.24` | MIT | [nestjs/nest-cli](https://github.com/nestjs/nest-cli#readme) |
| `@nestjs/schematics` | `^11.0.0` | `11.1.0` | MIT | [nestjs/schematics](https://github.com/nestjs/schematics#readme) |
| `@nestjs/testing` | `^11.0.1` | `11.2.8` | MIT | [nestjs.com](https://nestjs.com) |
| `@types/express` | `^5.0.0` | `5.0.6` | MIT | [DefinitelyTyped](https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/express) |
| `@types/jest` | `^30.0.0` | `30.0.0` | MIT | [DefinitelyTyped](https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/jest) |
| `@types/node` | `^24.0.0` | `24.19.2` | MIT | [DefinitelyTyped](https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/node) |
| `@types/pg` | `^8.23.1` | `8.23.1` | MIT | [DefinitelyTyped](https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/pg) |
| `@types/supertest` | `^7.0.0` | `7.2.1` | MIT | [DefinitelyTyped](https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/supertest) |
| `eslint` | `^9.18.0` | `9.39.5` | MIT | [eslint.org](https://eslint.org) |
| `eslint-config-prettier` | `^10.0.1` | `10.1.8` | MIT | [prettier/eslint-config-prettier](https://github.com/prettier/eslint-config-prettier#readme) |
| `eslint-plugin-prettier` | `^5.2.2` | `5.5.7` | MIT | [prettier/eslint-plugin-prettier](https://github.com/prettier/eslint-plugin-prettier#readme) |
| `globals` | `^17.0.0` | `17.14.0` | MIT | [sindresorhus/globals](https://github.com/sindresorhus/globals) |
| `jest` | `^30.0.0` | `30.5.2` | MIT | [jestjs.io](https://jestjs.io/) |
| `prettier` | `^3.4.2` | `3.9.10` | MIT | [prettier.io](https://prettier.io) |
| `source-map-support` | `^0.5.21` | `0.5.21` | MIT | [evanw/node-source-map-support](https://github.com/evanw/node-source-map-support) |
| `supertest` | `^7.0.0` | `7.3.2` | MIT | [ladjs/supertest](https://github.com/ladjs/supertest) |
| `ts-jest` | `^29.2.5` | `29.4.15` | MIT | [kulshekhar.github.io/ts-jest](https://kulshekhar.github.io/ts-jest) |
| `ts-loader` | `^9.5.2` | `9.6.2` | MIT | [TypeStrong/ts-loader](https://github.com/TypeStrong/ts-loader) |
| `ts-node` | `^10.9.2` | `10.9.2` | MIT | [typestrong.org/ts-node](https://typestrong.org/ts-node) |
| `tsconfig-paths` | `^4.2.0` | `4.2.0` | MIT | [dividab/tsconfig-paths](https://github.com/dividab/tsconfig-paths) |
| `typescript` | `^5.7.3` | `5.9.3` | Apache-2.0 | [typescriptlang.org](https://www.typescriptlang.org/) |
| `typescript-eslint` | `^8.20.0` | `8.72.1` | MIT | [typescript-eslint.io](https://typescript-eslint.io/packages/typescript-eslint) |

---

## 2. Web (`apps/web`)

### Runtime Dependencies

| Package | Version Range | Resolved Version | License | Source / Homepage |
| --- | --- | --- | --- | --- |
| `next` | `16.4.5` | `16.4.5` | MIT | [nextjs.org](https://nextjs.org) |
| `next-auth` | `^5.0.0-beta.32` | `5.0.0-beta.32` | ISC | [nextjs.authjs.dev](https://nextjs.authjs.dev) |
| `react` | `19.3.0` | `19.3.0` | MIT | [react.dev](https://react.dev/) |
| `react-dom` | `19.3.0` | `19.3.0` | MIT | [react.dev](https://react.dev/) |

### Development Dependencies

| Package | Version Range | Resolved Version | License | Source / Homepage |
| --- | --- | --- | --- | --- |
| `@tailwindcss/postcss` | `^4.3.5` | `4.3.5` | MIT | [tailwindcss.com](https://tailwindcss.com) |
| `@testing-library/jest-dom` | `^8.0.0` | `8.0.0` | MIT | [testing-library/jest-dom](https://github.com/testing-library/jest-dom#readme) |
| `@testing-library/react` | `^16.3.3` | `16.3.3` | MIT | [testing-library/react-testing-library](https://github.com/testing-library/react-testing-library#readme) |
| `@testing-library/user-event` | `^14.6.13` | `14.6.13` | MIT | [testing-library/user-event](https://github.com/testing-library/user-event#readme) |
| `@types/node` | `^22.20.5` | `22.20.5` | MIT | [DefinitelyTyped](https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/node) |
| `@types/react` | `^19` | `19.3.0` | MIT | [DefinitelyTyped](https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/react) |
| `@types/react-dom` | `^19` | `19.3.0` | MIT | [DefinitelyTyped](https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/react-dom) |
| `@vitejs/plugin-react` | `^6.3.0` | `6.3.0` | MIT | [vitejs/vite-plugin-react](https://github.com/vitejs/vite-plugin-react/tree/main/packages/plugin-react#readme) |
| `eslint` | `^9` | `9.39.5` | MIT | [eslint.org](https://eslint.org) |
| `eslint-config-next` | `16.4.5` | `16.4.5` | MIT | [nextjs.org](https://nextjs.org/docs/app/api-reference/config/eslint) |
| `jsdom` | `^31.0.1` | `31.0.1` | MIT | [jsdom/jsdom](https://github.com/jsdom/jsdom) |
| `tailwindcss` | `^4` | `4.3.5` | MIT | [tailwindcss.com](https://tailwindcss.com) |
| `typescript` | `^5` | `5.9.3` | Apache-2.0 | [typescriptlang.org](https://www.typescriptlang.org/) |
| `vitest` | `^5.1.1` | `5.1.1` | MIT | [vitest.dev](https://vitest.dev) |

---

## 3. Infrastructure & Container Images

Configured in `compose.yaml`, `compose.ai.yaml`, `compose.ai-isolated.yaml`, `apps/api/Dockerfile`, and `apps/web/Dockerfile`:

| Component | Image / Tag | Upstream License | Role |
| --- | --- | --- | --- |
| Node.js | `node:24-bookworm-slim` | MIT (Node.js) | API, Web, and AI worker runtime |
| PostgreSQL | `postgres:17-alpine` | PostgreSQL License | Primary, Keycloak, and Flowable databases |
| pgvector | `pgvector/pgvector:0.8.0-pg17-bookworm` | PostgreSQL License | Vector database for AI embeddings (`compose.ai.yaml`) |
| Keycloak | `quay.io/keycloak/keycloak:26.8.2` | Apache-2.0 | Identity and access management (OIDC/OAuth2) |
| Flowable REST | `flowable/flowable-rest:8.0.0` | Apache-2.0 | BPMN workflow engine |
| SeaweedFS | `chrislusf/seaweedfs:4.53` | Apache-2.0 | S3-compatible object storage |
| ClamAV | `clamav/clamav:1.4` | GPL-2.0 | Antivirus scanning for uploaded files |
| Apache APISIX | `apache/apisix:3.13.0-debian` | Apache-2.0 | API gateway |

---

## 4. Transitive Dependency License Summary

Summary across all locked packages in `apps/api/package-lock.json` (748 packages) and `apps/web/package-lock.json` (538 packages):

### `apps/api` (748 packages)
- `MIT`: 607
- `Apache-2.0`: 49
- `ISC`: 43
- `BSD-3-Clause`: 18
- `BSD-2-Clause`: 12
- `BlueOak-1.0.0`: 10
- `Unlicense`: 2
- `(MIT OR CC0-1.0)`: 2
- `Unspecified`: 2
- `CC-BY-4.0`: 1
- `Python-2.0`: 1
- `0BSD`: 1

### `apps/web` (538 packages)
- `MIT`: 435
- `Apache-2.0`: 37
- `ISC`: 20
- `MPL-2.0`: 13 (`axe-core`, `lightningcss` and its platform binaries)
- `LGPL-3.0-or-later`: 10 (`@img/sharp-libvips-*` platform binaries)
- `BSD-2-Clause`: 9
- `BSD-3-Clause`: 3
- `Apache-2.0 AND LGPL-3.0-or-later`: 3 (`@img/sharp-win32-*` binaries)
- `0BSD`: 2
- `BlueOak-1.0.0`: 2
- `Apache-2.0 AND LGPL-3.0-or-later AND MIT`: 1 (`@img/sharp-wasm32`)
- `CC-BY-4.0`: 1
- `CC0-1.0`: 1
- `Python-2.0`: 1
