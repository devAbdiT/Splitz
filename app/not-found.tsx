import Link from 'next/link';
import { Button } from '@/components/ui/button';

export default function NotFound() {
  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-bg px-4">
      <div className="w-full max-w-[400px] card-surface p-8 text-center flex flex-col items-center gap-4">
        <span className="text-[40px]" aria-hidden="true">
          🧭
        </span>
        <h1 className="text-[22px] font-extrabold text-ink">Page not found</h1>
        <p className="text-[14px] text-muted">
          That link doesn&apos;t exist or may have been moved.
        </p>
        <Button asChild className="w-full mt-1">
          <Link href="/">Back to Trips</Link>
        </Button>
      </div>
    </main>
  );
}
