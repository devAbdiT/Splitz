'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useAuth } from '@/src/components/AuthProvider';
import { apiFetch, ApiError } from '@/lib/api';
import { getInitials, getTripTypeMeta } from '@/lib/ui-constants';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

interface InviteTripInfo {
  tripId: number;
  tripName: string;
  tripDescription: string | null;
  tripType?: string;
  members?: { id: number; name: string | null; avatarUrl: string | null }[];
}

export default function InvitePage() {
  const { user } = useAuth();
  const router = useRouter();
  const params = useParams();

  const [tripInfo, setTripInfo] = useState<InviteTripInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchInviteInfo = async () => {
      try {
        const data = await apiFetch<{ trip: InviteTripInfo }>(
          `/api/invite/${params.token}`,
          { skipAuth: true }
        );
        setTripInfo(data.trip);
      } catch (err) {
        setError(
          err instanceof ApiError ? err.message : 'Invite not found or expired'
        );
      } finally {
        setLoading(false);
      }
    };

    if (params.token) {
      fetchInviteInfo();
    }
  }, [params.token]);

  const handleJoin = async () => {
    if (!user) {
      router.push(`/login?redirect=${encodeURIComponent(`/invite/${params.token}`)}`);
      return;
    }

    setJoining(true);
    setError('');
    try {
      const data = await apiFetch<{ tripId: number }>(
        `/api/invite/${params.token}`,
        { method: 'POST' }
      );
      toast.success(`Joined "${tripInfo?.tripName || 'trip'}"`);
      router.push(`/trips/${data.tripId}`);
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Could not join trip';
      toast.error(message);
      setError(message);
      setJoining(false);
    }
  };

  if (loading) {
    return (
      <main className="flex min-h-screen w-full items-center justify-center bg-bg p-4">
        <div className="w-full max-w-[400px] card-surface p-8 flex flex-col items-center gap-4">
          <Skeleton className="h-16 w-16 rounded-full" />
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-4 w-64" />
          <Skeleton className="h-12 w-full rounded-[12px]" />
        </div>
      </main>
    );
  }

  if (error || !tripInfo) {
    return (
      <main className="flex min-h-screen w-full items-center justify-center bg-bg p-4">
        <div className="w-full max-w-[400px] card-surface p-8 text-center flex flex-col items-center gap-3">
          <span className="text-[36px]" aria-hidden="true">
            ⚠️
          </span>
          <h1 className="text-[20px] font-bold text-ink">Invite unavailable</h1>
          <p className="text-[14px] text-muted">
            {error || 'This invite link is invalid or has expired.'}
          </p>
          <Button className="mt-2 w-full" onClick={() => router.push('/')}>
            Go to Trips
          </Button>
        </div>
      </main>
    );
  }

  const meta = getTripTypeMeta(tripInfo.tripType || 'Travel');
  const members = tripInfo.members || [];

  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-bg p-4">
      <div className="w-full max-w-[420px] card-surface overflow-hidden flex flex-col text-center">
        <div
          className={cn(
            'p-8 bg-gradient-to-br border-b border-border flex flex-col items-center gap-3',
            meta.gradient
          )}
        >
          <span className="text-[48px]" aria-hidden="true">
            {meta.emoji}
          </span>
          <p className="text-[13px] font-semibold text-brand">
            You&apos;re invited to Lunch Money
          </p>
          <h1 className="text-[24px] font-extrabold tracking-tight text-ink">
            {tripInfo.tripName}
          </h1>
          {tripInfo.tripDescription && (
            <p className="text-[14px] text-muted max-w-xs">
              {tripInfo.tripDescription}
            </p>
          )}
        </div>

        <div className="p-6 flex flex-col items-center gap-5">
          {members.length > 0 && (
            <div className="flex flex-col items-center gap-2">
              <div className="flex items-center -space-x-2">
                {members.map((m) => (
                  <Avatar key={m.id} className="h-9 w-9 ring-2 ring-surface">
                    {m.avatarUrl && <AvatarImage src={m.avatarUrl} alt={m.name || 'Member'} />}
                    <AvatarFallback className="text-[11px]">
                      {getInitials(m.name)}
                    </AvatarFallback>
                  </Avatar>
                ))}
              </div>
              <p className="text-[13px] text-muted">
                {members.length} {members.length === 1 ? 'person is' : 'people are'} already in this trip
              </p>
            </div>
          )}

          <div className="flex flex-col gap-2.5 w-full">
            <Button size="lg" className="w-full" onClick={handleJoin} disabled={joining}>
              {joining
                ? 'Joining...'
                : user
                ? 'Join trip'
                : 'Sign in to join trip'}
            </Button>
            <Button
              variant="ghost"
              className="w-full"
              onClick={() => router.push('/')}
            >
              Cancel
            </Button>
          </div>
        </div>
      </div>
    </main>
  );
}
