'use client';

import * as React from 'react';
import { Copy, RefreshCw, Share2 } from 'lucide-react';
import { toast } from 'sonner';
import { ResponsiveSheet } from '@/components/ui/responsive-sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';

interface InviteSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  inviteUrl: string;
  qrCodeUrl: string;
  expiresAt: string;
  loading: boolean;
  isAdmin: boolean;
  onRegenerate: () => void;
  onRevoke: () => void;
}

export function InviteSheet({
  open,
  onOpenChange,
  inviteUrl,
  qrCodeUrl,
  expiresAt,
  loading,
  isAdmin,
  onRegenerate,
  onRevoke,
}: InviteSheetProps) {
  const handleCopy = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      toast.success('Invite link copied');
    } catch {
      toast.error('Could not copy link');
    }
  };

  const handleShare = async () => {
    if (!inviteUrl) return;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: 'Join my trip on Lunch Money',
          text: 'Split expenses together on Lunch Money!',
          url: inviteUrl,
        });
        return;
      } catch {
        // User cancelled or share failed — fall back to copy
      }
    }
    await handleCopy();
  };

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Invite friends"
      description="Share this QR code or link to add people to the trip."
    >
      <div className="flex flex-col items-center gap-4 pt-1">
        {loading ? (
          <Skeleton className="h-52 w-52 rounded-[16px]" />
        ) : qrCodeUrl ? (
          <div className="rounded-[16px] border border-border bg-white p-3">
            <img
              src={qrCodeUrl}
              alt="Trip invite QR code"
              className="h-44 w-44"
            />
          </div>
        ) : (
          <div className="rounded-[16px] border border-border bg-surface-muted p-6 text-center text-[14px] text-muted">
            Could not load invite link.
          </div>
        )}

        {expiresAt && !loading && (
          <p className="text-[13px] text-muted">
            Expires{' '}
            {new Date(expiresAt).toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            })}
          </p>
        )}

        <div className="flex w-full items-center gap-2">
          <Input
            readOnly
            value={inviteUrl}
            aria-label="Invite link"
            className="text-[13px]"
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={handleCopy}
            disabled={!inviteUrl || loading}
            aria-label="Copy invite link"
          >
            <Copy className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex w-full gap-2.5">
          <Button
            type="button"
            className="flex-1"
            onClick={handleShare}
            disabled={!inviteUrl || loading}
          >
            <Share2 className="h-4 w-4" /> Share link
          </Button>
          {isAdmin && (
            <Button
              type="button"
              variant="outline"
              onClick={onRegenerate}
              disabled={loading}
              aria-label="Regenerate invite link"
            >
              <RefreshCw className="h-4 w-4" />
              <span className="hidden sm:inline">Regenerate</span>
            </Button>
          )}
        </div>
        {isAdmin && inviteUrl && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-owe hover:bg-owe-soft w-full"
            onClick={onRevoke}
            disabled={loading}
          >
            Revoke invite link
          </Button>
        )}
      </div>
    </ResponsiveSheet>
  );
}
