'use client';

import * as React from 'react';
import { ArrowRight, CheckCircle2, Copy } from 'lucide-react';
import { toast } from 'sonner';
import { formatMoney } from '@/lib/money';
import { getInitials } from '@/lib/ui-constants';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';
import type {
  MemberBalance,
  ProposedSettlement,
  SettlementHistoryItem,
} from './types';

interface BalancesTabProps {
  currency: string;
  balances: MemberBalance[];
  proposedSettlements: ProposedSettlement[];
  settlementHistory: SettlementHistoryItem[];
  currentUserId?: number;
  currentRole?: string;
  onMarkPaid: (settlement: ProposedSettlement) => Promise<void>;
}

export function BalancesTab({
  currency,
  balances,
  proposedSettlements,
  settlementHistory,
  currentUserId,
  currentRole,
  onMarkPaid,
}: BalancesTabProps) {
  const [payingKey, setPayingKey] = React.useState<string | null>(null);

  const maxAbsCents = React.useMemo(() => {
    const maxVal = Math.max(0, ...balances.map((b) => Math.abs(b.netBalanceCents)));
    return maxVal === 0 ? 1 : maxVal;
  }, [balances]);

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
      await onMarkPaid(st);
    } finally {
      setPayingKey(null);
    }
  };

  return (
    <div className="flex flex-col gap-5">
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

                  {/* Centered diverging bar */}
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

      {/* Minimized settle-up plan */}
      <section className="card-surface p-5 flex flex-col gap-3">
        <div>
          <h2 className="text-[16px] font-bold text-ink">Settle up</h2>
          <p className="text-[13px] text-muted">
            {proposedSettlements.length === 0
              ? 'Everyone is squared up.'
              : `Minimum ${proposedSettlements.length} ${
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
                currentRole === 'admin' ||
                currentUserId === st.fromUser.id ||
                currentUserId === st.toUser.id;

              return (
                <div
                  key={key}
                  className="rounded-[14px] border border-border bg-surface p-3.5 flex flex-col gap-3"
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

                  <div className="flex items-center gap-2">
                    {canRecord && (
                      <Button
                        size="sm"
                        className="flex-1"
                        disabled={payingKey === key}
                        onClick={() => handleMark(st)}
                      >
                        {payingKey === key ? 'Recording...' : 'Mark as paid'}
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

      {/* Settlement History */}
      <section className="card-surface p-5 flex flex-col gap-3">
        <h2 className="text-[16px] font-bold text-ink">Settlement history</h2>
        {settlementHistory.length === 0 ? (
          <p className="text-[14px] text-muted">No payments recorded yet.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {settlementHistory.map((item) => {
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
                    <p className="text-[12px] text-muted">
                      {item.settledAt
                        ? new Date(item.settledAt).toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })
                        : 'Recorded'}
                    </p>
                  </div>
                  <span className="text-[14px] font-bold text-owed tabular-nums shrink-0">
                    {formatMoney(item.amountCents, currency)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
