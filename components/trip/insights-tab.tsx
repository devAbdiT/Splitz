'use client';

import * as React from 'react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  AreaChart,
  Area,
  CartesianGrid,
} from 'recharts';
import { FileDown } from 'lucide-react';
import { toast } from 'sonner';
import { formatMoney } from '@/lib/money';
import { formatDateHeader, getCategoryMeta } from '@/lib/ui-constants';
import { Button } from '@/components/ui/button';
import type { MemberBalance, SettlementHistoryItem, TripExpense } from './types';

interface InsightsTabProps {
  currency: string;
  expenses: TripExpense[];
  balances: MemberBalance[];
  settlementHistory: SettlementHistoryItem[];
}

export function InsightsTab({
  currency,
  expenses,
  balances,
  settlementHistory,
}: InsightsTabProps) {
  const totalSpentCents = React.useMemo(
    () => expenses.reduce((sum, e) => sum + e.amountCents, 0),
    [expenses]
  );

  // Spend by category (donut chart)
  const categoryData = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const ex of expenses) {
      const cat = ex.category || 'General';
      map.set(cat, (map.get(cat) || 0) + ex.amountCents);
    }
    return Array.from(map.entries())
      .map(([name, cents]) => ({
        name,
        cents,
        value: Number((cents / 100).toFixed(2)),
        pct: totalSpentCents > 0 ? Math.round((cents / totalSpentCents) * 100) : 0,
        color: getCategoryMeta(name).color,
        emoji: getCategoryMeta(name).emoji,
      }))
      .sort((a, b) => b.cents - a.cents);
  }, [expenses, totalSpentCents]);

  // Total paid per member (horizontal bar chart)
  const memberPaidData = React.useMemo(() => {
    return balances
      .map((b) => ({
        name: b.user.name || b.user.email.split('@')[0],
        paid: Number((b.totalPaidCents / 100).toFixed(2)),
        cents: b.totalPaidCents,
      }))
      .sort((a, b) => b.cents - a.cents);
  }, [balances]);

  // Spend per day timeline (area chart)
  const dailyData = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const ex of expenses) {
      map.set(ex.date, (map.get(ex.date) || 0) + ex.amountCents);
    }
    return Array.from(map.entries())
      .sort((a, b) => (a[0] < b[0] ? -1 : 1))
      .map(([date, cents]) => ({
        date: formatDateHeader(date),
        amount: Number((cents / 100).toFixed(2)),
      }));
  }, [expenses]);

  // Chronological activity feed from real expenses + settlements
  const activityFeed = React.useMemo(() => {
    const items = [
      ...expenses.map((e) => ({
        id: `exp-${e.id}`,
        title: e.description,
        subtitle: `${e.paidBy.name || e.paidBy.email.split('@')[0]} paid`,
        amountCents: e.amountCents,
        timestamp: e.createdAt,
        kind: 'expense' as const,
      })),
      ...settlementHistory.map((s) => ({
        id: `set-${s.id}`,
        title: 'Payment settled',
        subtitle: `${s.fromUser.name || 'Member'} paid ${s.toUser.name || 'Member'}`,
        amountCents: s.amountCents,
        timestamp: s.settledAt || new Date().toISOString(),
        kind: 'settlement' as const,
      })),
    ];
    return items.sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }, [expenses, settlementHistory]);

  if (expenses.length === 0) {
    return (
      <div className="card-surface p-10 flex flex-col items-center text-center gap-2">
        <span className="text-[36px]" aria-hidden="true">📊</span>
        <h3 className="text-[17px] font-bold text-ink">No insights yet</h3>
        <p className="text-[14px] text-muted max-w-xs">
          Add a few expenses to see spending by category, member contributions, and trends.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Header action */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-[17px] font-bold text-ink">Insights</h2>
          <p className="text-[13px] text-muted">
            Total spent: <span className="tabular-nums font-semibold text-ink">{formatMoney(totalSpentCents, currency)}</span>
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => toast.info('PDF export is coming in Phase 6.')}
        >
          <FileDown className="h-4 w-4" />
          <span>Export PDF</span>
        </Button>
      </div>

      {/* Category Donut */}
      <section className="card-surface p-5 flex flex-col gap-4">
        <h3 className="text-[15px] font-bold text-ink">Spend by category</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={categoryData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={52}
                  outerRadius={80}
                  paddingAngle={2}
                >
                  {categoryData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value) => formatMoney(Math.round(Number(value) * 100), currency)}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul className="flex flex-col gap-2">
            {categoryData.map((item) => (
              <li key={item.name} className="flex items-center justify-between gap-2 text-[14px]">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="truncate text-ink">
                    {item.emoji} {item.name}
                  </span>
                </div>
                <span className="tabular-nums font-semibold text-ink shrink-0">
                  {item.pct}%
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Paid per member horizontal bar */}
      <section className="card-surface p-5 flex flex-col gap-3">
        <h3 className="text-[15px] font-bold text-ink">Paid per member</h3>
        <div className="h-52 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={memberPaidData}
              layout="vertical"
              margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
            >
              <XAxis type="number" hide />
              <YAxis
                type="category"
                dataKey="name"
                width={90}
                tick={{ fontSize: 13, fill: 'var(--ink)' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                formatter={(value) => formatMoney(Math.round(Number(value) * 100), currency)}
              />
              <Bar dataKey="paid" fill="var(--brand)" radius={[0, 8, 8, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Daily spend area chart */}
      {dailyData.length > 0 && (
        <section className="card-surface p-5 flex flex-col gap-3">
          <h3 className="text-[15px] font-bold text-ink">Spend timeline</h3>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailyData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 12, fill: 'var(--muted)' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 12, fill: 'var(--muted)' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value) => formatMoney(Math.round(Number(value) * 100), currency)}
                />
                <Area
                  type="monotone"
                  dataKey="amount"
                  stroke="var(--brand)"
                  strokeWidth={2}
                  fill="var(--brand-soft)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* Activity feed */}
      <section className="card-surface p-5 flex flex-col gap-3">
        <h3 className="text-[15px] font-bold text-ink">Recent activity</h3>
        <ul className="flex flex-col divide-y divide-border">
          {activityFeed.slice(0, 15).map((item) => (
            <li
              key={item.id}
              className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
            >
              <div className="min-w-0">
                <p className="text-[14px] font-medium text-ink truncate">{item.title}</p>
                <p className="text-[12px] text-muted truncate">{item.subtitle}</p>
              </div>
              <span
                className={
                  item.kind === 'settlement'
                    ? 'text-[14px] font-bold text-owed tabular-nums shrink-0'
                    : 'text-[14px] font-bold text-ink tabular-nums shrink-0'
                }
              >
                {formatMoney(item.amountCents, currency)}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
