# AI configuration preflight

Run `node infra/ai/check-config.mjs` from the repository root. This reads
`.env` plus any process-environment overrides, prints only field names and
safe diagnostics, and never contacts a provider. It accepts
`AI_API_KEY_FILE_HOST` without reading or printing the token. For an alternate local
file, pass its path as the first argument. Do not pass a token on the
command line or commit one to `.env`.

This checks the **selected Cloudflare model pair** and its 1024-dimensional
embedding contract. A successful check is **not** approval or evidence that
AI works. Follow the D0–D4 gates in
`docs/delivery/planning/B14a-hoan-thien.md`: written approval of the exact
account/models/data terms; rotated, restricted deployment secret; isolated
API and worker egress; AI migrations/indexing; and synthetic AI-on tests
through Gateway with a reviewer. Until then keep `AI_ENABLED=false` and
`AI_PROVIDER_APPROVED=false`.
