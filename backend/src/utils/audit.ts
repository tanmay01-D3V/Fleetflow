import crypto from 'node:crypto';
import { store } from '../store/memoryStore.js';
import type { AuditLog } from '../types/domain.js';

export function recordAudit(
  userId: string | null,
  action: string,
  entity: string,
  entityId: string | null,
  details: Record<string, unknown> | null = null
): AuditLog {
  const entry: AuditLog = {
    id: crypto.randomUUID(),
    userId,
    action,
    entity,
    entityId,
    details,
    ts: new Date().toISOString(),
  };
  store.auditLogs.unshift(entry);
  return entry;
}
