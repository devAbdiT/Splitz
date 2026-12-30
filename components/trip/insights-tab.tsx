'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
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
import { auth } from '@/src/lib/firebase';
import { apiFetch } from '@/lib/api';
import { formatMoney } from '@/lib/money';
import { formatDateHeader, getCategoryMeta } from '@/lib/ui-constants';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { SettlementHistoryItem, TripExpense } from './types';

interface InsightsApiResponse {
  currency: string;
  totalSpentCents: number;
  expenseCount: number;
  categoryTotals: { category: string; amountCents: number; percentage: number }[];
  memberTotals: {
    userId: number;
    name: string;
    paidCents: number;
    owedCents: number;
    netCents: number;
  }[];
  dailyTotals: { date: string; amountCents: number }[];
}

interface InsightsTabProps {
  tripId: number;
  tripName: string;
  currency: string;
  expenses: TripExpense[];
  settlementHistory: SettlementHistoryItem[];
}

export function InsightsTab({
  tripId,
  tripName,
  currency,
  expenses,
  settlementHistory,
}: InsightsTabProps) {
  const [exporting, setExporting] = React.useState(false);

  const { data, isLoading } = useQuery<InsightsApiResponse>({
    queryKey: ['trip-insights', tripId],
    queryFn: () => apiFetch<InsightsApiResponse>(`/api/trips/${tripId}/insights`),
    enabled: Number.isFinite(tripId),
  });

  const handleExportPdf = async () => {
    setExporting(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch(`/api/trips/${tripId}/export/pdf`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Export failed');

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${tripName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-summary.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success('PDF exported');
    } catch {
      toast.error('Could not export PDF');
    } finally {
      setExporting(false);
    }
  };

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
        title: s.status === 'settled' ? 'Payment settled' : 'Payment pending',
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

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-56 w-full rounded-[16px]" />
        <Skeleton className="h-56 w-full rounded-[16px]" />
      </div>
    );
  }

  if (!data || data.expenseCount === 0) {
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

  const categoryData = data.categoryTotals.map((c) => ({
    name: c.category,
    cents: c.amountCents,
    value: Number((c.amountCents / 100).toFixed(2)),
    pct: c.percentage,
    color: getCategoryMeta(c.category).color,
    emoji: getCategoryMeta(c.category).emoji,
  }));

  const memberPaidData = data.memberTotals.map((m) => ({
    name: m.name,
    paid: Number((m.paidCents / 100).toFixed(2)),
    cents: m.paidCents,
  }));

  const dailyData = data.dailyTotals.map((d) => ({
    date: formatDateHeader(d.date),
    amount: Number((d.amountCents / 100).toFixed(2)),
  }));

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-[17px] font-bold text-ink">Insights</h2>
          <p className="text-[13px] text-muted">
            Total spent:{' '}
            <span className="tabular-nums font-semibold text-ink">
              {formatMoney(data.totalSpentCents, currency)}
            </span>
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={handleExportPdf} disabled={exporting}>
          <FileDown className="h-4 w-4" />
          <span>{exporting ? 'Exporting...' : 'Export PDF'}</span>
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

      {/* Paid per member */}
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

      {/* Daily spend */}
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
