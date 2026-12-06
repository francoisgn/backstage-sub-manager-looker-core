import { z } from 'zod';
import { LOOKER_CORE_ADMIN_CONFIG_ROOT as ROOT } from '../constants';
import { LICENCE_TIERS, normalizeEmail } from '../model/types';
import type {
  InactivityPolicy,
  LicenceTier,
  ManagedGroup,
  TierPolicy,
} from '../model/types';

/**
 * Reader of the `lookerCoreAdmin` configuration (spec §6, ADR 0003, ADR 0004). Structure is checked with Zod, then
 * the cross-field rules. Every issue names its key path and never the value (a secret set in the wrong field must
 * not reach a log).
 */

/** @public */
export interface ConfigIssue {
  path: string;
  message: string;
}

/** @public */
export interface EnvironmentConfig {
  id: string;
  name: string;
  gcpProjectId?: string;
  lookerBaseUrl: string;
  /** Effective shadow mode of this environment (global OR its own). */
  shadowMode: boolean;
  lookerApi?: { clientId: string; clientSecret: string };
}

/** @public */
export interface LookerCoreAdminConfig {
  mode: 'native';
  shadowMode: boolean;
  environments: EnvironmentConfig[];
  tiers: Record<string, TierPolicy>;
  governance: {
    defaultApprovers: string[];
    preApprovedDomains: string[];
    minJustificationLength: number;
    managedGroups: ManagedGroup[];
  };
  schedule: { syncCron: string; activityCron: string };
  providers: {
    cloudIdentity: 'google' | 'simulated';
    lookerApi: 'live' | 'simulated';
    directory: 'catalog' | 'gcp-core' | 'simulated';
  };
}

/** @public */
export type LookerCoreAdminConfigResult =
  | { configured: false }
  | {
      configured: true;
      config?: LookerCoreAdminConfig;
      issues: ConfigIssue[];
      warnings: string[];
    };

/** Defaults of the technical tunables (spec §6). @public */
export const LOOKER_CORE_ADMIN_DEFAULTS = {
  syncCron: '0 */3 * * *',
  activityCron: '0 6 * * *',
  /** Spec §4.1: the business justification is mandatory, with no minimum length given; adopters may raise it. */
  minJustificationLength: 1,
} as const;

const ID = /^[a-z0-9][a-z0-9_-]*$/;
// RFC 2606 §3 placeholder domains, refused in production (SUITE.md §5, Links).
const PLACEHOLDER_DOMAINS = ['example.com', 'example.org', 'example.net'];

const email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: 'must be an e-mail address' }));
/**
 * Backstage substitutes `${ENV_VAR}` as a string, so a key set from the environment arrives as "true" or "12".
 * A boolean is a real boolean or exactly "true"/"false"; anything else is an issue (fatal at start), never a silent
 * default, so a mistyped safety switch cannot fail open.
 */
const flag = z.union(
  [z.boolean(), z.enum(['true', 'false']).transform(v => v === 'true')],
  { error: 'must be true or false' },
);
/** A number, or a plain decimal string ("12", "12.5", "-1"); not "", "0x10", "1e3" nor padded. */
const numeric = (inner: z.ZodNumber) =>
  z
    .union(
      [
        z.number(),
        z
          .string()
          .regex(/^-?\d+(\.\d+)?$/)
          .transform(Number),
      ],
      { error: 'must be a number' },
    )
    .pipe(inner);
const nonNegInt = numeric(
  z
    .number()
    .int({ error: 'must be a whole number' })
    .min(0, { error: 'must be 0 or more' }),
);
const mockAlias = <T extends string>(values: readonly [T, ...T[]]) =>
  z
    .enum([...values, 'mock'] as [T | 'mock', ...(T | 'mock')[]])
    .transform(v => (v === 'mock' ? 'simulated' : v) as T);

const schema = z.strictObject({
  mode: z.enum(['native', 'proxy']).optional(),
  shadowMode: flag.optional(),
  dryRun: flag.optional(),
  environments: z
    .array(
      z.strictObject({
        id: z
          .string()
          .regex(ID, { error: 'must be lowercase letters, digits, - or _' }),
        name: z.string().optional(),
        gcpProjectId: z.string().optional(),
        lookerBaseUrl: z.string(),
        shadowMode: flag.optional(),
        lookerApi: z
          .strictObject({ clientId: z.string(), clientSecret: z.string() })
          .optional(),
      }),
    )
    .optional(),
  tiers: z
    .record(
      z.string().regex(ID, {
        error: 'tier ids must be lowercase letters, digits, - or _',
      }),
      z.strictObject({
        displayName: z.string().optional(),
        licenceTier: z
          .enum(LICENCE_TIERS as [LicenceTier, ...LicenceTier[]])
          .optional(),
        monthlyUnitCost: numeric(
          z.number().min(0, { error: 'must be 0 or more' }),
        ).optional(),
        globalSeatCap: nonNegInt.optional(),
        requireApproval: flag.optional(),
        managerCanApprove: flag.optional(),
        inactivityPolicy: z
          .strictObject({
            graceDays: nonNegInt.optional(),
            warn1Days: nonNegInt,
            warn2Days: nonNegInt,
            reclaimDays: nonNegInt,
          })
          .optional(),
      }),
    )
    .optional(),
  governance: z
    .strictObject({
      defaultApprovers: z.array(email).optional(),
      preApprovedDomains: z.array(z.string()).optional(),
      minJustificationLength: numeric(
        z
          .number()
          .int({ error: 'must be a whole number' })
          .min(1, { error: 'must be 1 or more (a justification is mandatory)' })
          .max(2000, { error: 'must be 2000 or less' }),
      ).optional(),
      managedGroups: z
        .array(
          z.strictObject({
            env: z.string(),
            domain: z.string(),
            costCenter: z.string().optional(),
            catalogEntityRef: z.string().optional(),
            roleTier: z.string(),
            groupEmail: email,
            managerEmail: email.optional(),
            preApproved: flag.optional(),
            seatCap: nonNegInt.optional(),
          }),
        )
        .optional(),
    })
    .optional(),
  schedule: z
    .strictObject({
      syncCron: z.string().optional(),
      activityCron: z.string().optional(),
    })
    .optional(),
  providers: z
    .strictObject({
      cloudIdentity: z
        .strictObject({
          mode: mockAlias(['google', 'simulated'] as const).optional(),
        })
        .optional(),
      lookerApi: z
        .strictObject({
          mode: mockAlias(['live', 'simulated'] as const).optional(),
        })
        .optional(),
      directory: z
        .strictObject({
          mode: mockAlias([
            'catalog',
            'gcp-core',
            'simulated',
          ] as const).optional(),
        })
        .optional(),
    })
    .optional(),
});

function keyPath(segments: ReadonlyArray<PropertyKey>): string {
  let out = ROOT;
  for (const s of segments) {
    out += typeof s === 'number' ? `[${s}]` : `.${String(s)}`;
  }
  return out;
}

/** Zod messages name types and options, never the input; the custom ones above are fixed strings. */
function zodIssues(error: z.ZodError): ConfigIssue[] {
  return error.issues.map(issue => {
    if (issue.code === 'unrecognized_keys') {
      return {
        path: keyPath(issue.path),
        message: `unknown key(s): ${issue.keys.join(', ')}`,
      };
    }
    if (issue.code === 'invalid_type') {
      return {
        path: keyPath(issue.path),
        message: `must be ${issue.expected}`,
      };
    }
    return { path: keyPath(issue.path), message: issue.message };
  });
}

function checkUrl(value: string, production: boolean): string | undefined {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return 'must be an absolute HTTPS URL';
  }
  if (url.protocol !== 'https:') return 'must be an absolute HTTPS URL';
  // The API lives at <origin>/api/4.0: anything else in the URL is a mistake, and credentials would leak into logs.
  if (
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    return 'must be the instance origin only (https://host[:port]), without credentials, path, query or fragment';
  }
  const host = url.hostname.toLowerCase();
  if (
    production &&
    PLACEHOLDER_DOMAINS.some(d => host === d || host.endsWith(`.${d}`))
  ) {
    return 'is a placeholder domain, refused in production';
  }
  return undefined;
}

/**
 * Reads and validates the `lookerCoreAdmin` section. `production` refuses placeholder domains (pass
 * `process.env.NODE_ENV === 'production'` from the backend).
 *
 * @public
 */
export function readLookerCoreAdminConfig(
  raw: unknown,
  options: { production: boolean },
): LookerCoreAdminConfigResult {
  if (raw === undefined || raw === null) return { configured: false };
  const parsed = schema.safeParse(raw);
  if (!parsed.success)
    return { configured: true, issues: zodIssues(parsed.error), warnings: [] };
  const c = parsed.data;
  const issues: ConfigIssue[] = [];
  const warnings: string[] = [];
  const issue = (path: string, message: string) =>
    issues.push({ path: `${ROOT}.${path}`, message });

  if (c.mode === 'proxy')
    issue('mode', 'proxy mode is not implemented yet (ADR 0005); use native');
  if (
    c.shadowMode !== undefined &&
    c.dryRun !== undefined &&
    c.shadowMode !== c.dryRun
  ) {
    issue(
      'dryRun',
      'conflicts with shadowMode; remove dryRun (deprecated alias of shadowMode)',
    );
  }
  if (c.dryRun !== undefined) {
    warnings.push(`${ROOT}.dryRun is deprecated: use ${ROOT}.shadowMode`);
  }
  const shadowMode = c.shadowMode ?? c.dryRun ?? true;

  const environments: EnvironmentConfig[] = [];
  const envIds = new Set<string>();
  const liveLooker = c.providers?.lookerApi?.mode === 'live';
  if (!c.environments?.length) {
    issue('environments', 'at least one environment is required');
  }
  (c.environments ?? []).forEach((env, i) => {
    if (envIds.has(env.id))
      issue(`environments[${i}].id`, 'duplicate environment id');
    envIds.add(env.id);
    const urlProblem = checkUrl(env.lookerBaseUrl, options.production);
    if (urlProblem) issue(`environments[${i}].lookerBaseUrl`, urlProblem);
    if (liveLooker && !env.lookerApi) {
      issue(
        `environments[${i}].lookerApi`,
        'is required when providers.lookerApi.mode is live',
      );
    }
    if (shadowMode && env.shadowMode === false) {
      warnings.push(
        `${ROOT}.environments[${i}].shadowMode is ignored: the global shadowMode is on`,
      );
    }
    environments.push({
      id: env.id,
      name: env.name ?? env.id,
      gcpProjectId: env.gcpProjectId,
      lookerBaseUrl: env.lookerBaseUrl.replace(/\/+$/, ''),
      shadowMode: shadowMode || env.shadowMode === true,
      lookerApi: env.lookerApi,
    });
  });

  const tiers: Record<string, TierPolicy> = {};
  for (const [id, t] of Object.entries(c.tiers ?? {})) {
    const official = (LICENCE_TIERS as readonly string[]).includes(id);
    const licenceTier =
      t.licenceTier ?? (official ? (id as LicenceTier) : undefined);
    if (!licenceTier) {
      issue(
        `tiers.${id}.licenceTier`,
        'required for a tier id other than developer, standard or viewer',
      );
      continue;
    }
    let inactivityPolicy: InactivityPolicy | undefined;
    if (t.inactivityPolicy) {
      const p = { graceDays: 0, ...t.inactivityPolicy };
      if (!(p.warn1Days < p.warn2Days && p.warn2Days < p.reclaimDays)) {
        issue(
          `tiers.${id}.inactivityPolicy`,
          'needs warn1Days < warn2Days < reclaimDays',
        );
      }
      inactivityPolicy = p;
    }
    tiers[id] = {
      id,
      displayName: t.displayName ?? id,
      licenceTier,
      monthlyUnitCost: t.monthlyUnitCost,
      globalSeatCap: t.globalSeatCap,
      // Developer seats cost the most (spec §3.2): approval by the default approvers unless the adopter says otherwise.
      requireApproval: t.requireApproval ?? licenceTier === 'developer',
      managerCanApprove: t.managerCanApprove ?? licenceTier !== 'developer',
      inactivityPolicy,
    };
  }

  const managedGroups: ManagedGroup[] = [];
  const groupIds = new Set<string>();
  (c.governance?.managedGroups ?? []).forEach((g, i) => {
    if (!envIds.has(g.env))
      issue(
        `governance.managedGroups[${i}].env`,
        'is not a configured environment id',
      );
    if (!Object.prototype.hasOwnProperty.call(c.tiers ?? {}, g.roleTier)) {
      issue(
        `governance.managedGroups[${i}].roleTier`,
        'is not a configured tier id',
      );
    }
    const id = `${g.env}:${g.groupEmail}`;
    if (groupIds.has(id))
      issue(
        `governance.managedGroups[${i}].groupEmail`,
        'duplicate managed group in this environment',
      );
    groupIds.add(id);
    const group: ManagedGroup = {
      id,
      env: g.env,
      domain: g.domain,
      roleTier: g.roleTier,
      groupEmail: g.groupEmail,
      preApproved: g.preApproved ?? false,
      active: true,
    };
    if (g.costCenter !== undefined) group.costCenter = g.costCenter;
    if (g.catalogEntityRef !== undefined)
      group.catalogEntityRef = g.catalogEntityRef;
    if (g.managerEmail !== undefined) group.managerEmail = g.managerEmail;
    if (g.seatCap !== undefined) group.seatCap = g.seatCap;
    managedGroups.push(group);
  });

  if (issues.length > 0) return { configured: true, issues, warnings };
  return {
    configured: true,
    issues,
    warnings,
    config: {
      mode: 'native',
      shadowMode,
      environments,
      tiers,
      governance: {
        defaultApprovers: (c.governance?.defaultApprovers ?? []).map(
          normalizeEmail,
        ),
        preApprovedDomains: c.governance?.preApprovedDomains ?? [],
        minJustificationLength:
          c.governance?.minJustificationLength ??
          LOOKER_CORE_ADMIN_DEFAULTS.minJustificationLength,
        managedGroups,
      },
      schedule: {
        syncCron: c.schedule?.syncCron ?? LOOKER_CORE_ADMIN_DEFAULTS.syncCron,
        activityCron:
          c.schedule?.activityCron ?? LOOKER_CORE_ADMIN_DEFAULTS.activityCron,
      },
      providers: {
        cloudIdentity: c.providers?.cloudIdentity?.mode ?? 'simulated',
        lookerApi: c.providers?.lookerApi?.mode ?? 'simulated',
        directory: c.providers?.directory?.mode ?? 'simulated',
      },
    },
  };
}
