'use client';

import * as React from 'react';
import { motion, type PanInfo } from 'motion/react';
import { MoreVertical, Pencil, Trash2 } from 'lucide-react';
import { formatMoney } from '@/lib/money';
import { getCategoryMeta } from '@/lib/ui-constants';
import { cn } from '@/lib/utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { TripExpense } from './types';

interface ExpenseRowProps {
  expense: TripExpense;
  currency: string;
  currentUserId?: number;
  onTap: (expense: TripExpense) => void;
  onEdit: (expense: TripExpense) => void;
  onDelete: (expense: TripExpense) => void;
}

export function ExpenseRow({
  expense,
  currency,
  currentUserId,
  onTap,
  onEdit,
  onDelete,
}: ExpenseRowProps) {
  const meta = getCategoryMeta(expense.category);
  const paidByYou = currentUserId !== undefined && expense.paidBy.id === currentUserId;
  const payerName = paidByYou
    ? 'you'
    : expense.paidBy.name || expense.paidBy.email.split('@')[0];

  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.x < -90) {
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(20);
      }
      onDelete(expense);
    } else if (info.offset.x > 90) {
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(15);
      }
      onEdit(expense);
    }
  };

  let shareLabel = 'not involved';
  let shareClass = 'text-muted';
  if (expense.involved) {
    if (expense.myNetCents > 0) {
      shareLabel = `you lent +${formatMoney(expense.myNetCents, currency)}`;
      shareClass = 'text-owed';
    } else if (expense.myNetCents < 0) {
      shareLabel = `you borrowed -${formatMoney(Math.abs(expense.myNetCents), currency)}`;
      shareClass = 'text-owe';
    } else {
      shareLabel = 'settled';
      shareClass = 'text-muted';
    }
  }

  return (
    <div className="relative overflow-hidden rounded-[14px] bg-surface-muted">
      {/* Swipe background hints */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-between px-5 text-[13px] font-semibold"
      >
        <span className="flex items-center gap-1.5 text-brand">
          <Pencil className="h-4 w-4" /> Edit
        </span>
        <span className="flex items-center gap-1.5 text-owe">
          Delete <Trash2 className="h-4 w-4" />
        </span>
      </div>

      <motion.div
        drag="x"
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.45}
        onDragEnd={handleDragEnd}
        className="relative flex items-center gap-3 bg-surface border border-border rounded-[14px] px-3.5 py-3 cursor-pointer hover:border-brand/40 transition-colors"
        onClick={() => onTap(expense)}
      >
        {/* Category emoji circle */}
        <div
          className={cn(
            'flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[20px]',
            meta.tintClass
          )}
          aria-hidden="true"
        >
          {meta.emoji}
        </div>

        {/* Title & payer */}
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold text-ink truncate">
            {expense.description}
          </p>
          <p className="text-[13px] text-muted truncate">
            Paid by {payerName}
          </p>
        </div>

        {/* Amount + your share */}
        <div className="text-right shrink-0">
          <p className="text-[15px] font-bold text-ink tabular-nums">
            {formatMoney(expense.amountCents, currency)}
          </p>
          <p className={cn('text-[12px] font-medium tabular-nums', shareClass)}>
            {shareLabel}
          </p>
        </div>

        {/* Accessible action menu for desktop/non-touch users */}
        <div onClick={(e) => e.stopPropagation()} className="shrink-0">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`Actions for ${expense.description}`}
                className="flex h-9 w-9 items-center justify-center rounded-full text-muted hover:bg-surface-muted hover:text-ink transition-colors"
              >
                <MoreVertical className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => onEdit(expense)}>
                <Pencil className="h-4 w-4" /> Edit expense
              </DropdownMenuItem>
              <DropdownMenuItem
                className="text-owe focus:text-owe"
                onClick={() => onDelete(expense)}
              >
                <Trash2 className="h-4 w-4" /> Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </motion.div>
    </div>
  );
}
