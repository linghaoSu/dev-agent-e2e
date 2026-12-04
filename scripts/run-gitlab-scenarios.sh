#!/usr/bin/env bash
set -euo pipefail

# Keep GitLab output in a private temporary directory and report aggregate counts.
umask 077
results="$(mktemp -d)"
trap 'rm -rf -- "$results"' EXIT
status=0
npm run test:e2e -- --reporter=json --outputFile="$results/results.json" \
  >"$results/stdout" 2>"$results/stderr" || status=$?
if [[ -s "$results/results.json" ]]; then
  node --input-type=module - "$results/results.json" <<'JS'
import {readFileSync} from "node:fs";
const report = JSON.parse(readFileSync(process.argv[2], "utf8"));
const fields = ["numTotalTestSuites", "numPassedTestSuites", "numFailedTestSuites",
  "numTotalTests", "numPassedTests", "numFailedTests", "numPendingTests"];
const counters = Object.fromEntries(fields.flatMap(key => Number.isSafeInteger(report[key]) ? [[key, report[key]]] : []));
const optionalUnavailable = [];
if (!process.env.GITLAB_WEBHOOK_SECRET) optionalUnavailable.push("invalid-webhook-secret");
if (!process.env.E2E_GUEST_TOKEN) optionalUnavailable.push("non-developer-rejection");
if (!process.env.CI_AGENT_GIT_USER_NAME || !process.env.CI_AGENT_GIT_USER_EMAIL) {
  optionalUnavailable.push("agent-commit-attribution");
}
console.log(JSON.stringify({ ...counters, optionalUnavailable }));
if (!Number.isSafeInteger(report.numPassedTests) || report.numPassedTests <= 0
    || report.numFailedTests !== 0 || report.numFailedTestSuites !== 0) {
  process.exitCode = 1;
}
JS
else
  echo "GitLab E2E did not produce a test report."
  exit 1
fi
exit "$status"
