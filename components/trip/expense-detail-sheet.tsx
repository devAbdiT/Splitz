'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Pencil, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatMoney } from '@/lib/money';
import { formatDateHeader, getCategoryMeta } from '@/lib/ui-constants';
import { ResponsiveSheet } from '@/components/ui/responsive-sheet';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import type { TripExpense } from './types';

interface AuditRow {
  id: number;
  changeType: string;
  at: string;
  changedByName: string | null;
  changedByEmail: string;
}

interface ExpenseDetailResponse {
  expense: { id: number };
  splits: {
    userId: number;
    amountCents: number;
    percentage: number | null;
    userName: string | null;
    userEmail: string;
  }[];
  audits: AuditRow[];
}

interface ExpenseDetailSheetProps {
  tripId: number;
  expense: TripExpense | null;
  currency: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: (expense: TripExpense) => void;
  onDelete: (expense: TripExpense) => void;
}

export function ExpenseDetailSheet({
  tripId,
  expense,
  currency,
  open,
  onOpenChange,
  onEdit,
  onDelete,
}: ExpenseDetailSheetProps) {
  const { data, isLoading } = useQuery<ExpenseDetailResponse>({
    queryKey: ['expense-detail', tripId, expense?.id],
    queryFn: () =>
      apiFetch<ExpenseDetailResponse>(`/api/trips/${tripId}/expenses/${expense!.id}`),
    enabled: open && Boolean(expense),
  });

  if (!expense) return null;
  const meta = getCategoryMeta(expense.category);

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title={expense.description}
      description={`${formatDateHeader(expense.date)} • ${expense.category || 'General'}`}
    >
      <div className="flex flex-col gap-4 pt-1">
        {/* Hero amount */}
        <div className="rounded-[16px] bg-surface-muted p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="text-[28px]" aria-hidden="true">
              {meta.emoji}
            </span>
            <div>
              <p className="text-[13px] text-muted">
                Paid by {expense.paidBy.name || expense.paidBy.email.split('@')[0]}
              </p>
              <Badge variant="brand" className="mt-1 capitalize">
                {expense.splitType} split
              </Badge>
            </div>
          </div>
          <p className="text-[26px] font-extrabold text-ink tabular-nums">
            {formatMoney(expense.amountCents, currency)}
          </p>
        </div>

        {/* Split breakdown */}
        <div>
          <h3 className="text-[14px] font-semibold text-ink mb-2">Split breakdown</h3>
          {isLoading ? (
            <Skeleton className="h-20 w-full" />
          ) : (
            <div className="flex flex-col gap-2">
              {(data?.splits || expense.splits).map((split) => (
                <div
                  key={split.userId}
                  className="flex items-center justify-between text-[14px] py-1.5"
                >
                  <span className="text-ink">
                    {split.userName || split.userEmail.split('@')[0]}
                    {split.percentage != null && (
                      <span className="text-muted text-[12px] ml-1.5">
                        ({split.percentage}%)
                      </span>
                    )}
                  </span>
                  <span className="font-semibold text-ink tabular-nums">
                    {formatMoney(split.amountCents, currency)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Audit history */}
        {data?.audits && data.audits.length > 0 && (
          <>
            <Separator />
            <div>
              <h3 className="text-[14px] font-semibold text-ink mb-2">History</h3>
              <ul className="flex flex-col gap-1.5">
                {data.audits.map((a) => (
                  <li key={a.id} className="text-[13px] text-muted">
                    <span className="font-medium text-ink capitalize">{a.changeType}d</span> by{' '}
                    {a.changedByName || a.changedByEmail.split('@')[0]} •{' '}
                    {new Date(a.at).toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}

        {/* Actions */}
        <div className="flex gap-2.5 pt-2">
          <Button
            type="button"
            variant="outline"
            className="flex-1"
            onClick={() => {
              onOpenChange(false);
              onEdit(expense);
            }}
          >
            <Pencil className="h-4 w-4" /> Edit
          </Button>
          <Button
            type="button"
            variant="destructive"
            className="flex-1"
            onClick={() => {
              onOpenChange(false);
              onDelete(expense);
            }}
          >
            <Trash2 className="h-4 w-4" /> Delete
          </Button>
        </div>
      </div>
    </ResponsiveSheet>
  );
}
