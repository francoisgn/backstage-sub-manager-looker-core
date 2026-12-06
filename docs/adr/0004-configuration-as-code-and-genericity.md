# 0004 — Configuration as code and genericity: nothing company-specific in the repository

**Status:** Accepted — 2026-12-06 (operator decision `repo.genericity`, `docs/DECISIONS.md`)

## Context

Every adopter uses this repository as is. Their Looker instances, Google Groups, cost centres, approvers and
projects differ; none of them may land here (common brief, hard rules).

## Decision

1. One configuration root, `lookerCoreAdmin`, typed by `plugins/looker-core-admin-backend/config.d.ts`, validated
   with Zod at start; every adopter value is a key with a placeholder in `templates/app-config.example.yaml`.
2. Environment ids, tier ids and domains are opaque strings from configuration; code never compares them to
   literals (`env-literal` rule of the guard).
3. Credentials come from environment variables (`${VAR}`) and carry `@visibility secret`; Google access uses ADC or
   Workload Identity Federation only.
4. Links are HTTPS; placeholder domains (`example.com/.org/.net`) are refused at start when `NODE_ENV` is
   `production` (SUITE.md §5).
5. `scripts/genericity-check.py` (adapted from the suite's reference repository) runs in CI and in
   `scripts/local-check.sh`; an exception needs an allow-list line with its reason.

## Consequences

Adopters override everything from their own YAML in their own repository (GitOps) and report a missing knob upstream
(SUITE.md §7) instead of patching.
