# 0005 — `proxy` mode (external control plane): kept as an option, `native` implemented first

**Status:** Proposed — 2026-12-06 (agent)

## Context

Spec §2.3: organisations that already run a standalone licence service could point the frontend and the Scaffolder
actions at it (`mode: proxy`, base URL, OIDC/IAP token forwarding) with no frontend change.

## Options

1. Implement both modes now.
2. **Design for both, implement `native` first**: the frontend and the actions depend only on the versioned REST
   contract `/api/looker-core-admin/v1`; `proxy` is a later lot.
3. Drop `proxy`.

## Decision

Option 2. The REST contract is the only coupling (Zod schemas in `-common`). `mode: proxy` is accepted by the
configuration schema but refused at start with an explicit message until its lot ships (no silent fallback).

## Consequences

- No token forwarding code (and no IAP/OIDC trust decision) is written before an adopter needs it.
- The proxy lot is tracked in LOT-004's follow-ups; it needs an operator decision on the authentication model
  (forwarded Backstage token, IAP, or service-to-service OIDC).
