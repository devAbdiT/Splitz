'use client';

import * as React from 'react';
import { animate } from 'motion/react';
import { formatMoney } from '@/lib/money';
import { cn } from '@/lib/utils';

interface MoneyNumberProps {
  cents: number;
  currency?: string;
  showSign?: boolean;
  className?: string;
}

/**
 * Smoothly animates balance changes (< 250ms) and always uses tabular-nums
 * so digits align cleanly. Respects prefers-reduced-motion automatically.
 */
export function MoneyNumber({
  cents,
  currency = 'USD',
  showSign = false,
  className,
}: MoneyNumberProps) {
  const [displayCents, setDisplayCents] = React.useState(cents);
  const prevRef = React.useRef(cents);

  React.useEffect(() => {
    const start = prevRef.current;
    prevRef.current = cents;
    if (start === cents) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      setDisplayCents(cents);
      return;
    }

    const controls = animate(start, cents, {
      duration: 0.22,
      ease: 'easeOut',
      onUpdate: (latest) => setDisplayCents(Math.round(latest)),
    });

    return () => controls.stop();
  }, [cents]);

  const absFormatted = formatMoney(Math.abs(displayCents), currency);
  const prefix =
    displayCents < 0 ? '-' : showSign && displayCents > 0 ? '+' : '';

  return (
    <span className={cn('tabular-nums', className)}>
      {prefix}
      {absFormatted}
    </span>
  );
}
