'use client';

import * as React from 'react';
import { LogOut, MoreVertical, Shield, Trash2, UserPlus } from 'lucide-react';
import { getInitials } from '@/lib/ui-constants';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import type { TripMember } from './types';

interface PeopleTabProps {
  members: TripMember[];
  currentUserId?: number;
  isAdmin: boolean;
  onInvite: () => void;
  onMakeAdmin: (member: TripMember) => Promise<void>;
  onDemoteMember: (member: TripMember) => Promise<void>;
  onRemoveMember: (member: TripMember) => Promise<void>;
  onLeaveTrip: () => Promise<void>;
}

export function PeopleTab({
  members,
  currentUserId,
  isAdmin,
  onInvite,
  onMakeAdmin,
  onDemoteMember,
  onRemoveMember,
  onLeaveTrip,
}: PeopleTabProps) {
  const [removing, setRemoving] = React.useState<TripMember | null>(null);
  const [leaveOpen, setLeaveOpen] = React.useState(false);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-[17px] font-bold text-ink">
            People ({members.length})
          </h2>
          <p className="text-[13px] text-muted">
            Everyone sharing expenses in this trip.
          </p>
        </div>
        {isAdmin && (
          <Button size="sm" onClick={onInvite}>
            <UserPlus className="h-4 w-4" />
            <span>Invite</span>
          </Button>
        )}
      </div>

      <section className="card-surface divide-y divide-border overflow-hidden">
        {members.map((m) => {
          const isMe = m.id === currentUserId;
          const displayName = isMe
            ? `${m.name || m.email.split('@')[0]} (You)`
            : m.name || m.email.split('@')[0];

          return (
            <div
              key={m.id}
              className="flex items-center justify-between gap-3 px-4 py-3.5 min-h-[64px]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Avatar className="h-10 w-10">
                  {m.avatarUrl && <AvatarImage src={m.avatarUrl} alt={displayName} />}
                  <AvatarFallback>{getInitials(m.name, m.email)}</AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold text-ink truncate">
                    {displayName}
                  </p>
                  <p className="text-[13px] text-muted truncate">{m.email}</p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Badge variant={m.role === 'admin' ? 'brand' : 'neutral'}>
                  {m.role === 'admin' ? 'Admin' : 'Member'}
                </Badge>

                {isAdmin && !isMe && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        aria-label={`Manage ${displayName}`}
                        className="flex h-9 w-9 items-center justify-center rounded-full text-muted hover:bg-surface-muted hover:text-ink"
                      >
                        <MoreVertical className="h-4 w-4" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {m.role !== 'admin' ? (
                        <DropdownMenuItem onClick={() => onMakeAdmin(m)}>
                          <Shield className="h-4 w-4" /> Make admin
                        </DropdownMenuItem>
                      ) : (
                        <DropdownMenuItem onClick={() => onDemoteMember(m)}>
                          <Shield className="h-4 w-4" /> Demote to member
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem
                        className="text-owe focus:text-owe"
                        onClick={() => setRemoving(m)}
                      >
                        <Trash2 className="h-4 w-4" /> Remove from trip
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>
            </div>
          );
        })}
      </section>

      <Button
        type="button"
        variant="outline"
        className="w-full text-owe border-owe/30 hover:bg-owe-soft"
        onClick={() => setLeaveOpen(true)}
      >
        <LogOut className="h-4 w-4" /> Leave trip
      </Button>

      <ConfirmDialog
        open={Boolean(removing)}
        onOpenChange={(open) => !open && setRemoving(null)}
        title="Remove member?"
        description={`Remove ${removing?.name || removing?.email || 'this person'} from the trip? Their past expenses remain in history.`}
        confirmLabel="Remove"
        destructive
        onConfirm={async () => {
          if (removing) await onRemoveMember(removing);
          setRemoving(null);
        }}
      />

      <ConfirmDialog
        open={leaveOpen}
        onOpenChange={setLeaveOpen}
        title="Leave this trip?"
        description="You can rejoin later with an invite link."
        confirmLabel="Leave trip"
        destructive
        onConfirm={async () => {
          await onLeaveTrip();
          setLeaveOpen(false);
        }}
      />
    </div>
  );
}
