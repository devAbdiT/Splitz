'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Activity, Luggage, UserRound } from 'lucide-react';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { href: '/', label: 'Trips', icon: Luggage },
  { href: '/activity', label: 'Activity', icon: Activity },
  { href: '/profile', label: 'Profile', icon: UserRound },
];

export function BrandMark({ size = 'sm' }: { size?: 'sm' | 'lg' }) {
  return (
    <span
      className={cn(
        'inline-flex items-center justify-center rounded-[12px] bg-brand text-brand-ink font-extrabold shrink-0 select-none',
        size === 'lg' ? 'h-14 w-14 text-[26px]' : 'h-9 w-9 text-[18px]'
      )}
      aria-hidden="true"
    >
      $
    </span>
  );
}

/**
 * Main app shell:
 * - Desktop (>= lg): left sidebar
 * - Mobile (< lg): bottom tab bar with safe-area padding
 */
export function AppShell({
  children,
  hideBottomBar = false,
}: {
  children: React.ReactNode;
  hideBottomBar?: boolean;
}) {
  const pathname = usePathname();

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/' || pathname.startsWith('/trips');
    return pathname.startsWith(href);
  };

  return (
    <div className="min-h-screen bg-bg text-ink flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-border bg-surface px-4 py-6">
        <Link href="/" className="flex items-center gap-3 px-2 mb-8">
          <BrandMark />
          <div className="min-w-0">
            <p className="text-[16px] font-bold text-ink leading-tight">Lunch Money</p>
            <p className="text-[12px] text-muted leading-tight">Split costs simply</p>
          </div>
        </Link>

        <nav className="flex flex-col gap-1.5" aria-label="Main navigation">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active = isActive(href);
            return (
              <Link
                key={href}
                href={href}
                className={cn(
                  'flex items-center gap-3 h-11 px-3.5 rounded-[12px] text-[15px] font-semibold transition-colors',
                  active
                    ? 'bg-brand-soft text-brand'
                    : 'text-muted hover:bg-surface-muted hover:text-ink'
                )}
                aria-current={active ? 'page' : undefined}
              >
                <Icon className="h-5 w-5 shrink-0" />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>
      </aside>

      {/* Main Content */}
      <div
        className={cn(
          'flex-1 min-w-0 lg:pl-64',
          !hideBottomBar && 'pb-20 lg:pb-8'
        )}
      >
        {children}
      </div>

      {/* Mobile Bottom Tab Bar */}
      {!hideBottomBar && (
        <nav
          aria-label="Mobile navigation"
          className="lg:hidden fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 backdrop-blur-md pb-safe pt-1.5 px-2"
        >
          <div className="grid grid-cols-3 gap-1 max-w-md mx-auto">
            {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
              const active = isActive(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={cn(
                    'flex flex-col items-center justify-center gap-1 min-h-[48px] rounded-[12px] text-[12px] font-semibold transition-colors',
                    active ? 'text-brand' : 'text-muted hover:text-ink'
                  )}
                  aria-current={active ? 'page' : undefined}
                >
                  <Icon className="h-5 w-5" />
                  <span>{label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
