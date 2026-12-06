import type { Knex } from 'knex';
import type { AuditEntry } from '@belayline/backstage-plugin-gcp-core-common';
import {
  createDatabaseAuditLog,
  type AuditLog,
} from '@belayline/backstage-plugin-gcp-core-node';
import { LOOKER_TABLES } from './migrations';

/**
 * The suite's append-only audit log on `looker_audit_log`, which also fills the `group_id` column from
 * `details.groupId` so the audit tab can filter by group (spec §4.4, ADR 0003). Append, list and iterate only: no
 * update or delete path exists.
 *
 * @public
 */
export function createLookerAuditLog(knex: Knex): AuditLog {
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
    list: query => base.list(query),
    iterate: query => base.iterate(query),
  };
}
