'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/src/components/AuthProvider';
import { apiFetch } from '@/lib/api';
import { formatMoney } from '@/lib/money';
import { getCategoryMeta } from '@/lib/ui-constants';
import { AppShell } from '@/components/app-shell';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

interface ActivityItem {
  id: string;
  type: 'expense' | 'settlement' | 'audit';
  tripId: number;
  tripName: string;
  title: string;
  subtitle: string;
  amountCents: number;
  currency: string;
  category: string;
  timestamp: string;
  relativeTime?: string;
}

export default function ActivityPage() {
  const { user } = useAuth();

  const { data, isLoading } = useQuery<{ items: ActivityItem[] }>({
    queryKey: ['activity'],
    queryFn: () => apiFetch<{ items: ActivityItem[] }>('/api/activity'),
    enabled: Boolean(user),
  });

  if (!user) return null;

  const items = data?.items || [];

  return (
    <AppShell>
      <header className="sticky top-0 z-30 border-b border-border bg-bg/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-3xl items-center px-4 sm:px-6">
          <h1 className="text-[20px] font-extrabold tracking-tight text-ink">
            Activity
          </h1>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 sm:px-6 py-5">
        {isLoading ? (
          <div className="flex flex-col gap-3">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-18 rounded-[16px]" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="card-surface p-10 flex flex-col items-center text-center gap-2">
            <span className="text-[36px]" aria-hidden="true">
              🔔
            </span>
            <h2 className="text-[17px] font-bold text-ink">No activity yet</h2>
            <p className="text-[14px] text-muted max-w-xs">
              Expenses and settlements across all your trips will appear here.
            </p>
          </div>
        ) : (
          <section className="card-surface divide-y divide-border overflow-hidden">
            {items.map((item) => {
              const meta =
                item.type === 'settlement'
                  ? { emoji: '✅', tintClass: 'bg-owed-soft' }
                  : item.type === 'audit'
                  ? { emoji: '✏️', tintClass: 'bg-brand-soft' }
                  : getCategoryMeta(item.category);

              return (
                <Link
                  key={item.id}
                  href={`/trips/${item.tripId}`}
                  className="flex items-center gap-3 px-4 py-3.5 hover:bg-surface-muted/60 transition-colors"
                >
                  <div
                    className={cn(
                      'flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[18px]',
                      meta.tintClass
                    )}
                    aria-hidden="true"
                  >
                    {meta.emoji}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-semibold text-ink truncate">
                      {item.title}
                    </p>
                    <p className="text-[13px] text-muted truncate">
                      {item.subtitle} • {item.tripName}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    {item.amountCents > 0 && (
                      <p
                        className={cn(
                          'text-[14px] font-bold tabular-nums',
                          item.type === 'settlement' ? 'text-owed' : 'text-ink'
                        )}
                      >
                        {formatMoney(item.amountCents, item.currency)}
                      </p>
                    )}
                    <p className="text-[12px] text-muted">
                      {item.relativeTime ||
                        new Date(item.timestamp).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                        })}
                    </p>
                  </div>
                </Link>
              );
            })}
          </section>
        )}
      </main>
    </AppShell>
  );
}
