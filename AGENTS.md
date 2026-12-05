# Development instructions

Keep fixtures synthetic and run E2E checks in GitHub Actions. Do not commit
credentials, production logs, repository contents, or internal deployment
details.

## Review scope and defensive checks

- Fix regressions in supported workflows and concrete paths to authorization
  bypass, data exposure, data loss, or cross-task state corruption. State the
  entry point, trigger, and observable impact. Address security and integrity
  defects even when the trigger is rare.
- Reuse existing validation and assertions. Verify supported E2E scenarios
  with representative fixtures and observable results. Track low-impact cases
  outside the current acceptance criteria separately when they warrant follow-up.
- Before requesting a new guard, check what the supported caller and existing
  boundary already guarantee. Remove redundant guards and their tests when
  they protect the same invariant from the same failure. Keep independent
  checks where separate trust boundaries or failure modes require them.
- When review repeatedly finds false positives, rare syntax, or unpromised
  compatibility in the same guard, stop adding cases. Simplify it to one
  verifiable invariant and use a supported entry point and representative
  regression coverage to prove the change. Record the risk decision and keep
  the existing merge gates.
