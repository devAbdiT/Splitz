import { formatMoney } from './money';

export interface AuditEntryInput {
  id: number;
  changeType: string;
  at: Date | string | null;
  changedByName: string | null;
  changedByEmail: string;
  beforeData: unknown;
  afterData: unknown;
}

function getRelativeTime(input: Date | string | null): string {
  if (!input) return '';
  const date = typeof input === 'string' ? new Date(input) : input;
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));

  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;

  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/**
 * Turn an audit log record into a friendly human-readable sentence, e.g.:
 * "Sam changed the amount from $40.00 to $45.00"
 */
export function formatAuditSummary(entry: AuditEntryInput): {
  id: number;
  changeType: string;
  actor: string;
  message: string;
  relativeTime: string;
  at: string;
} {
  const actor = entry.changedByName || entry.changedByEmail.split('@')[0] || 'Someone';
  const before = (entry.beforeData || {}) as Record<string, unknown>;
  const after = (entry.afterData || {}) as Record<string, unknown>;
  const currency = String(after.currency || before.currency || 'USD');

  let message = `${actor} updated this expense`;

  if (entry.changeType === 'create') {
    const amt = typeof after.amountCents === 'number' ? formatMoney(after.amountCents, currency) : '';
    message = amt ? `${actor} added this expense (${amt})` : `${actor} added this expense`;
  } else if (entry.changeType === 'delete') {
    message = `${actor} deleted this expense`;
  } else if (entry.changeType === 'update') {
    const changes: string[] = [];

    if (
      typeof before.amountCents === 'number' &&
      typeof after.amountCents === 'number' &&
      before.amountCents !== after.amountCents
    ) {
      changes.push(
        `the amount from ${formatMoney(before.amountCents, currency)} to ${formatMoney(after.amountCents, currency)}`
      );
    }

    if (
      typeof before.description === 'string' &&
      typeof after.description === 'string' &&
      before.description !== after.description
    ) {
      changes.push(`the description from "${before.description}" to "${after.description}"`);
    }

    if (
      typeof before.category === 'string' &&
      typeof after.category === 'string' &&
      before.category !== after.category
    ) {
      changes.push(`the category to ${after.category}`);
    }

    if (
      typeof before.date === 'string' &&
      typeof after.date === 'string' &&
      before.date !== after.date
    ) {
      changes.push(`the date to ${after.date}`);
    }

    if (before.splitType !== after.splitType && after.splitType) {
      changes.push(`the split method to ${String(after.splitType)}`);
    }

    if (changes.length > 0) {
      message = `${actor} changed ${changes.join(', ')}`;
    }
  }

  return {
    id: entry.id,
    changeType: entry.changeType,
    actor,
    message,
    relativeTime: getRelativeTime(entry.at),
    at: entry.at ? new Date(entry.at).toISOString() : new Date().toISOString(),
  };
}
