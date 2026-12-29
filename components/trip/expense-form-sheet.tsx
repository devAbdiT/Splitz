'use client';

import * as React from 'react';
import { Camera, X } from 'lucide-react';
import { toast } from 'sonner';
import { EXPENSE_CATEGORIES } from '@/lib/schemas';
import { formatMoney, splitEvenly, toCents } from '@/lib/money';
import { apiFetch } from '@/lib/api';
import { uploadReceiptImage, validateReceiptFile } from '@/lib/receipt-upload';
import { CURRENCIES, getCategoryMeta, getInitials, toIsoDate } from '@/lib/ui-constants';
import { ResponsiveSheet } from '@/components/ui/responsive-sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';
import type { TripExpense, TripMember } from './types';

export interface ExpenseSubmitPayload {
  description: string;
  amountCents: number;
  currency: string;
  exchangeRate?: number;
  receiptUrl?: string | null;
  date: string;
  category: (typeof EXPENSE_CATEGORIES)[number];
  paidById: number;
  splitType: 'equal' | 'custom' | 'percentage';
  participantIds?: number[];
  splits?: { userId: number; amountCents?: number; percentage?: number }[];
}

interface ExpenseFormSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tripId?: number;
  currency: string;
  members: TripMember[];
  currentUserId?: number;
  editingExpense?: TripExpense | null;
  onSubmitExpense: (payload: ExpenseSubmitPayload, editingId?: number) => Promise<void>;
}

export function ExpenseFormSheet({
  open,
  onOpenChange,
  tripId,
  currency,
  members,
  currentUserId,
  editingExpense,
  onSubmitExpense,
}: ExpenseFormSheetProps) {
  const [amountInput, setAmountInput] = React.useState('');
  const [expenseCurrency, setExpenseCurrency] = React.useState(currency);
  const [exchangeRateInput, setExchangeRateInput] = React.useState('1');
  const [rateFallbackNeeded, setRateFallbackNeeded] = React.useState(false);
  const [description, setDescription] = React.useState('');
  const [category, setCategory] = React.useState<(typeof EXPENSE_CATEGORIES)[number]>('Food');
  const [date, setDate] = React.useState(toIsoDate(new Date()));
  const [paidById, setPaidById] = React.useState<number>(currentUserId || members[0]?.id || 0);
  const [splitType, setSplitType] = React.useState<'equal' | 'custom' | 'percentage'>('equal');
  const [selectedIds, setSelectedIds] = React.useState<number[]>([]);
  const [customAmounts, setCustomAmounts] = React.useState<Record<number, string>>({});
  const [percentages, setPercentages] = React.useState<Record<number, string>>({});
  const [receiptFile, setReceiptFile] = React.useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  // Initialize form whenever opened or switching between Add / Edit
  React.useEffect(() => {
    if (!open) return;

    if (editingExpense) {
      setAmountInput((editingExpense.amountCents / 100).toFixed(2));
      setExpenseCurrency(editingExpense.currency || currency);
      setExchangeRateInput(String(editingExpense.exchangeRate || 1));
      setRateFallbackNeeded(false);
      setReceiptFile(null);
      setReceiptPreview(editingExpense.receiptUrl || null);
      setDescription(editingExpense.description);
      setCategory(
        (EXPENSE_CATEGORIES.includes(editingExpense.category as never)
          ? editingExpense.category
          : 'General') as (typeof EXPENSE_CATEGORIES)[number]
      );
      setDate(editingExpense.date);
      setPaidById(editingExpense.paidBy.id);
      const st = (
        ['equal', 'custom', 'percentage'].includes(editingExpense.splitType)
          ? editingExpense.splitType
          : 'equal'
      ) as 'equal' | 'custom' | 'percentage';
      setSplitType(st);
      setSelectedIds(
        editingExpense.splits.length > 0
          ? editingExpense.splits.map((s) => s.userId)
          : members.map((m) => m.id)
      );
      const nextCustom: Record<number, string> = {};
      const nextPct: Record<number, string> = {};
      for (const s of editingExpense.splits) {
        nextCustom[s.userId] = (s.amountCents / 100).toFixed(2);
        if (s.percentage != null) nextPct[s.userId] = String(s.percentage);
      }
      setCustomAmounts(nextCustom);
      setPercentages(nextPct);
    } else {
      setAmountInput('');
      setExpenseCurrency(currency);
      setExchangeRateInput('1');
      setRateFallbackNeeded(false);
      setDescription('');
      setCategory('Food');
      setDate(toIsoDate(new Date()));
      setPaidById(currentUserId || members[0]?.id || 0);
      setSplitType('equal');
      setSelectedIds(members.map((m) => m.id));
      setCustomAmounts({});
      setPercentages({});
      setReceiptFile(null);
      setReceiptPreview(null);
    }
  }, [open, editingExpense, members, currentUserId, currency]);

  // Fetch cached live exchange rate when expense currency differs from trip base currency.
  React.useEffect(() => {
    if (!open) return;
    if (expenseCurrency.toUpperCase() === currency.toUpperCase()) {
      setExchangeRateInput('1');
      setRateFallbackNeeded(false);
      return;
    }
    let cancelled = false;
    apiFetch<{ rate: number }>(
      `/api/rates?from=${encodeURIComponent(expenseCurrency)}&to=${encodeURIComponent(currency)}`
    )
      .then((res) => {
        if (cancelled) return;
        setExchangeRateInput(String(res.rate));
        setRateFallbackNeeded(false);
      })
      .catch(() => {
        if (cancelled) return;
        setRateFallbackNeeded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [open, expenseCurrency, currency]);

  let totalCents = 0;
  let amountValid = false;
  try {
    if (amountInput.trim()) {
      totalCents = toCents(amountInput);
      amountValid = totalCents > 0;
    }
  } catch {
    amountValid = false;
  }

  const toggleMember = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  // Equal shares preview
  const equalShareMap = React.useMemo(() => {
    const map: Record<number, number> = {};
    if (amountValid && selectedIds.length > 0) {
      const shares = splitEvenly(totalCents, selectedIds.length);
      selectedIds.forEach((id, idx) => {
        map[id] = shares[idx];
      });
    }
    return map;
  }, [amountValid, totalCents, selectedIds]);

  // Custom total remaining
  const customTotalCents = React.useMemo(() => {
    return selectedIds.reduce((sum, id) => {
      const raw = (customAmounts[id] || '').trim();
      if (!raw) return sum;
      try {
        return sum + toCents(raw);
      } catch {
        return sum;
      }
    }, 0);
  }, [selectedIds, customAmounts]);
  const customRemainingCents = totalCents - customTotalCents;

  // Percentage total remaining
  const percentageTotal = React.useMemo(() => {
    return selectedIds.reduce((sum, id) => {
      const num = Number(percentages[id] || 0);
      return Number.isFinite(num) ? sum + num : sum;
    }, 0);
  }, [selectedIds, percentages]);
  const percentageRemaining = 100 - percentageTotal;

  const splitValid =
    selectedIds.length > 0 &&
    (splitType === 'equal' ||
      (splitType === 'custom' && customRemainingCents === 0) ||
      (splitType === 'percentage' && Math.abs(percentageRemaining) <= 0.01));

  const canSave = amountValid && description.trim().length > 0 && paidById > 0 && splitValid && !submitting;

  const handleReceiptChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const err = validateReceiptFile(file);
    if (err) {
      toast.error(err);
      return;
    }
    setReceiptFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setReceiptPreview(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave) return;

    setSubmitting(true);
    try {
      let receiptUrl: string | null | undefined = editingExpense?.receiptUrl ?? null;
      if (receiptFile && tripId) {
        try {
          receiptUrl = await uploadReceiptImage(tripId, receiptFile);
        } catch (err) {
          toast.error(err instanceof Error ? err.message : 'Receipt upload failed');
          return;
        }
      } else if (!receiptPreview) {
        receiptUrl = null;
      }

      const parsedRate = Number(exchangeRateInput);
      const payload: ExpenseSubmitPayload = {
        description: description.trim(),
        amountCents: totalCents,
        currency: expenseCurrency,
        exchangeRate:
          expenseCurrency !== currency && Number.isFinite(parsedRate) && parsedRate > 0
            ? parsedRate
            : undefined,
        receiptUrl,
        date,
        category,
        paidById,
        splitType,
      };

      if (splitType === 'equal') {
        payload.participantIds = selectedIds;
      } else if (splitType === 'custom') {
        payload.splits = selectedIds.map((userId) => ({
          userId,
          amountCents: (customAmounts[userId] || '').trim()
            ? toCents(customAmounts[userId])
            : 0,
        }));
      } else {
        payload.splits = selectedIds.map((userId) => ({
          userId,
          percentage: Number(percentages[userId] || 0),
        }));
      }

      await onSubmitExpense(payload, editingExpense?.id);
      onOpenChange(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title={editingExpense ? 'Edit expense' : 'Add expense'}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4 pt-1">
        {/* Big amount input with currency selector */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2 rounded-[16px] border border-border bg-surface-muted px-4 py-3">
            <select
              value={expenseCurrency}
              onChange={(e) => setExpenseCurrency(e.target.value)}
              aria-label="Expense currency"
              className="rounded-full bg-surface border border-border px-2.5 py-1 text-[13px] font-bold text-ink shrink-0 cursor-pointer"
            >
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code}
                </option>
              ))}
            </select>
            <input
              type="text"
              inputMode="decimal"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="0.00"
              aria-label="Expense amount"
              className="w-full bg-transparent text-[32px] font-extrabold text-ink placeholder:text-muted/50 focus:outline-none tabular-nums"
            />
          </div>
          {expenseCurrency !== currency && (
            <div className="flex items-center justify-between gap-2 text-[12px] text-muted px-1">
              <span>
                {rateFallbackNeeded
                  ? 'Live rate unavailable — enter manually:'
                  : `1 ${expenseCurrency} = ${exchangeRateInput} ${currency}`}
              </span>
              <Input
                type="number"
                step="0.0001"
                value={exchangeRateInput}
                onChange={(e) => setExchangeRateInput(e.target.value)}
                className="h-8 w-24 text-right text-[12px] tabular-nums"
                aria-label="Exchange rate"
              />
            </div>
          )}
        </div>

        {/* Description & Date */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2 flex flex-col gap-1.5">
            <Label htmlFor="exp-desc">What was it for?</Label>
            <Input
              id="exp-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Dinner, Uber, groceries..."
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="exp-date">Date</Label>
            <Input
              id="exp-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
        </div>

        {/* Category chips */}
        <div className="flex flex-col gap-1.5">
          <Label>Category</Label>
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {EXPENSE_CATEGORIES.map((cat) => {
              const meta = getCategoryMeta(cat);
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={cn(
                    'inline-flex shrink-0 items-center gap-1 rounded-full px-3 min-h-[38px] text-[13px] font-medium border cursor-pointer transition-colors',
                    active
                      ? 'bg-brand text-brand-ink border-brand'
                      : 'bg-surface text-ink border-border hover:bg-surface-muted'
                  )}
                >
                  <span aria-hidden="true">{meta.emoji}</span>
                  <span>{cat}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Paid by row */}
        <div className="flex flex-col gap-1.5">
          <Label>Paid by</Label>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {members.map((m) => {
              const active = paidById === m.id;
              const label =
                m.id === currentUserId ? 'You' : (m.name || m.email.split('@')[0]);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPaidById(m.id)}
                  className={cn(
                    'inline-flex shrink-0 items-center gap-2 rounded-full pl-1.5 pr-3 py-1 min-h-[40px] text-[13px] font-semibold border cursor-pointer transition-colors',
                    active
                      ? 'bg-brand text-brand-ink border-brand'
                      : 'bg-surface text-ink border-border hover:bg-surface-muted'
                  )}
                >
                  <Avatar className="h-6 w-6">
                    {m.avatarUrl && <AvatarImage src={m.avatarUrl} alt={label} />}
                    <AvatarFallback className="text-[10px]">
                      {getInitials(m.name, m.email)}
                    </AvatarFallback>
                  </Avatar>
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Split type segmented control */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <Label>Split between</Label>
            <div className="flex items-center gap-2 text-[12px] font-semibold">
              <button
                type="button"
                onClick={() => setSelectedIds(members.map((m) => m.id))}
                className="text-brand hover:underline"
              >
                All
              </button>
              <span className="text-border">•</span>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="text-muted hover:underline"
              >
                None
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 rounded-[12px] bg-surface-muted p-1">
            {(
              [
                { id: 'equal', label: 'Equal' },
                { id: 'custom', label: 'Amounts' },
                { id: 'percentage', label: 'Percent' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSplitType(opt.id)}
                className={cn(
                  'h-9 rounded-[9px] text-[13px] font-semibold transition-colors cursor-pointer',
                  splitType === opt.id
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-muted hover:text-ink'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Checklist + per-person input */}
          <div className="flex flex-col gap-1.5">
            {members.map((m) => {
              const checked = selectedIds.includes(m.id);
              const label =
                m.id === currentUserId ? 'You' : (m.name || m.email.split('@')[0]);
              return (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-3 rounded-[12px] border border-border bg-surface px-3 py-2 min-h-[48px]"
                >
                  <label className="flex items-center gap-2.5 flex-1 min-w-0 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleMember(m.id)}
                      className="h-4 w-4 accent-[var(--brand)] rounded"
                    />
                    <span className="text-[14px] font-medium text-ink truncate">
                      {label}
                    </span>
                  </label>

                  {checked && splitType === 'equal' && (
                    <span className="text-[14px] font-semibold text-muted tabular-nums">
                      {formatMoney(equalShareMap[m.id] || 0, currency)}
                    </span>
                  )}

                  {checked && splitType === 'custom' && (
                    <Input
                      type="text"
                      inputMode="decimal"
                      placeholder="0.00"
                      value={customAmounts[m.id] || ''}
                      onChange={(e) =>
                        setCustomAmounts((prev) => ({ ...prev, [m.id]: e.target.value }))
                      }
                      className="h-9 w-24 text-right tabular-nums"
                      aria-label={`Amount for ${label}`}
                    />
                  )}

                  {checked && splitType === 'percentage' && (
                    <div className="flex items-center gap-1">
                      <Input
                        type="number"
                        inputMode="decimal"
                        placeholder="0"
                        value={percentages[m.id] || ''}
                        onChange={(e) =>
                          setPercentages((prev) => ({ ...prev, [m.id]: e.target.value }))
                        }
                        className="h-9 w-20 text-right tabular-nums"
                        aria-label={`Percentage for ${label}`}
                      />
                      <span className="text-[13px] text-muted">%</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Live remaining indicator */}
          {amountValid && splitType === 'custom' && (
            <p
              className={cn(
                'text-[13px] font-semibold tabular-nums text-right',
                customRemainingCents === 0 ? 'text-owed' : 'text-owe'
              )}
            >
              {customRemainingCents === 0
                ? 'Total matches ✓'
                : `Remaining ${formatMoney(customRemainingCents, currency)}`}
            </p>
          )}
          {amountValid && splitType === 'percentage' && (
            <p
              className={cn(
                'text-[13px] font-semibold tabular-nums text-right',
                Math.abs(percentageRemaining) <= 0.01 ? 'text-owed' : 'text-owe'
              )}
            >
              {Math.abs(percentageRemaining) <= 0.01
                ? 'Total 100% ✓'
                : `Remaining ${percentageRemaining.toFixed(1)}%`}
            </p>
          )}
        </div>

        {/* Receipt preview (UI ready; server upload wired in Phase 5) */}
        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-2 rounded-[12px] border border-border bg-surface px-3.5 h-10 text-[13px] font-semibold text-ink cursor-pointer hover:bg-surface-muted transition-colors">
            <Camera className="h-4 w-4 text-muted" />
            <span>{receiptPreview ? 'Change receipt' : 'Add receipt'}</span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleReceiptChange}
              className="sr-only"
            />
          </label>
          {receiptPreview && (
            <div className="relative h-10 w-10 rounded-[8px] overflow-hidden border border-border">
              <img src={receiptPreview} alt="Receipt preview" className="h-full w-full object-cover" />
              <button
                type="button"
                aria-label="Remove receipt"
                onClick={() => setReceiptPreview(null)}
                className="absolute -top-1 -right-1 rounded-full bg-ink text-bg p-0.5"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}
        </div>

        <Button type="submit" size="lg" disabled={!canSave} className="w-full mt-1">
          {submitting
            ? 'Saving...'
            : editingExpense
            ? 'Save changes'
            : 'Save expense'}
        </Button>
      </form>
    </ResponsiveSheet>
  );
}
