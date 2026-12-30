'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/src/components/AuthProvider';
import { apiFetch, ApiError } from '@/lib/api';
import { formatMoney } from '@/lib/money';
import { getInitials, getTripTypeMeta } from '@/lib/ui-constants';
import { AppShell } from '@/components/app-shell';
import { NewTripSheet } from '@/components/new-trip-sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { MoneyNumber } from '@/components/ui/money-number';
import { cn } from '@/lib/utils';

interface TripMemberPreview {
  id: number;
  name: string | null;
  email: string;
  avatarUrl: string | null;
}

interface TripItem {
  id: number;
  name: string;
  description: string | null;
  type: string;
  coverImageUrl: string | null;
  baseCurrency: string;
  role: string;
  myBalanceCents: number;
  members: TripMemberPreview[];
}

interface TripsResponse {
  trips: TripItem[];
  summary: { owedCents: number; oweCents: number };
}

export default function TripsHomePage() {
  const { user } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  const { data, isLoading } = useQuery<TripsResponse>({
    queryKey: ['trips', showArchived],
    queryFn: () => apiFetch<TripsResponse>(`/api/trips${showArchived ? '?archived=1' : ''}`),
    enabled: Boolean(user),
  });

  const filteredTrips = useMemo(() => {
    const list = data?.trips || [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.type.toLowerCase().includes(q) ||
        (t.description || '').toLowerCase().includes(q)
    );
  }, [data?.trips, search]);

  const handleCreateTrip = async (values: {
    name: string;
    description?: string | null;
    type: string;
    baseCurrency: string;
  }) => {
    try {
      const res = await apiFetch<{ trip: TripItem }>('/api/trips', {
        method: 'POST',
        body: values,
      });
      await queryClient.invalidateQueries({ queryKey: ['trips'] });
      toast.success(`Created "${res.trip.name}"`);
      router.push(`/trips/${res.trip.id}`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not create trip');
      throw err;
    }
  };

  const handleRestoreTrip = async (tripId: number, tripName: string) => {
    try {
      await apiFetch(`/api/trips/${tripId}/restore`, { method: 'POST' });
      await queryClient.invalidateQueries({ queryKey: ['trips'] });
      toast.success(`Restored "${tripName}"`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not restore trip');
    }
  };

  if (!user) return null;

  const owedCents = data?.summary.owedCents || 0;
  const oweCents = data?.summary.oweCents || 0;

  return (
    <AppShell>
      {/* Top App Bar */}
      <header className="sticky top-0 z-30 border-b border-border bg-bg/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <h1 className="text-[20px] font-extrabold tracking-tight text-ink">
            Trips
          </h1>
          <Button size="sm" onClick={() => setSheetOpen(true)}>
            <Plus className="h-4 w-4" />
            <span>New trip</span>
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 sm:px-6 py-5 flex flex-col gap-5">
        {/* Hero summary card (real DB totals) */}
        <section
          aria-label="Overall balance summary"
          className="card-surface p-5 grid grid-cols-2 gap-4"
        >
          <div className="flex flex-col gap-1 min-w-0">
            <span className="text-[13px] font-medium text-muted">You are owed</span>
            {isLoading ? (
              <Skeleton className="h-9 w-28" />
            ) : (
              <MoneyNumber
                cents={owedCents}
                showSign={owedCents > 0}
                className="text-[26px] sm:text-[32px] font-extrabold leading-tight text-owed truncate"
              />
            )}
          </div>

          <div className="flex flex-col gap-1 border-l border-border pl-4 min-w-0">
            <span className="text-[13px] font-medium text-muted">You owe</span>
            {isLoading ? (
              <Skeleton className="h-9 w-28" />
            ) : (
              <MoneyNumber
                cents={oweCents === 0 ? 0 : -oweCents}
                className="text-[26px] sm:text-[32px] font-extrabold leading-tight text-owe truncate"
              />
            )}
          </div>
        </section>

        {/* Search & Archived toggle */}
        <div className="flex items-center gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search trips..."
              className="pl-9"
              aria-label="Search trips"
            />
          </div>
          <Button
            type="button"
            variant={showArchived ? 'default' : 'outline'}
            onClick={() => setShowArchived((prev) => !prev)}
            className="shrink-0"
            aria-pressed={showArchived}
          >
            <Archive className="h-4 w-4" />
            <span className="hidden sm:inline">Archived</span>
          </Button>
        </div>

        {/* Trip Cards */}
        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-40 rounded-[16px]" />
            ))}
          </div>
        ) : filteredTrips.length === 0 ? (
          <div className="card-surface p-10 flex flex-col items-center text-center gap-3">
            <div className="h-14 w-14 rounded-full bg-brand-soft flex items-center justify-center text-[28px]">
              {showArchived ? '📦' : '🧳'}
            </div>
            <h2 className="text-[18px] font-bold text-ink">
              {showArchived
                ? 'No archived trips'
                : search
                ? 'No matching trips'
                : 'No trips yet'}
            </h2>
            <p className="text-[14px] text-muted max-w-xs">
              {showArchived
                ? 'Trips you archive will show up here.'
                : 'Start a group for your next trip, dinner, or apartment bills.'}
            </p>
            {!showArchived && !search && (
              <Button className="mt-2" onClick={() => setSheetOpen(true)}>
                <Plus className="h-4 w-4" />
                Create your first trip
              </Button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {filteredTrips.map((trip) => {
              const meta = getTripTypeMeta(trip.type);
              const bal = trip.myBalanceCents;
              const shownMembers = trip.members.slice(0, 4);
              const extraCount = Math.max(0, trip.members.length - shownMembers.length);

              return (
                <Link
                  key={trip.id}
                  href={`/trips/${trip.id}`}
                  className="card-surface overflow-hidden flex flex-col transition-transform active:scale-[0.99] hover:border-brand/50"
                >
                  {/* Cover strip */}
                  <div
                    className={cn(
                      'h-20 px-4 flex items-center justify-between bg-gradient-to-br border-b border-border',
                      meta.gradient
                    )}
                  >
                    <span className="text-[32px]" aria-hidden="true">
                      {meta.emoji}
                    </span>
                    <Badge variant="neutral">{trip.type}</Badge>
                  </div>

                  {/* Body */}
                  <div className="p-4 flex flex-col gap-3">
                    <div className="min-w-0">
                      <h2 className="text-[17px] font-bold text-ink truncate">
                        {trip.name}
                      </h2>
                      {trip.description && (
                        <p className="text-[13px] text-muted truncate mt-0.5">
                          {trip.description}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-1">
                      {/* Avatar stack */}
                      <div className="flex items-center -space-x-2">
                        {shownMembers.map((m) => (
                          <Avatar key={m.id} className="h-7 w-7 ring-2 ring-surface">
                            {m.avatarUrl && <AvatarImage src={m.avatarUrl} alt={m.name || m.email} />}
                            <AvatarFallback className="text-[10px]">
                              {getInitials(m.name, m.email)}
                            </AvatarFallback>
                          </Avatar>
                        ))}
                        {extraCount > 0 && (
                          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-muted text-[11px] font-semibold text-muted ring-2 ring-surface">
                            +{extraCount}
                          </span>
                        )}
                      </div>

                      {/* Balance chip / Restore action */}
                      {showArchived && trip.role === 'admin' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={(e) => {
                            e.preventDefault();
                            handleRestoreTrip(trip.id, trip.name);
                          }}
                        >
                          Restore
                        </Button>
                      ) : bal > 0 ? (
                        <Badge variant="owed" className="tabular-nums">
                          You&apos;re owed +{formatMoney(bal, trip.baseCurrency)}
                        </Badge>
                      ) : bal < 0 ? (
                        <Badge variant="owe" className="tabular-nums">
                          You owe -{formatMoney(Math.abs(bal), trip.baseCurrency)}
                        </Badge>
                      ) : (
                        <Badge variant="settled">Settled up</Badge>
                      )}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </main>

      <NewTripSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        onSubmitTrip={handleCreateTrip}
      />
    </AppShell>
  );
}
