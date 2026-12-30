'use client';

import * as React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Copy,
  Sparkles,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { formatMoney } from '@/lib/money';
import { getInitials } from '@/lib/ui-constants';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';
import type {
  MemberBalance,
  ProposedSettlement,
  SettlementHistoryItem,
  SettlementPlanMeta,
} from './types';

interface BalancesTabProps {
  currency: string;
  balances: MemberBalance[];
  proposedSettlements: ProposedSettlement[];
  pendingSettlements: SettlementHistoryItem[];
  settlementHistory: SettlementHistoryItem[];
  plan?: SettlementPlanMeta;
  currentUserId?: number;
  currentRole?: string;
  onMarkPaid: (settlement: ProposedSettlement, note?: string) => Promise<void>;
  onConfirmSettlement: (settlementId: number) => Promise<void>;
  onCancelSettlement: (settlementId: number) => Promise<void>;
}

export function BalancesTab({
  currency,
  balances,
  proposedSettlements,
  pendingSettlements,
  settlementHistory,
  plan,
  currentUserId,
  currentRole,
  onMarkPaid,
  onConfirmSettlement,
  onCancelSettlement,
}: BalancesTabProps) {
  const [payingKey, setPayingKey] = React.useState<string | null>(null);
  const [actionId, setActionId] = React.useState<number | null>(null);
  const [noteByKey, setNoteByKey] = React.useState<Record<string, string>>({});
  const [historyFilter, setHistoryFilter] = React.useState<'all' | 'pending' | 'settled'>('all');

  const isAdmin = currentRole === 'admin';

  const maxAbsCents = React.useMemo(() => {
    const maxVal = Math.max(0, ...balances.map((b) => Math.abs(b.netBalanceCents)));
    return maxVal === 0 ? 1 : maxVal;
  }, [balances]);

  const filteredHistory = React.useMemo(() => {
    if (historyFilter === 'all') return settlementHistory;
    return settlementHistory.filter((item) => item.status === historyFilter);
  }, [settlementHistory, historyFilter]);

  const handleCopyPaymentText = async (st: ProposedSettlement) => {
    const fromName = st.fromUser.name || st.fromUser.email.split('@')[0];
    const toName = st.toUser.name || st.toUser.email.split('@')[0];
    const text = `${fromName} owes ${toName} ${formatMoney(st.amountCents, currency)} on Lunch Money`;
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Payment reminder copied');
    } catch {
      toast.error('Could not copy to clipboard');
    }
  };

  const handleMark = async (st: ProposedSettlement) => {
    const key = `${st.fromUser.id}-${st.toUser.id}-${st.amountCents}`;
    setPayingKey(key);
    try {
      await onMarkPaid(st, noteByKey[key]?.trim() || undefined);
      setNoteByKey((prev) => ({ ...prev, [key]: '' }));
    } finally {
      setPayingKey(null);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Real Optimization Engine summary card */}
      {plan && (
        <section className="card-surface p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-brand" />
              <h2 className="text-[15px] font-bold text-ink">Optimization engine</h2>
            </div>
            <Badge variant={plan.strategy === 'optimal' ? 'brand' : 'neutral'}>
              {plan.strategy === 'optimal' ? 'Optimal' : 'Greedy'}
            </Badge>
          </div>
          <div className="grid grid-cols-2 gap-3 pt-1">
            <div>
              <p className="text-[12px] text-muted">Payments needed</p>
              <p className="text-[24px] font-extrabold text-ink tabular-nums">
                {plan.transferCount}
              </p>
            </div>
            <div>
              <p className="text-[12px] text-muted">Payments saved</p>
              <p className="text-[24px] font-extrabold text-owed tabular-nums">
                {plan.savedCount}
              </p>
            </div>
          </div>
          {plan.fallbackReason && (
            <p className="text-[12px] text-muted">
              Used fast greedy strategy ({plan.fallbackReason === 'group_too_large' ? 'large group' : 'time budget'}).
            </p>
          )}
        </section>
      )}

      {/* Centered diverging bar chart per person */}
      <section className="card-surface p-5 flex flex-col gap-4">
        <h2 className="text-[16px] font-bold text-ink">Member balances</h2>
        {balances.length === 0 ? (
          <p className="text-[14px] text-muted">No members yet.</p>
        ) : (
          <div className="flex flex-col gap-3.5">
            {balances.map((b) => {
              const name =
                b.user.id === currentUserId
                  ? 'You'
                  : b.user.name || b.user.email.split('@')[0];
              const pct = Math.min(100, (Math.abs(b.netBalanceCents) / maxAbsCents) * 100);
              const isOwed = b.netBalanceCents > 0;
              const isOwe = b.netBalanceCents < 0;

              return (
                <div key={b.user.id} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar className="h-8 w-8">
                        {b.user.avatarUrl && (
                          <AvatarImage src={b.user.avatarUrl} alt={name} />
                        )}
                        <AvatarFallback className="text-[11px]">
                          {getInitials(b.user.name, b.user.email)}
                        </AvatarFallback>
                      </Avatar>
                      <span className="text-[14px] font-semibold text-ink truncate">
                        {name}
                      </span>
                    </div>
                    <span
                      className={cn(
                        'text-[14px] font-bold tabular-nums shrink-0',
                        isOwed ? 'text-owed' : isOwe ? 'text-owe' : 'text-muted'
                      )}
                    >
                      {isOwed
                        ? `+${formatMoney(b.netBalanceCents, currency)}`
                        : isOwe
                        ? `-${formatMoney(Math.abs(b.netBalanceCents), currency)}`
                        : formatMoney(0, currency)}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 h-2.5 w-full items-center rounded-full bg-surface-muted overflow-hidden">
                    <div className="flex justify-end pr-0.5 h-full">
                      {isOwe && (
                        <div
                          className="h-full rounded-l-full bg-owe transition-all duration-200"
                          style={{ width: `${pct}%` }}
                        />
                      )}
                    </div>
                    <div className="flex justify-start pl-0.5 h-full">
                      {isOwed && (
                        <div
                          className="h-full rounded-r-full bg-owed transition-all duration-200"
                          style={{ width: `${pct}%` }}
                        />
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Pending settlements waiting for confirmation */}
      {pendingSettlements.length > 0 && (
        <section className="card-surface p-5 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-brand" />
            <h2 className="text-[16px] font-bold text-ink">Waiting for confirmation</h2>
          </div>
          <div className="flex flex-col gap-2.5">
            {pendingSettlements.map((item) => {
              const fromName =
                item.fromUser.id === currentUserId
                  ? 'You'
                  : item.fromUser.name || item.fromUser.email.split('@')[0];
              const toName =
                item.toUser.id === currentUserId
                  ? 'You'
                  : item.toUser.name || item.toUser.email.split('@')[0];
              const canConfirm = isAdmin || currentUserId === item.toUser.id;
              const canCancel = isAdmin || currentUserId === item.fromUser.id;

              return (
                <div
                  key={item.id}
                  className="rounded-[14px] border border-brand/30 bg-brand-soft/40 p-3.5 flex flex-col gap-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[14px] font-semibold text-ink truncate">
                        {fromName} paid {toName}
                      </p>
                      {item.note && (
                        <p className="text-[12px] text-muted truncate">{item.note}</p>
                      )}
                    </div>
                    <span className="text-[16px] font-extrabold text-ink tabular-nums shrink-0">
                      {formatMoney(item.amountCents, currency)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {canConfirm && (
                      <Button
                        size="sm"
                        variant="success"
                        className="flex-1"
                        disabled={actionId === item.id}
                        onClick={async () => {
                          setActionId(item.id);
                          try {
                            await onConfirmSettlement(item.id);
                          } finally {
                            setActionId(null);
                          }
                        }}
                      >
                        <CheckCircle2 className="h-4 w-4" /> Confirm received
                      </Button>
                    )}
                    {canCancel && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={actionId === item.id}
                        onClick={async () => {
                          setActionId(item.id);
                          try {
                            await onCancelSettlement(item.id);
                          } finally {
                            setActionId(null);
                          }
                        }}
                      >
                        <X className="h-4 w-4" /> Cancel
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Minimized settle-up plan */}
      <section className="card-surface p-5 flex flex-col gap-3">
        <div>
          <h2 className="text-[16px] font-bold text-ink">Settle up</h2>
          <p className="text-[13px] text-muted">
            {proposedSettlements.length === 0
              ? 'Everyone is squared up.'
              : `Suggested ${proposedSettlements.length} ${
                  proposedSettlements.length === 1 ? 'payment' : 'payments'
                } to settle the whole trip.`}
          </p>
        </div>

        {proposedSettlements.length === 0 ? (
          <div className="flex items-center gap-2.5 rounded-[12px] bg-owed-soft px-4 py-3 text-owed text-[14px] font-semibold">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <span>All settled up!</span>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {proposedSettlements.map((st) => {
              const key = `${st.fromUser.id}-${st.toUser.id}-${st.amountCents}`;
              const fromName =
                st.fromUser.id === currentUserId
                  ? 'You'
                  : st.fromUser.name || st.fromUser.email.split('@')[0];
              const toName =
                st.toUser.id === currentUserId
                  ? 'You'
                  : st.toUser.name || st.toUser.email.split('@')[0];
              const canRecord =
                isAdmin ||
                currentUserId === st.fromUser.id ||
                currentUserId === st.toUser.id;

              return (
                <div
                  key={key}
                  className="rounded-[14px] border border-border bg-surface p-3.5 flex flex-col gap-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[14px] font-semibold text-ink min-w-0">
                      <span className="truncate">{fromName}</span>
                      <ArrowRight className="h-4 w-4 text-muted shrink-0" />
                      <span className="truncate">{toName}</span>
                    </div>
                    <span className="text-[18px] font-extrabold text-ink tabular-nums shrink-0">
                      {formatMoney(st.amountCents, currency)}
                    </span>
                  </div>

                  {canRecord && (
                    <Input
                      value={noteByKey[key] || ''}
                      onChange={(e) =>
                        setNoteByKey((prev) => ({ ...prev, [key]: e.target.value }))
                      }
                      placeholder="Optional note (e.g. Venmo, cash)"
                      className="h-9 text-[13px]"
                      aria-label="Payment note"
                    />
                  )}

                  <div className="flex items-center gap-2">
                    {canRecord && (
                      <Button
                        size="sm"
                        className="flex-1"
                        disabled={payingKey === key}
                        onClick={() => handleMark(st)}
                      >
                        {payingKey === key ? 'Sending...' : 'Mark as paid'}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleCopyPaymentText(st)}
                      aria-label="Copy payment text"
                    >
                      <Copy className="h-4 w-4" />
                      <span>Copy</span>
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Settlement History with status filter */}
      <section className="card-surface p-5 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[16px] font-bold text-ink">Settlement history</h2>
          <div className="flex gap-1 rounded-[10px] bg-surface-muted p-0.5">
            {(['all', 'pending', 'settled'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setHistoryFilter(status)}
                className={cn(
                  'rounded-[8px] px-2.5 h-7 text-[12px] font-semibold capitalize cursor-pointer transition-colors',
                  historyFilter === status
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-muted hover:text-ink'
                )}
              >
                {status}
              </button>
            ))}
          </div>
        </div>

        {filteredHistory.length === 0 ? (
          <p className="text-[14px] text-muted">No matching settlements.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {filteredHistory.map((item) => {
              const fromName =
                item.fromUser.id === currentUserId
                  ? 'You'
                  : item.fromUser.name || item.fromUser.email.split('@')[0];
              const toName =
                item.toUser.id === currentUserId
                  ? 'You'
                  : item.toUser.name || item.toUser.email.split('@')[0];
              return (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="text-[14px] font-medium text-ink truncate">
                      {fromName} paid {toName}
                    </p>
                    <p className="text-[12px] text-muted truncate">
                      {item.note ? `${item.note} • ` : ''}
                      {item.settledAt
                        ? new Date(item.settledAt).toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })
                        : 'Pending confirmation'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge variant={item.status === 'settled' ? 'owed' : 'brand'}>
                      {item.status === 'settled' ? 'Settled' : 'Pending'}
                    </Badge>
                    <span className="text-[14px] font-bold text-ink tabular-nums">
                      {formatMoney(item.amountCents, currency)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
