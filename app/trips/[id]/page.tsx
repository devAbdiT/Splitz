'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  MoreHorizontal,
  Plus,
  Settings,
  UserPlus,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/src/components/AuthProvider';
import { apiFetch, ApiError } from '@/lib/api';
import { AppShell } from '@/components/app-shell';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ExpensesTab } from '@/components/trip/expenses-tab';
import { BalancesTab } from '@/components/trip/balances-tab';
import { InsightsTab } from '@/components/trip/insights-tab';
import { PeopleTab } from '@/components/trip/people-tab';
import {
  ExpenseFormSheet,
  type ExpenseSubmitPayload,
} from '@/components/trip/expense-form-sheet';
import { InviteSheet } from '@/components/trip/invite-sheet';
import { TripSettingsSheet } from '@/components/trip/trip-settings-sheet';
import type {
  BalancesResponse,
  ProposedSettlement,
  TripData,
  TripExpense,
  TripMember,
} from '@/components/trip/types';
import { cn } from '@/lib/utils';

type TripTab = 'expenses' | 'balances' | 'insights' | 'people';

export default function TripDashboardPage() {
  const { user } = useAuth();
  const router = useRouter();
  const params = useParams();
  const queryClient = useQueryClient();
  const tripId = Number(params.id);

  const [activeTab, setActiveTab] = useState<TripTab>('expenses');
  const [expenseSheetOpen, setExpenseSheetOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<TripExpense | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteData, setInviteData] = useState({
    inviteUrl: '',
    qrCodeUrl: '',
    expiresAt: '',
  });
  const [inviteLoading, setInviteLoading] = useState(false);

  const tripQuery = useQuery({
    queryKey: ['trip', tripId],
    queryFn: () =>
      apiFetch<{ trip: TripData; role: string; expenseCount: number }>(
        `/api/trips/${tripId}`
      ),
    enabled: Boolean(user) && Number.isFinite(tripId),
  });

  const membersQuery = useQuery({
    queryKey: ['trip-members', tripId],
    queryFn: () => apiFetch<{ members: TripMember[] }>(`/api/trips/${tripId}/members`),
    enabled: Boolean(user) && Number.isFinite(tripId),
  });

  const expensesQuery = useQuery({
    queryKey: ['trip-expenses', tripId],
    queryFn: () =>
      apiFetch<{ expenses: TripExpense[]; currentUserId: number }>(
        `/api/trips/${tripId}/expenses`
      ),
    enabled: Boolean(user) && Number.isFinite(tripId),
  });

  const balancesQuery = useQuery({
    queryKey: ['trip-balances', tripId],
    queryFn: () => apiFetch<BalancesResponse>(`/api/trips/${tripId}/balances`),
    enabled: Boolean(user) && Number.isFinite(tripId),
  });

  const invalidateTrip = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['trip-expenses', tripId] }),
      queryClient.invalidateQueries({ queryKey: ['trip-balances', tripId] }),
      queryClient.invalidateQueries({ queryKey: ['trip-insights', tripId] }),
      queryClient.invalidateQueries({ queryKey: ['trip-members', tripId] }),
      queryClient.invalidateQueries({ queryKey: ['trip', tripId] }),
      queryClient.invalidateQueries({ queryKey: ['trips'] }),
    ]);
  };

  const trip = tripQuery.data?.trip;
  const role = tripQuery.data?.role || 'member';
  const isAdmin = role === 'admin';
  const members = membersQuery.data?.members || [];
  const expenses = expensesQuery.data?.expenses || [];
  const currentUserId =
    expensesQuery.data?.currentUserId ?? balancesQuery.data?.currentUserId;
  const balances = balancesQuery.data?.balances || [];
  const currency = trip?.baseCurrency || 'USD';

  const myBalance = useMemo(
    () => balances.find((b) => b.user.id === currentUserId),
    [balances, currentUserId]
  );

  // Optimistic create / edit expense
  const handleSubmitExpense = async (
    payload: ExpenseSubmitPayload,
    editingId?: number
  ) => {
    try {
      if (editingId) {
        await apiFetch(`/api/trips/${tripId}/expenses/${editingId}`, {
          method: 'PATCH',
          body: payload,
        });
        toast.success('Expense updated');
      } else {
        await apiFetch(`/api/trips/${tripId}/expenses`, {
          method: 'POST',
          body: payload,
        });
        toast.success('Expense added');
      }
      await invalidateTrip();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not save expense');
      throw err;
    }
  };

  // Delete expense with Undo toast
  const handleDeleteExpense = async (expense: TripExpense) => {
    const previous = queryClient.getQueryData<{
      expenses: TripExpense[];
      currentUserId: number;
    }>(['trip-expenses', tripId]);

    // Optimistic remove
    if (previous) {
      queryClient.setQueryData(['trip-expenses', tripId], {
        ...previous,
        expenses: previous.expenses.filter((e) => e.id !== expense.id),
      });
    }

    try {
      await apiFetch(`/api/trips/${tripId}/expenses/${expense.id}`, {
        method: 'DELETE',
      });
      await invalidateTrip();

      toast.success(`Deleted "${expense.description}"`, {
        action: {
          label: 'Undo',
          onClick: async () => {
            try {
              await apiFetch(`/api/trips/${tripId}/expenses`, {
                method: 'POST',
                body: {
                  description: expense.description,
                  amountCents: expense.amountCents,
                  currency: expense.currency,
                  date: expense.date,
                  category: expense.category || 'General',
                  paidById: expense.paidBy.id,
                  splitType: expense.splitType,
                  ...(expense.splitType === 'equal'
                    ? { participantIds: expense.splits.map((s) => s.userId) }
                    : expense.splitType === 'custom'
                    ? {
                        splits: expense.splits.map((s) => ({
                          userId: s.userId,
                          amountCents: s.amountCents,
                        })),
                      }
                    : {
                        splits: expense.splits.map((s) => ({
                          userId: s.userId,
                          percentage: s.percentage ?? 0,
                        })),
                      }),
                },
              });
              await invalidateTrip();
              toast.success('Expense restored');
            } catch {
              toast.error('Could not restore expense');
            }
          },
        },
      });
    } catch (err) {
      if (previous) {
        queryClient.setQueryData(['trip-expenses', tripId], previous);
      }
      toast.error(err instanceof ApiError ? err.message : 'Could not delete expense');
    }
  };

  const handleMarkPaid = async (st: ProposedSettlement, note?: string) => {
    try {
      await apiFetch(`/api/trips/${tripId}/settlements`, {
        method: 'POST',
        body: {
          fromUserId: st.fromUser.id,
          toUserId: st.toUser.id,
          amountCents: st.amountCents,
          note: note || undefined,
        },
      });
      await invalidateTrip();
      toast.success('Sent for confirmation');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not record payment');
    }
  };

  const handleSettlementAction = async (
    settlementId: number,
    action: 'confirm' | 'cancel'
  ) => {
    try {
      await apiFetch(`/api/trips/${tripId}/settlements/${settlementId}`, {
        method: 'PATCH',
        body: { action },
      });
      await invalidateTrip();
      toast.success(action === 'confirm' ? 'Payment confirmed' : 'Payment canceled');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Action failed');
    }
  };

  const loadInvite = async (regenerate = false) => {
    setInviteLoading(true);
    setInviteOpen(true);
    try {
      const data = await apiFetch<{
        inviteUrl: string;
        qrCodeUrl: string;
        expiresAt: string;
      }>(`/api/trips/${tripId}/invite`, {
        method: 'POST',
        body: { regenerate },
      });
      setInviteData(data);
      if (regenerate) toast.success('New invite link generated');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not load invite');
    } finally {
      setInviteLoading(false);
    }
  };

  const handleSaveSettings = async (values: {
    name: string;
    description: string;
    type: string;
    baseCurrency?: string;
    coverImageUrl?: string | null;
  }) => {
    try {
      await apiFetch(`/api/trips/${tripId}`, { method: 'PUT', body: values });
      await invalidateTrip();
      toast.success('Trip updated');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not update trip');
    }
  };

  const handleRevokeInvite = async () => {
    try {
      await apiFetch(`/api/trips/${tripId}/invite`, { method: 'DELETE' });
      setInviteData({ inviteUrl: '', qrCodeUrl: '', expiresAt: '' });
      toast.success('Invite link revoked');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not revoke invite');
    }
  };

  const handleArchive = async () => {
    try {
      await apiFetch(`/api/trips/${tripId}`, { method: 'DELETE' });
      await queryClient.invalidateQueries({ queryKey: ['trips'] });
      toast.success('Trip archived');
      router.push('/');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not archive trip');
    }
  };

  const handleMemberAction = async (
    body:
      | { action: 'updateRole'; userId: number; role: 'admin' | 'member' }
      | { action: 'remove'; userId: number }
      | { action: 'leave' },
    successMsg: string
  ) => {
    try {
      await apiFetch(`/api/trips/${tripId}/members`, { method: 'PATCH', body });
      if (body.action === 'leave') {
        await queryClient.invalidateQueries({ queryKey: ['trips'] });
        toast.success(successMsg);
        router.push('/');
        return;
      }
      await invalidateTrip();
      toast.success(successMsg);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Action failed');
    }
  };

  if (!user) return null;

  return (
    <AppShell>
      {/* Top App Bar */}
      <header className="sticky top-0 z-30 border-b border-border bg-bg/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-2 px-3 sm:px-6">
          <div className="flex items-center gap-2 min-w-0">
            <Link
              href="/"
              aria-label="Back to trips"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-surface-muted transition-colors"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <h1 className="text-[18px] font-bold text-ink truncate">
              {trip?.name || 'Trip'}
            </h1>
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Trip options">
                <MoreHorizontal className="h-5 w-5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {isAdmin && (
                <>
                  <DropdownMenuItem onClick={() => loadInvite(false)}>
                    <UserPlus className="h-4 w-4" /> Invite friends
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setSettingsOpen(true)}>
                    <Settings className="h-4 w-4" /> Trip settings
                  </DropdownMenuItem>
                </>
              )}
              {!isAdmin && (
                <DropdownMenuItem onClick={() => setActiveTab('people')}>
                  View members
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Sticky Segmented Control */}
        <div className="mx-auto max-w-5xl px-4 sm:px-6 pb-2.5">
          <div
            role="tablist"
            aria-label="Trip sections"
            className="grid grid-cols-4 rounded-[12px] bg-surface-muted p-1"
          >
            {(
              [
                { id: 'expenses', label: 'Expenses' },
                { id: 'balances', label: 'Balances' },
                { id: 'insights', label: 'Insights' },
                { id: 'people', label: 'People' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'h-9 rounded-[9px] text-[13px] font-semibold transition-colors cursor-pointer',
                  activeTab === tab.id
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-muted hover:text-ink'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 sm:px-6 py-5 pb-28">
        {tripQuery.isLoading ? (
          <div className="flex flex-col gap-4">
            <Skeleton className="h-32 w-full rounded-[16px]" />
            <Skeleton className="h-20 w-full rounded-[16px]" />
            <Skeleton className="h-20 w-full rounded-[16px]" />
          </div>
        ) : tripQuery.isError || !trip ? (
          <div className="card-surface p-10 text-center flex flex-col items-center gap-3">
            <p className="text-[17px] font-bold text-ink">Trip not found</p>
            <p className="text-[14px] text-muted">
              You may not have access to this trip, or it has been archived.
            </p>
            <Button asChild>
              <Link href="/">Back to trips</Link>
            </Button>
          </div>
        ) : activeTab === 'expenses' ? (
          <ExpensesTab
            tripId={tripId}
            currency={currency}
            expenses={expenses}
            members={members}
            currentUserId={currentUserId}
            myBalanceCents={myBalance?.netBalanceCents || 0}
            myTotalShareCents={myBalance?.totalOwedCents || 0}
            onAddExpense={() => {
              setEditingExpense(null);
              setExpenseSheetOpen(true);
            }}
            onEditExpense={(ex) => {
              setEditingExpense(ex);
              setExpenseSheetOpen(true);
            }}
            onDeleteExpense={handleDeleteExpense}
          />
        ) : activeTab === 'balances' ? (
          <BalancesTab
            currency={currency}
            balances={balances}
            proposedSettlements={balancesQuery.data?.proposedSettlements || []}
            pendingSettlements={balancesQuery.data?.pendingSettlements || []}
            settlementHistory={balancesQuery.data?.settlementHistory || []}
            plan={balancesQuery.data?.plan}
            currentUserId={currentUserId}
            currentRole={role}
            onMarkPaid={handleMarkPaid}
            onConfirmSettlement={(id) => handleSettlementAction(id, 'confirm')}
            onCancelSettlement={(id) => handleSettlementAction(id, 'cancel')}
          />
        ) : activeTab === 'insights' ? (
          <InsightsTab
            tripId={tripId}
            tripName={trip.name}
            currency={currency}
            expenses={expenses}
            settlementHistory={balancesQuery.data?.settlementHistory || []}
          />
        ) : (
          <PeopleTab
            members={members}
            currentUserId={currentUserId}
            isAdmin={isAdmin}
            onInvite={() => loadInvite(false)}
            onMakeAdmin={(m) =>
              handleMemberAction(
                { action: 'updateRole', userId: m.id, role: 'admin' },
                `${m.name || m.email} is now an admin`
              )
            }
            onDemoteMember={(m) =>
              handleMemberAction(
                { action: 'updateRole', userId: m.id, role: 'member' },
                `${m.name || m.email} is now a member`
              )
            }
            onRemoveMember={(m) =>
              handleMemberAction(
                { action: 'remove', userId: m.id },
                `Removed ${m.name || m.email}`
              )
            }
            onLeaveTrip={() =>
              handleMemberAction({ action: 'leave' }, 'You left the trip')
            }
          />
        )}
      </main>

      {/* Floating Add Expense Button */}
      {trip && (
        <Button
          size="lg"
          onClick={() => {
            setEditingExpense(null);
            setExpenseSheetOpen(true);
          }}
          aria-label="Add expense"
          className="fixed right-4 bottom-24 lg:bottom-8 z-30 rounded-full h-14 px-5 shadow-lg"
        >
          <Plus className="h-5 w-5" />
          <span>Add expense</span>
        </Button>
      )}

      {trip && (
        <>
          <ExpenseFormSheet
            open={expenseSheetOpen}
            onOpenChange={(open) => {
              setExpenseSheetOpen(open);
              if (!open) setEditingExpense(null);
            }}
            tripId={tripId}
            currency={currency}
            members={members}
            currentUserId={currentUserId}
            editingExpense={editingExpense}
            onSubmitExpense={handleSubmitExpense}
          />
          <InviteSheet
            open={inviteOpen}
            onOpenChange={setInviteOpen}
            inviteUrl={inviteData.inviteUrl}
            qrCodeUrl={inviteData.qrCodeUrl}
            expiresAt={inviteData.expiresAt}
            loading={inviteLoading}
            isAdmin={isAdmin}
            onRegenerate={() => loadInvite(true)}
            onRevoke={handleRevokeInvite}
          />
          <TripSettingsSheet
            open={settingsOpen}
            onOpenChange={setSettingsOpen}
            trip={trip}
            expenseCount={tripQuery.data?.expenseCount || 0}
            onSave={handleSaveSettings}
            onArchive={handleArchive}
          />
        </>
      )}
    </AppShell>
  );
}
