'use client';

import React, { useEffect, useState } from 'react';
import { signOut, updateProfile } from 'firebase/auth';
import { useTheme } from 'next-themes';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LogOut, Monitor, Moon, Sun } from 'lucide-react';
import { toast } from 'sonner';
import { auth } from '@/src/lib/firebase';
import { useAuth } from '@/src/components/AuthProvider';
import { apiFetch, ApiError } from '@/lib/api';
import { CURRENCIES, getInitials } from '@/lib/ui-constants';
import { AppShell } from '@/components/app-shell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';

interface ProfileData {
  id: number;
  email: string;
  name: string | null;
  avatarUrl: string | null;
  defaultCurrency: string;
}

export default function ProfilePage() {
  const { user } = useAuth();
  const { theme, setTheme } = useTheme();
  const queryClient = useQueryClient();

  const { data } = useQuery<{ profile: ProfileData }>({
    queryKey: ['profile'],
    queryFn: () => apiFetch<{ profile: ProfileData }>('/api/profile'),
    enabled: Boolean(user),
  });

  const [displayName, setDisplayName] = useState('');
  const [defaultCurrency, setDefaultCurrency] = useState('USD');
  const [notifications, setNotifications] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (data?.profile) {
      setDisplayName(data.profile.name || user?.displayName || '');
      setDefaultCurrency(data.profile.defaultCurrency || 'USD');
    } else if (user?.displayName) {
      setDisplayName(user.displayName);
    }
  }, [data, user]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      toast.error('Display name cannot be empty');
      return;
    }

    setSaving(true);
    try {
      await apiFetch('/api/profile', {
        method: 'PATCH',
        body: { name: displayName.trim(), defaultCurrency },
      });
      if (auth.currentUser) {
        await updateProfile(auth.currentUser, { displayName: displayName.trim() });
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['profile'] }),
        queryClient.invalidateQueries({ queryKey: ['trips'] }),
        queryClient.invalidateQueries({ queryKey: ['trip-members'] }),
        queryClient.invalidateQueries({ queryKey: ['trip-balances'] }),
      ]);
      toast.success('Profile saved');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not save profile');
    } finally {
      setSaving(false);
    }
  };

  if (!user) return null;

  return (
    <AppShell>
      <header className="sticky top-0 z-30 border-b border-border bg-bg/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-2xl items-center px-4 sm:px-6">
          <h1 className="text-[20px] font-extrabold tracking-tight text-ink">Profile</h1>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 sm:px-6 py-6 flex flex-col gap-5">
        {/* Account card */}
        <section className="card-surface p-5 flex flex-col gap-5">
          <div className="flex items-center gap-4">
            <Avatar className="h-16 w-16">
              {(data?.profile.avatarUrl || user.photoURL) && (
                <AvatarImage
                  src={data?.profile.avatarUrl || user.photoURL || ''}
                  alt={displayName || user.email || 'Profile'}
                />
              )}
              <AvatarFallback className="text-[20px]">
                {getInitials(displayName || user.displayName, user.email)}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <h2 className="text-[18px] font-bold text-ink truncate">
                {displayName || 'Your account'}
              </h2>
              <p className="text-[14px] text-muted truncate">{user.email}</p>
            </div>
          </div>

          <Separator />

          <form onSubmit={handleSave} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="profile-name">Display name</Label>
              <Input
                id="profile-name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your name"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="profile-currency">Default currency</Label>
              <select
                id="profile-currency"
                value={defaultCurrency}
                onChange={(e) => setDefaultCurrency(e.target.value)}
                className="h-11 w-full rounded-[12px] border border-border bg-surface px-3 text-[15px] text-ink"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {c.label}
                  </option>
                ))}
              </select>
            </div>

            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save changes'}
            </Button>
          </form>
        </section>

        {/* Preferences card */}
        <section className="card-surface p-5 flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <Label>Appearance</Label>
            <div className="grid grid-cols-3 rounded-[12px] bg-surface-muted p-1">
              {(
                [
                  { id: 'system', label: 'System', icon: Monitor },
                  { id: 'light', label: 'Light', icon: Sun },
                  { id: 'dark', label: 'Dark', icon: Moon },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTheme(id)}
                  className={cn(
                    'flex items-center justify-center gap-1.5 h-10 rounded-[9px] text-[13px] font-semibold transition-colors cursor-pointer',
                    theme === id
                      ? 'bg-surface text-ink shadow-xs'
                      : 'text-muted hover:text-ink'
                  )}
                >
                  <Icon className="h-4 w-4" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          <Separator />

          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-[15px] font-medium text-ink">Notifications</p>
              <p className="text-[13px] text-muted">
                Alerts when friends add expenses or settle up.
              </p>
            </div>
            <Switch
              checked={notifications}
              onCheckedChange={(checked) => {
                setNotifications(checked);
                toast.success(checked ? 'Notifications enabled' : 'Notifications muted');
              }}
              aria-label="Toggle notifications"
            />
          </div>
        </section>

        <Button
          type="button"
          variant="outline"
          size="lg"
          className="w-full text-owe border-owe/30 hover:bg-owe-soft"
          onClick={() => signOut(auth)}
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </Button>
      </main>
    </AppShell>
  );
}
