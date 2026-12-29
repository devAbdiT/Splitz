import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold leading-none whitespace-nowrap',
  {
    variants: {
      variant: {
        neutral: 'bg-surface-muted text-muted',
        brand: 'bg-brand-soft text-brand',
        owed: 'bg-owed-soft text-owed',
        owe: 'bg-owe-soft text-owe',
        settled: 'bg-settled-soft text-settled',
      },
    },
    defaultVariants: {
      variant: 'neutral',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
