import type { Knex } from 'knex';
import type { AuditEntry } from '@gcp-backstage/backstage-plugin-gcp-core-common';
import {
  createDatabaseAuditLog,
  type AuditLog,
  type AuditQuery,
} from '@gcp-backstage/backstage-plugin-gcp-core-node';
import { LOOKER_TABLES } from './migrations';

/**
 * The suite's append-only audit log on `looker_audit_log`, which also fills the `group_id` column from
 * `details.groupId` so the audit tab can filter by group (spec §4.4, ADR 0003). Append, list and iterate only: no
 * update or delete path exists.
 *
 * @public
 */
/** The suite audit log, whose `list` also filters by managed group. @public */
export interface LookerAuditLog extends AuditLog {
  list(query?: AuditQuery & { groupId?: string }): ReturnType<AuditLog['list']>;
}

export function createLookerAuditLog(knex: Knex): LookerAuditLog {
  const table = LOOKER_TABLES.audit;
  const base = createDatabaseAuditLog({ knex, table });
  return {
    async append(e: AuditEntry) {
      const groupId = e.details?.groupId;
      await knex(table).insert({
        ...(e.occurredAt ? { occurred_at: e.occurredAt } : {}),
        actor: e.actor,
        action: e.action,
        target: e.target,
        reason: e.reason ?? null,
        ticket_ref: e.ticketRef ?? null,
        dry_run: e.dryRun,
        details_json: e.details ? JSON.stringify(e.details) : null,
        group_id: typeof groupId === 'string' ? groupId : null,
      });
    },
    async list(query = {}) {
      const { groupId, ...rest } = query;
      if (groupId === undefined) return base.list(rest);
      // Same filters and paging as the gcp-core log (newest first, limit 50 by default, at most 1000), plus the group.
      const filtered = () => {
        const q = knex(table).where('group_id', groupId);
        if (rest.actor) q.where('actor', rest.actor);
        if (rest.action) q.where('action', rest.action);
        if (rest.target) q.where('target', rest.target);
        if (rest.from) q.where('occurred_at', '>=', rest.from);
        if (rest.to) q.where('occurred_at', '<=', rest.to);
        return q;
      };
      const [{ count }] = await filtered().count({ count: '*' });
      const rows = await filtered()
        .orderBy('id', 'desc')
        .limit(Math.min(rest.limit ?? 50, 1000))
        .offset(rest.offset ?? 0);
      return {
        total: Number(count),
        items: rows.map(r => ({
          id: Number(r.id),
          occurredAt: new Date(r.occurred_at),
          actor: r.actor,
          action: r.action,
          target: r.target,
          ...(r.reason ? { reason: r.reason } : {}),
          ...(r.ticket_ref ? { ticketRef: r.ticket_ref } : {}),
          dryRun: Boolean(r.dry_run),
          ...(r.details_json ? { details: r.details_json } : {}),
        })),
      };
    },
    iterate: query => base.iterate(query),
  };
}
