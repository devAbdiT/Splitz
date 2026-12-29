'use client';

import * as React from 'react';
import { Search, SlidersHorizontal, Plus } from 'lucide-react';
import { formatDateHeader } from '@/lib/ui-constants';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { MoneyNumber } from '@/components/ui/money-number';
import { ExpenseRow } from './expense-row';
import { ExpenseFilterSheet, type ExpenseFilters } from './expense-filter-sheet';
import { ExpenseDetailSheet } from './expense-detail-sheet';
import type { TripExpense, TripMember } from './types';

interface ExpensesTabProps {
  tripId: number;
  currency: string;
  expenses: TripExpense[];
  members: TripMember[];
  currentUserId?: number;
  myBalanceCents: number;
  myTotalShareCents: number;
  onAddExpense: () => void;
  onEditExpense: (expense: TripExpense) => void;
  onDeleteExpense: (expense: TripExpense) => void;
}

export function ExpensesTab({
  tripId,
  currency,
  expenses,
  members,
  currentUserId,
  myBalanceCents,
  myTotalShareCents,
  onAddExpense,
  onEditExpense,
  onDeleteExpense,
}: ExpensesTabProps) {
  const [search, setSearch] = React.useState('');
  const [filterOpen, setFilterOpen] = React.useState(false);
  const [detailExpense, setDetailExpense] = React.useState<TripExpense | null>(null);
  const [filters, setFilters] = React.useState<ExpenseFilters>({
    category: '',
    paidById: '',
    startDate: '',
    endDate: '',
  });

  const activeFilterCount = Object.values(filters).filter(Boolean).length;

  const totalSpentCents = React.useMemo(
    () => expenses.reduce((sum, e) => sum + e.amountCents, 0),
    [expenses]
  );

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses.filter((e) => {
      if (q && !e.description.toLowerCase().includes(q) && !(e.category || '').toLowerCase().includes(q)) {
        return false;
      }
      if (filters.category && e.category !== filters.category) return false;
      if (filters.paidById && String(e.paidBy.id) !== filters.paidById) return false;
      if (filters.startDate && e.date < filters.startDate) return false;
      if (filters.endDate && e.date > filters.endDate) return false;
      return true;
    });
  }, [expenses, search, filters]);

  // Group filtered expenses by YYYY-MM-DD date header
  const grouped = React.useMemo(() => {
    const map = new Map<string, TripExpense[]>();
    for (const ex of filtered) {
      const list = map.get(ex.date) || [];
      list.push(ex);
      map.set(ex.date, list);
    }
    return Array.from(map.entries()).sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [filtered]);

  return (
    <div className="flex flex-col gap-5">
      {/* Summary card */}
      <section className="card-surface p-5 flex flex-col gap-3">
        <div>
          <p className="text-[13px] font-medium text-muted">Your balance</p>
          <MoneyNumber
            cents={myBalanceCents}
            currency={currency}
            showSign={myBalanceCents > 0}
            className={
              myBalanceCents > 0
                ? 'text-[34px] font-extrabold leading-tight text-owed'
                : myBalanceCents < 0
                ? 'text-[34px] font-extrabold leading-tight text-owe'
                : 'text-[34px] font-extrabold leading-tight text-ink'
            }
          />
          <p className="text-[13px] text-muted mt-0.5">
            {myBalanceCents > 0
              ? 'You get back overall'
              : myBalanceCents < 0
              ? 'You owe overall'
              : 'All settled up'}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 pt-3 border-t border-border">
          <div>
            <p className="text-[12px] text-muted">Total spent</p>
            <MoneyNumber
              cents={totalSpentCents}
              currency={currency}
              className="text-[17px] font-bold text-ink"
            />
          </div>
          <div>
            <p className="text-[12px] text-muted">Your share</p>
            <MoneyNumber
              cents={myTotalShareCents}
              currency={currency}
              className="text-[17px] font-bold text-ink"
            />
          </div>
        </div>
      </section>

      {/* Search + filter trigger */}
      <div className="flex items-center gap-2.5">
        <div className="relative flex-1 min-w-0">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search expenses..."
            className="pl-9"
            aria-label="Search expenses"
          />
        </div>
        <Button
          type="button"
          variant={activeFilterCount > 0 ? 'default' : 'outline'}
          onClick={() => setFilterOpen(true)}
          aria-label="Filter expenses"
        >
          <SlidersHorizontal className="h-4 w-4" />
          {activeFilterCount > 0 && (
            <Badge variant="neutral" className="bg-white/20 text-white px-1.5 py-0.5">
              {activeFilterCount}
            </Badge>
          )}
        </Button>
      </div>

      {/* Date-grouped list */}
      {grouped.length === 0 ? (
        <div className="card-surface p-10 flex flex-col items-center text-center gap-3">
          <span className="text-[36px]" aria-hidden="true">
            🧾
          </span>
          <h3 className="text-[17px] font-bold text-ink">
            {expenses.length === 0 ? 'No expenses yet' : 'No matching expenses'}
          </h3>
          <p className="text-[14px] text-muted max-w-xs">
            {expenses.length === 0
              ? 'Add the first bill and we’ll keep track of who owes what.'
              : 'Try adjusting your search or clearing filters.'}
          </p>
          {expenses.length === 0 && (
            <Button onClick={onAddExpense} className="mt-1">
              <Plus className="h-4 w-4" /> Add expense
            </Button>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {grouped.map(([dateStr, dayExpenses]) => (
            <section key={dateStr} className="flex flex-col gap-2">
              <h3 className="text-[13px] font-semibold text-muted px-1">
                {formatDateHeader(dateStr)}
              </h3>
              <div className="flex flex-col gap-2">
                {dayExpenses.map((ex) => (
                  <ExpenseRow
                    key={ex.id}
                    expense={ex}
                    currency={currency}
                    currentUserId={currentUserId}
                    onTap={setDetailExpense}
                    onEdit={onEditExpense}
                    onDelete={onDeleteExpense}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      <ExpenseFilterSheet
        open={filterOpen}
        onOpenChange={setFilterOpen}
        filters={filters}
        members={members}
        onApply={setFilters}
      />

      <ExpenseDetailSheet
        tripId={tripId}
        expense={detailExpense}
        currency={currency}
        open={Boolean(detailExpense)}
        onOpenChange={(open) => !open && setDetailExpense(null)}
        onEdit={onEditExpense}
        onDelete={onDeleteExpense}
      />
    </div>
  );
}
