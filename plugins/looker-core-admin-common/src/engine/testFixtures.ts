import type { ManagedGroup, TierPolicy } from '../model/types';

/** Synthetic fixtures for the engine tests (placeholders only, repo.genericity). */
export function group(overrides: Partial<ManagedGroup> = {}): ManagedGroup {
  return {
    id: 'env-a:looker-alpha-viewers@example.com',
    env: 'env-a',
    domain: 'domain-alpha',
    costCenter: 'cc-alpha',
    roleTier: 'viewer',
    groupEmail: 'looker-alpha-viewers@example.com',
    managerEmail: 'manager-alpha@example.com',
    preApproved: false,
    active: true,
    ...overrides,
  };
}

export function tier(overrides: Partial<TierPolicy> = {}): TierPolicy {
  return {
    id: 'viewer',
    displayName: 'Viewer',
    licenceTier: 'viewer',
    requireApproval: false,
    managerCanApprove: true,
    ...overrides,
  };
}
