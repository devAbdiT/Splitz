import { NextRequest, NextResponse } from 'next/server';
import { adminAuth } from '@/src/lib/firebase-admin';
import { db } from '@/src/db';
import { users } from '@/src/db/schema';
import { eq } from 'drizzle-orm';
import { apiError } from '@/src/lib/trip-access';

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return apiError(401, 'Unauthorized', 'UNAUTHORIZED');
    }

    const token = authHeader.split('Bearer ')[1];
    const decodedToken = await adminAuth.verifyIdToken(token);

    let bodyName: string | undefined;
    let bodyAvatar: string | undefined;
    try {
      const text = await req.text();
      if (text.trim()) {
        const parsed = JSON.parse(text) as { name?: string; avatarUrl?: string };
        if (typeof parsed.name === 'string' && parsed.name.trim()) {
          bodyName = parsed.name.trim().slice(0, 100);
        }
        if (typeof parsed.avatarUrl === 'string' && parsed.avatarUrl.trim()) {
          bodyAvatar = parsed.avatarUrl.trim();
        }
      }
    } catch {
      // Ignore empty/malformed optional body
    }

    const existingUsers = await db.select().from(users).where(eq(users.uid, decodedToken.uid));

    if (existingUsers.length === 0) {
      const [created] = await db
        .insert(users)
        .values({
          uid: decodedToken.uid,
          email: decodedToken.email || '',
          name: bodyName || decodedToken.name || '',
          avatarUrl: bodyAvatar || decodedToken.picture || '',
        })
        .returning();
      return NextResponse.json({ success: true, user: created });
    }

    // Backfill name or avatar if the existing DB row was missing them.
    const current = existingUsers[0];
    const nextName = (!current.name && (bodyName || decodedToken.name)) || undefined;
    const nextAvatar = (!current.avatarUrl && (bodyAvatar || decodedToken.picture)) || undefined;

    if (nextName || nextAvatar) {
      const [updated] = await db
        .update(users)
        .set({
          ...(nextName ? { name: nextName } : {}),
          ...(nextAvatar ? { avatarUrl: nextAvatar } : {}),
        })
        .where(eq(users.id, current.id))
        .returning();
      return NextResponse.json({ success: true, user: updated });
    }

    return NextResponse.json({ success: true, user: current });
  } catch (error) {
    console.error('Error syncing user:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}
