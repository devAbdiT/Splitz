'use client';

import React, { Suspense, useState } from 'react';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useRouter, useSearchParams } from 'next/navigation';
import { auth, googleProvider, githubProvider } from '@/src/lib/firebase';
import { getFriendlyAuthError } from '@/lib/firebase-errors';
import { BrandMark } from '@/components/app-shell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';

const loginSchema = z.object({
  displayName: z.string().optional(),
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(6, 'Password must be at least 6 characters.'),
});

type LoginFormValues = z.infer<typeof loginSchema>;

function LoginForm() {
  const [isSignUp, setIsSignUp] = useState(false);
  const [authError, setAuthError] = useState('');
  const [socialLoading, setSocialLoading] = useState<'google' | 'github' | null>(null);
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectUrl = searchParams.get('redirect') || '/';

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { displayName: '', email: '', password: '' },
  });

  const syncUserToDb = async (displayName?: string) => {
    const current = auth.currentUser;
    if (!current) return;
    const token = await current.getIdToken(true);
    await fetch('/api/auth/sync', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: displayName || current.displayName || undefined,
        avatarUrl: current.photoURL || undefined,
      }),
    });
  };

  const onSubmit = async (values: LoginFormValues) => {
    setAuthError('');
    if (isSignUp && (!values.displayName || values.displayName.trim().length === 0)) {
      setAuthError('Please enter your display name.');
      return;
    }

    try {
      if (isSignUp) {
        const cleanName = values.displayName!.trim();
        const credential = await createUserWithEmailAndPassword(
          auth,
          values.email,
          values.password
        );
        await updateProfile(credential.user, { displayName: cleanName });
        await syncUserToDb(cleanName);
      } else {
        await signInWithEmailAndPassword(auth, values.email, values.password);
        await syncUserToDb();
      }
      router.push(redirectUrl);
    } catch (err) {
      setAuthError(getFriendlyAuthError(err));
    }
  };

  const handleSocialAuth = async (provider: 'google' | 'github') => {
    setAuthError('');
    setSocialLoading(provider);
    try {
      await signInWithPopup(auth, provider === 'google' ? googleProvider : githubProvider);
      await syncUserToDb();
      router.push(redirectUrl);
    } catch (err) {
      setAuthError(getFriendlyAuthError(err));
    } finally {
      setSocialLoading(null);
    }
  };

  const toggleMode = () => {
    setIsSignUp((prev) => !prev);
    setAuthError('');
    reset();
  };

  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-bg px-4 py-10">
      <div className="w-full max-w-[400px] card-surface p-6 sm:p-8 flex flex-col gap-6">
        {/* Brand header */}
        <div className="flex flex-col items-center text-center gap-3">
          <BrandMark size="lg" />
          <div>
            <h1 className="text-[24px] font-extrabold tracking-tight text-ink">
              Lunch Money
            </h1>
            <p className="text-[15px] text-muted mt-0.5">
              Split costs. Skip the awkward.
            </p>
          </div>
        </div>

        {/* Social buttons */}
        <div className="flex flex-col gap-2.5">
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="w-full"
            disabled={socialLoading !== null || isSubmitting}
            onClick={() => handleSocialAuth('google')}
          >
            <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
            {socialLoading === 'google' ? 'Signing in...' : 'Continue with Google'}
          </Button>

          <Button
            type="button"
            variant="outline"
            size="lg"
            className="w-full"
            disabled={socialLoading !== null || isSubmitting}
            onClick={() => handleSocialAuth('github')}
          >
            <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.57.11.78-.25.78-.55v-1.94c-3.2.7-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.06 11.06 0 0 1 5.79 0c2.21-1.49 3.18-1.18 3.18-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.13v3.16c0 .3.21.66.79.55A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
            </svg>
            {socialLoading === 'github' ? 'Signing in...' : 'Continue with GitHub'}
          </Button>
        </div>

        <div className="flex items-center gap-3">
          <Separator className="flex-1" />
          <span className="text-[13px] text-muted">or with email</span>
          <Separator className="flex-1" />
        </div>

        {authError && (
          <div
            role="alert"
            className="rounded-[12px] border border-owe/30 bg-owe-soft px-3.5 py-2.5 text-[14px] font-medium text-owe"
          >
            {authError}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
          {isSignUp && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="displayName">Display name</Label>
              <Input
                id="displayName"
                type="text"
                autoComplete="name"
                placeholder="Alex Morgan"
                {...register('displayName')}
              />
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="alex@example.com"
              {...register('email')}
            />
            {errors.email && (
              <p className="text-[13px] text-owe">{errors.email.message}</p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              autoComplete={isSignUp ? 'new-password' : 'current-password'}
              placeholder="At least 6 characters"
              {...register('password')}
            />
            {errors.password && (
              <p className="text-[13px] text-owe">{errors.password.message}</p>
            )}
          </div>

          <Button type="submit" size="lg" className="w-full mt-1" disabled={isSubmitting}>
            {isSubmitting
              ? isSignUp
                ? 'Creating account...'
                : 'Signing in...'
              : isSignUp
              ? 'Create account'
              : 'Sign in'}
          </Button>
        </form>

        <div className="text-center">
          <button
            type="button"
            onClick={toggleMode}
            className="text-[14px] font-semibold text-brand hover:underline min-h-[44px] px-2"
          >
            {isSignUp ? 'Already have an account? Sign in' : 'New here? Create an account'}
          </button>
        </div>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen w-full items-center justify-center bg-bg">
          <BrandMark size="lg" />
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
