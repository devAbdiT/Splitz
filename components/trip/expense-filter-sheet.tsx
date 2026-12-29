'use client';

import * as React from 'react';
import { EXPENSE_CATEGORIES } from '@/lib/schemas';
import { getCategoryMeta } from '@/lib/ui-constants';
import { ResponsiveSheet } from '@/components/ui/responsive-sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import type { TripMember } from './types';

export interface ExpenseFilters {
  category: string;
  paidById: string;
  startDate: string;
  endDate: string;
}

interface ExpenseFilterSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filters: ExpenseFilters;
  members: TripMember[];
  onApply: (filters: ExpenseFilters) => void;
}

export function ExpenseFilterSheet({
  open,
  onOpenChange,
  filters,
  members,
  onApply,
}: ExpenseFilterSheetProps) {
  const [draft, setDraft] = React.useState<ExpenseFilters>(filters);

  React.useEffect(() => {
    if (open) setDraft(filters);
  }, [open, filters]);

  const reset = () => {
    const empty = { category: '', paidById: '', startDate: '', endDate: '' };
    setDraft(empty);
    onApply(empty);
    onOpenChange(false);
  };

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Filter expenses"
      description="Narrow the list by category, payer, or date range."
    >
      <div className="flex flex-col gap-4 pt-1">
        <div className="flex flex-col gap-2">
          <Label>Category</Label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setDraft((d) => ({ ...d, category: '' }))}
              className={cn(
                'rounded-full px-3 min-h-[36px] text-[13px] font-medium border cursor-pointer',
                draft.category === ''
                  ? 'bg-brand text-brand-ink border-brand'
                  : 'bg-surface text-ink border-border'
              )}
            >
              All
            </button>
            {EXPENSE_CATEGORIES.map((cat) => {
              const meta = getCategoryMeta(cat);
              const active = draft.category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, category: active ? '' : cat }))}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full px-3 min-h-[36px] text-[13px] font-medium border cursor-pointer',
                    active
                      ? 'bg-brand text-brand-ink border-brand'
                      : 'bg-surface text-ink border-border'
                  )}
                >
                  <span aria-hidden="true">{meta.emoji}</span>
                  <span>{cat}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="filter-member">Paid by</Label>
          <select
            id="filter-member"
            value={draft.paidById}
            onChange={(e) => setDraft((d) => ({ ...d, paidById: e.target.value }))}
            className="h-11 rounded-[12px] border border-border bg-surface px-3 text-[15px] text-ink"
          >
            <option value="">Anyone</option>
            {members.map((m) => (
              <option key={m.id} value={String(m.id)}>
                {m.name || m.email.split('@')[0]}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="filter-start">From</Label>
            <Input
              id="filter-start"
              type="date"
              value={draft.startDate}
              onChange={(e) => setDraft((d) => ({ ...d, startDate: e.target.value }))}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="filter-end">To</Label>
            <Input
              id="filter-end"
              type="date"
              value={draft.endDate}
              onChange={(e) => setDraft((d) => ({ ...d, endDate: e.target.value }))}
            />
          </div>
        </div>

        <div className="flex gap-2.5 pt-2">
          <Button type="button" variant="outline" className="flex-1" onClick={reset}>
            Clear all
          </Button>
          <Button
            type="button"
            className="flex-1"
            onClick={() => {
              onApply(draft);
              onOpenChange(false);
            }}
          >
            Apply filters
          </Button>
        </div>
      </div>
    </ResponsiveSheet>
  );
}
