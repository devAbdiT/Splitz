'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('App error boundary caught:', error);
  }, [error]);

  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-bg px-4">
      <div className="w-full max-w-[400px] card-surface p-8 text-center flex flex-col items-center gap-4">
        <span className="text-[40px]" aria-hidden="true">
          😅
        </span>
        <h1 className="text-[20px] font-extrabold text-ink">
          Something went wrong
        </h1>
        <p className="text-[14px] text-muted">
          We hit an unexpected error loading this screen. Your data is safe.
        </p>
        <div className="flex w-full gap-2.5 pt-1">
          <Button variant="outline" className="flex-1" asChild>
            <Link href="/">Go home</Link>
          </Button>
          <Button className="flex-1" onClick={reset}>
            Try again
          </Button>
        </div>
      </div>
    </main>
  );
}
