#!/usr/bin/env bash
set -euo pipefail

[[ "${GITHUB_ACTIONS:-}" == true ]]
: "${BASELINE_SOURCE_SHA:?}" "${CANDIDATE_SOURCE_SHA:?}" "${BASELINE_SERVER_IMAGE:?}" "${CANDIDATE_SERVER_IMAGE:?}" "${BASELINE_POSTGRES_IMAGE:?}"
: "${BASELINE_RUNNER_IMAGE:?}" "${CANDIDATE_RUNNER_IMAGE:?}"
[[ "$BASELINE_SOURCE_SHA" =~ ^[a-f0-9]{40}$ && "$CANDIDATE_SOURCE_SHA" =~ ^[a-f0-9]{40}$ ]]
[[ "$BASELINE_SOURCE_SHA" != "$CANDIDATE_SOURCE_SHA" && "$BASELINE_SERVER_IMAGE" != "$CANDIDATE_SERVER_IMAGE" ]]
for image in "$BASELINE_SERVER_IMAGE" "$CANDIDATE_SERVER_IMAGE"; do
  [[ "$image" =~ ^ghcr[.]io/linghaosu/dev-agent-server@sha256:[a-f0-9]{64}$ ]]
done
for image in "$BASELINE_RUNNER_IMAGE" "$CANDIDATE_RUNNER_IMAGE"; do
  [[ "$image" =~ ^ghcr[.]io/linghaosu/dev-agent-runner@sha256:[a-f0-9]{64}$ ]]
done
[[ "$BASELINE_POSTGRES_IMAGE" =~ ^ghcr[.]io/linghaosu/dev-agent-postgres@sha256:[a-f0-9]{64}$ ]]

scope="two-release-db-${GITHUB_RUN_ID:?}-${GITHUB_RUN_ATTEMPT:?}"
db="$scope-db"
database_url=postgresql://fixture@postgres:5432/fixture
scratch=$(mktemp -d "${RUNNER_TEMP:?}/two-release.XXXXXX")
mkdir -m 0700 "$scratch/credentials"
cleanup() {
  docker rm -f -v "$scope-old-before" "$scope-candidate" "$scope-old-after" "$db" >/dev/null 2>&1 || true
  docker network rm "$scope" >/dev/null 2>&1 || true
  rm -rf "$scratch"
}
trap cleanup EXIT

for image in "$BASELINE_SERVER_IMAGE" "$CANDIDATE_SERVER_IMAGE" "$BASELINE_POSTGRES_IMAGE"; do
  docker pull --platform linux/amd64 "$image"
done
verify_server() {
  local image=$1 sha=$2
  [[ "$(docker run --rm --network none --entrypoint node "$image" -e 'process.stdout.write(require("/app/build-info.json").sha)')" == "$sha" ]]
}
verify_server "$BASELINE_SERVER_IMAGE" "$BASELINE_SOURCE_SHA"
verify_server "$CANDIDATE_SERVER_IMAGE" "$CANDIDATE_SOURCE_SHA"

docker network create --internal "$scope"
docker run -d --name "$db" --network "$scope" --network-alias postgres \
  -e POSTGRES_USER=fixture -e POSTGRES_DB=fixture -e POSTGRES_HOST_AUTH_METHOD=trust "$BASELINE_POSTGRES_IMAGE"
for ((i = 0; i < 30; i++)); do
  if docker exec "$db" pg_isready -h 127.0.0.1 -U fixture -d fixture; then break; fi
  sleep 2
done
docker exec "$db" pg_isready -h 127.0.0.1 -U fixture -d fixture

sql() { docker exec -i "$db" psql -X -qAt -v ON_ERROR_STOP=1 -U fixture -d fixture "$@"; }
migrate() {
  docker run --rm --network "$scope" --entrypoint pnpm -e "DATABASE_URL=$database_url" "$1" \
    --dir apps/server exec prisma migrate deploy --schema prisma/schema.prisma
}
snapshot_migrations() {
  [[ "$(sql -c 'SELECT count(*) FROM "_prisma_migrations" WHERE finished_at IS NULL OR rolled_back_at IS NOT NULL')" == 0 ]]
  sql -c 'SELECT migration_name || chr(9) || checksum FROM "_prisma_migrations" ORDER BY migration_name'
}

startup_category() {
  local name=$1 log="$scratch/startup.log"
  docker logs --tail 100 "$name" > "$log" 2>&1
  # Only allowlisted classifications leave the hosted job.
  if grep -Eq 'spawn git ENOENT|git: (not found|command not found)' "$log"; then printf 'git-unavailable'
  elif grep -Eq 'ERR_MODULE_NOT_FOUND|Cannot find module|Cannot find package' "$log"; then printf 'module-unavailable'
  elif grep -Eq 'CREDENTIALS_ROOT_HOST' "$log"; then printf 'credential-directory-required'
  elif grep -Eq 'GITLAB_USER_TOKEN_ENCRYPTION_KEY.*(required|must|invalid)' "$log"; then printf 'encryption-key'
  elif grep -Eq '(OAuth is required|OAuth must|GITLAB_OAUTH_CLIENT_ID.*required)' "$log"; then printf 'oauth-required'
  elif grep -Eq 'P1000|P1001|PrismaClientInitializationError' "$log"; then printf 'database-startup'
  elif grep -Eq 'ECONNREFUSED|EAI_AGAIN|ENETUNREACH' "$log"; then printf 'startup-network'
  elif grep -Eq 'EACCES|EPERM' "$log" ; then printf 'startup-permission'
  else
    printf 'unclassified'
    # Keep fixed runtime codes and public source coordinates only.
    grep -Eo 'ERR_[A-Z0-9_]{1,50}|P[0-9]{4}|(TypeError|ReferenceError|SyntaxError|AssertionError)|apps/server/src/[a-zA-Z0-9_./-]+[.]ts:[0-9]+:[0-9]+' "$log" |
      sort -u | head -20 | tr '\n' ' ' | sed 's/^/ /' || true
  fi
}

run_server() {
  local role=$1 server=$2 runner=$3 name="$scope-$1" health=false
  # Successful HTTP checks run here via the server's own loopback. There is no
  # published port or daemon socket and no real GitLab identity in this fixture.
  docker run -d --name "$name" --network "$scope" -e "DATABASE_URL=$database_url" \
    -e "RUNNER_IMAGE=$runner" -e RUNNER_BACKEND=docker -e PORT=8787 \
    --mount "type=bind,source=$scratch/credentials,target=/fixture-credentials" \
    -e CREDENTIALS_ROOT=/fixture-credentials -e "CREDENTIALS_ROOT_HOST=$scratch/credentials" \
    -e GITLAB_URL=http://127.0.0.1:9 -e PUBLIC_BASE_URL=http://127.0.0.1:8787 "$server"
  for ((attempt = 0; attempt < 45; attempt++)); do
    if docker exec "$name" node -e 'fetch("http://127.0.0.1:8787/healthz", {signal: AbortSignal.timeout(1000)}).then(r => { if (r.status !== 200) process.exit(1); }).catch(() => process.exit(1))' >/dev/null 2>&1; then
      health=true
      break
    fi
    if [[ "$(docker inspect --format '{{.State.Running}}' "$name")" != true ]]; then break; fi
    sleep 2
  done
  if [[ "$health" != true ]]; then
    docker inspect --format 'Server container state={{.State.Status}} exit={{.State.ExitCode}}' "$name" >&2
    printf 'Server did not become ready at phase %s category=%s\n' "$role" "$(startup_category "$name")" >&2
    return 1
  fi
  docker exec "$name" node -e '
    const assert = require("node:assert/strict");
    (async () => {
      const response = await fetch("http://127.0.0.1:8787/api/tasks/rollback-smoke-task", { signal: AbortSignal.timeout(5000) });
      assert.equal(response.status, 200, "task-http-status=" + response.status);
      const body = await response.json();
      assert(body.task?.id === "rollback-smoke-task" && body.task?.status === "COMPLETED", "task-identity-status-mismatch");
      assert(body.task?.headSha === "a".repeat(40) && body.task?.project?.pathWithNamespace === "synthetic/project", "task-context-mismatch");
      assert(body.logs?.some(log => log.stream === "stdout" && log.message.trimEnd() === "synthetic-existing-task-log"), "task-log-mismatch");
    })().catch(error => {
      const category = error.code === "ERR_ASSERTION" ? error.message : "request-failed";
      console.error("Existing synthetic Task HTTP check failed:", category);
      process.exitCode = 1;
    });
  '
  printf 'phase=%s health=200 task=200 data-match=true\n' "$role"
  docker rm -f -v "$name" >/dev/null
}

migrate "$BASELINE_SERVER_IMAGE"
snapshot_migrations > "$scratch/baseline"
[[ -s "$scratch/baseline" ]]
sql <<'SQL'
INSERT INTO "Task" ("id", "trigger", "status", "projectId", "projectPath", "mergeRequestIid", "headSha",
                    "dedupeKey", "payloadJson", "reportStatus", "completedAt")
VALUES ('rollback-smoke-task', 'SLASH_REVIEW', 'COMPLETED', 1, 'synthetic/project', 1, repeat('a', 40),
        'rollback-smoke-task', '{}'::jsonb, 'REPORTED', CURRENT_TIMESTAMP);
INSERT INTO "AgentLog" ("id", "taskId", "stream", "message")
VALUES ('rollback-smoke-log', 'rollback-smoke-task', 'stdout', 'synthetic-existing-task-log');
SQL
run_server old-before "$BASELINE_SERVER_IMAGE" "$BASELINE_RUNNER_IMAGE"

migrate "$CANDIDATE_SERVER_IMAGE"
snapshot_migrations > "$scratch/candidate"
comm -23 "$scratch/baseline" "$scratch/candidate" > "$scratch/removed"
comm -13 "$scratch/baseline" "$scratch/candidate" > "$scratch/added"
if [[ -s "$scratch/removed" ]]; then
  echo 'Candidate changed or removed an applied migration' >&2
  exit 1
fi
# An application-only release can legitimately use the baseline schema.
printf 'baseline-migrations=%s new=%s\n' "$(wc -l < "$scratch/baseline" | tr -d ' ')" "$(wc -l < "$scratch/added" | tr -d ' ')"
cut -f1 "$scratch/added"
run_server candidate "$CANDIDATE_SERVER_IMAGE" "$CANDIDATE_RUNNER_IMAGE"
run_server old-after "$BASELINE_SERVER_IMAGE" "$BASELINE_RUNNER_IMAGE"
snapshot_migrations > "$scratch/after"
cmp "$scratch/candidate" "$scratch/after"
printf 'baseline=%s candidate=%s schema=forward-only migration-checksums=preserved\n' "$BASELINE_SOURCE_SHA" "$CANDIDATE_SOURCE_SHA"
