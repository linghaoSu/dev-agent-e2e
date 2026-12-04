# Dev Agent E2E

This repository contains the Dev Agent mock scenarios for a dedicated GitLab sandbox. The scenarios cover MR reviews, slash commands, issue plans, review views, and rejection paths. The bundled fake Codex runs without model credentials.

## Verify a release

Run **Verify E2E artifacts** with the release tag and its full source commit. The workflow reads `deployment-manifest.json` from the matching Dev Agent release. It verifies the four public GHCR image digests and checks the server build SHA, web assets, runner executables, PostgreSQL with pgvector, and the real Prisma migrations in an isolated runner network.

Pushes and pull requests run the public GHCR connection probe, type checking, and the fixture bundle self-check. The GitLab scenario results come from the protected GitLab CI job.

## Build the rehearsal target

The independent Vue and TypeScript application under `target/` has two routes, English and Chinese labels, and unit coverage for routing and translations. The public workflow runs its build and unit tests. **Publish rehearsal UI** builds the static server and publishes an immutable Linux AMD64 image at `ghcr.io/linghaosu/dev-agent-e2e`. The workflow summary reports its digest.

In an isolated environment, run that digest and expose its port 8080 through the test ingress. Use the target source tree to seed a repository owned by the test operator. Keep the GitLab service endpoint, exact project identity, and scoped credentials in the private CI environment.

## Run the GitLab scenarios

Run `bash scripts/run-gitlab-scenarios.sh` in an authorized isolated environment. Supply the dedicated test service URL, the approved GitLab project ID and namespace path, scoped bot and driver credentials, and the test webhook secret through that environment. `tests/e2e/support/env.ts` lists the supported variable names. An optional third, lower-privilege GitLab account enables rejection coverage.

Prepare the isolated service from the four digest references in its corresponding release manifest. Mount the output of `npm run fixture:bundle` as its fake Codex executable, and use fresh E2E storage for each run. Keep the GitLab project's normal webhook connected to this service. Grant the bot and driver access only to the intended sandbox. The suite verifies the sandbox ID and namespace before it can create or clean up test resources.

The scenario wrapper prints aggregate counters and removes its temporary reports. GitHub Actions uses the public source and release manifests.
