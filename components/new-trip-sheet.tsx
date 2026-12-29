'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { createTripSchema } from '@/lib/schemas';
import { TRIP_TYPES } from '@/lib/schemas';
import { CURRENCIES, getTripTypeMeta } from '@/lib/ui-constants';
import { ResponsiveSheet } from './ui/responsive-sheet';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Textarea } from './ui/textarea';
import { cn } from '@/lib/utils';
import { z } from 'zod';

const formSchema = createTripSchema;
type FormValues = z.input<typeof formSchema>;

interface NewTripSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultCurrency?: string;
  onSubmitTrip: (values: z.output<typeof formSchema>) => Promise<void>;
}

export function NewTripSheet({
  open,
  onOpenChange,
  defaultCurrency = 'USD',
  onSubmitTrip,
}: NewTripSheetProps) {
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: '',
      description: '',
      type: 'Travel',
      baseCurrency: defaultCurrency,
    },
  });

  const selectedType = watch('type') || 'Travel';
  const selectedCurrency = watch('baseCurrency') || defaultCurrency;

  const onValid = async (raw: FormValues) => {
    const parsed = formSchema.parse(raw);
    await onSubmitTrip(parsed);
    reset({ name: '', description: '', type: 'Travel', baseCurrency: defaultCurrency });
    onOpenChange(false);
  };

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title="New trip"
      description="Create a shared space to track expenses and split costs."
    >
      <form onSubmit={handleSubmit(onValid)} className="flex flex-col gap-4 pt-1">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="trip-name">Trip or group name</Label>
          <Input
            id="trip-name"
            placeholder="e.g. Lisbon Weekend"
            autoFocus
            {...register('name')}
          />
          {errors.name && (
            <p className="text-[13px] text-owe">{errors.name.message}</p>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <Label>Type</Label>
          <div className="flex flex-wrap gap-2">
            {TRIP_TYPES.map((type) => {
              const meta = getTripTypeMeta(type);
              const active = selectedType === type;
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => setValue('type', type)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full px-3.5 min-h-[40px] text-[14px] font-medium border transition-colors cursor-pointer',
                    active
                      ? 'bg-brand text-brand-ink border-brand'
                      : 'bg-surface text-ink border-border hover:bg-surface-muted'
                  )}
                >
                  <span aria-hidden="true">{meta.emoji}</span>
                  <span>{type}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="trip-currency">Currency</Label>
          <select
            id="trip-currency"
            value={selectedCurrency}
            onChange={(e) => setValue('baseCurrency', e.target.value)}
            className="h-11 w-full rounded-[12px] border border-border bg-surface px-3 text-[15px] text-ink"
          >
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} — {c.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="trip-desc">Description (optional)</Label>
          <Textarea
            id="trip-desc"
            placeholder="Flights, hotels, dinners..."
            rows={2}
            {...register('description')}
          />
        </div>

        <div className="flex gap-2.5 pt-1">
          <Button
            type="button"
            variant="outline"
            className="flex-1"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button type="submit" className="flex-1" disabled={isSubmitting}>
            {isSubmitting ? 'Creating...' : 'Create trip'}
          </Button>
        </div>
      </form>
    </ResponsiveSheet>
  );
}
