#!/usr/bin/env bash
set -euo pipefail

: "${SOURCE_SHA:?}" "${SERVER_IMAGE:?}" "${WEB_IMAGE:?}" "${RUNNER_IMAGE:?}" "${POSTGRES_IMAGE:?}"
network="dev-agent-verification-${GITHUB_RUN_ID:?}-${GITHUB_RUN_ATTEMPT:?}"
db="$network-db"

for image in "$SERVER_IMAGE" "$WEB_IMAGE" "$RUNNER_IMAGE" "$POSTGRES_IMAGE"; do
  docker pull --platform linux/amd64 "$image"
done

server_sha="$(docker run --rm --network none --entrypoint node "$SERVER_IMAGE" \
  -e 'process.stdout.write(require("/app/build-info.json").sha)')"
test "$server_sha" = "$SOURCE_SHA"
docker run --rm --network none --entrypoint sh "$WEB_IMAGE" \
  -ec 'test -s /usr/share/nginx/html/index.html && nginx -v'
docker run --rm --network none --entrypoint sh "$RUNNER_IMAGE" \
  -ec 'node --version && codex --version && git --version'

docker network create --internal "$network"
cleanup() {
  docker rm -f -v "$db" >/dev/null 2>&1 || true
  docker network rm "$network" >/dev/null 2>&1 || true
}
trap cleanup EXIT
docker run -d --name "$db" --network "$network" --network-alias postgres \
  -e POSTGRES_USER=fixture -e POSTGRES_DB=fixture -e POSTGRES_HOST_AUTH_METHOD=trust \
  "$POSTGRES_IMAGE"
for ((attempt=0; attempt<30; attempt++)); do
  if docker exec "$db" pg_isready -h 127.0.0.1 -U fixture -d fixture >/dev/null; then
    break
  fi
  sleep 2
done
docker exec "$db" pg_isready -h 127.0.0.1 -U fixture -d fixture
docker run --rm --network "$network" --entrypoint pnpm \
  -e DATABASE_URL=postgresql://fixture@postgres:5432/fixture "$SERVER_IMAGE" \
  --dir apps/server exec prisma migrate deploy --schema prisma/schema.prisma
docker exec "$db" psql -X -qAt -v ON_ERROR_STOP=1 -U fixture -d fixture \
  -c 'SELECT count(*) FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL' \
  | grep -Ex '[1-9][0-9]*'
docker exec "$db" psql -X -qAt -v ON_ERROR_STOP=1 -U fixture -d fixture \
  -c "SELECT EXISTS (SELECT FROM pg_available_extensions WHERE name = 'vector')" \
  | grep -Fx t
