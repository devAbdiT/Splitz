'use client';

import * as React from 'react';
import { TRIP_TYPES } from '@/lib/schemas';
import { CURRENCIES, getTripTypeMeta } from '@/lib/ui-constants';
import { ResponsiveSheet } from '@/components/ui/responsive-sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Separator } from '@/components/ui/separator';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { cn } from '@/lib/utils';
import type { TripData } from './types';

interface TripSettingsSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trip: TripData;
  expenseCount: number;
  onSave: (values: {
    name: string;
    description: string;
    type: string;
    baseCurrency?: string;
    coverImageUrl?: string | null;
  }) => Promise<void>;
  onArchive: () => Promise<void>;
}

export function TripSettingsSheet({
  open,
  onOpenChange,
  trip,
  expenseCount,
  onSave,
  onArchive,
}: TripSettingsSheetProps) {
  const [name, setName] = React.useState(trip.name);
  const [description, setDescription] = React.useState(trip.description || '');
  const [type, setType] = React.useState(trip.type || 'Travel');
  const [baseCurrency, setBaseCurrency] = React.useState(trip.baseCurrency || 'USD');
  const [coverImageUrl, setCoverImageUrl] = React.useState(trip.coverImageUrl || '');
  const [saving, setSaving] = React.useState(false);
  const [confirmArchive, setConfirmArchive] = React.useState(false);

  const currencyLocked = expenseCount > 0;

  React.useEffect(() => {
    if (open) {
      setName(trip.name);
      setDescription(trip.description || '');
      setType(trip.type || 'Travel');
      setBaseCurrency(trip.baseCurrency || 'USD');
      setCoverImageUrl(trip.coverImageUrl || '');
    }
  }, [open, trip]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await onSave({
        name: name.trim(),
        description: description.trim(),
        type,
        ...(currencyLocked ? {} : { baseCurrency }),
        coverImageUrl: coverImageUrl.trim() || null,
      });
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <ResponsiveSheet open={open} onOpenChange={onOpenChange} title="Trip settings">
        <form onSubmit={handleSubmit} className="flex flex-col gap-4 pt-1">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="settings-name">Trip name</Label>
            <Input
              id="settings-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label>Type</Label>
            <div className="flex flex-wrap gap-2">
              {TRIP_TYPES.map((t) => {
                const meta = getTripTypeMeta(t);
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setType(t)}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full px-3 min-h-[36px] text-[13px] font-medium border cursor-pointer',
                      type === t
                        ? 'bg-brand text-brand-ink border-brand'
                        : 'bg-surface text-ink border-border'
                    )}
                  >
                    <span aria-hidden="true">{meta.emoji}</span>
                    <span>{t}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="settings-currency">Base currency</Label>
            <select
              id="settings-currency"
              value={baseCurrency}
              disabled={currencyLocked}
              onChange={(e) => setBaseCurrency(e.target.value)}
              className="h-11 w-full rounded-[12px] border border-border bg-surface px-3 text-[15px] text-ink disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.label}
                </option>
              ))}
            </select>
            {currencyLocked && (
              <p className="text-[12px] text-muted">
                Locked because this trip already has expenses.
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="settings-cover">Cover image URL (optional)</Label>
            <Input
              id="settings-cover"
              type="url"
              value={coverImageUrl}
              onChange={(e) => setCoverImageUrl(e.target.value)}
              placeholder="https://..."
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="settings-desc">Description</Label>
            <Textarea
              id="settings-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
            />
          </div>

          <Button type="submit" disabled={saving || !name.trim()}>
            {saving ? 'Saving...' : 'Save changes'}
          </Button>

          <Separator className="my-1" />

          <Button
            type="button"
            variant="outline"
            className="text-owe border-owe/30 hover:bg-owe-soft"
            onClick={() => setConfirmArchive(true)}
          >
            Archive trip
          </Button>
        </form>
      </ResponsiveSheet>

      <ConfirmDialog
        open={confirmArchive}
        onOpenChange={setConfirmArchive}
        title="Archive this trip?"
        description="It will move to Archived trips and invite links will stop working."
        confirmLabel="Archive trip"
        destructive
        onConfirm={async () => {
          await onArchive();
          setConfirmArchive(false);
          onOpenChange(false);
        }}
      />
    </>
  );
}
