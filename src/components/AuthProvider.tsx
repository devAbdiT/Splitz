'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/src/lib/firebase';
import { useRouter, usePathname } from 'next/navigation';

interface AuthContextType {
  user: User | null;
  loading: boolean;
}

const AuthContext = createContext<AuthContextType>({ user: null, loading: true });

export const useAuth = () => useContext(AuthContext);

export default function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) return;
    let mounted = true;
    user
      .getIdToken()
      .then((token) => {
        if (!mounted) return;
        return fetch('/api/auth/sync', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            name: user.displayName || undefined,
            avatarUrl: user.photoURL || undefined,
          }),
        });
      })
      .catch((error) => {
        if (!mounted) return;
        console.error('Failed to sync user:', error);
      });
    return () => {
      mounted = false;
    };
  }, [user]);

  useEffect(() => {
    if (loading) return;
    const isPublicRoute = pathname === '/login' || pathname.startsWith('/invite/');

    if (!user && !isPublicRoute) {
      router.push(`/login?redirect=${encodeURIComponent(pathname)}`);
    } else if (user && pathname === '/login') {
      const searchParams = new URLSearchParams(window.location.search);
      const redirect = searchParams.get('redirect') || '/';
      router.push(redirect);
    }
  }, [user, loading, pathname, router]);

  if (loading) {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-bg">
        <div className="flex flex-col items-center gap-3">
          <div className="h-12 w-12 rounded-[14px] bg-brand flex items-center justify-center text-brand-ink font-extrabold text-[22px] animate-pulse">
            $
          </div>
          <p className="text-[14px] font-medium text-muted">Loading Lunch Money...</p>
        </div>
      </div>
    );
  }

  return (
    <AuthContext.Provider value={{ user, loading }}>
      {children}
    </AuthContext.Provider>
  );
}
