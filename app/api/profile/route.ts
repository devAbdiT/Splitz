import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/db';
import { users } from '@/src/db/schema';
import { eq } from 'drizzle-orm';
import { apiError, requireUser } from '@/src/lib/trip-access';
import { z } from 'zod';
import { formatZodError } from '@/lib/schemas';

const updateProfileSchema = z.object({
  name: z.string().trim().min(1, 'Name cannot be empty').max(100).optional(),
  defaultCurrency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, 'Use a 3-letter currency code')
    .optional(),
  avatarUrl: z.string().trim().max(500).optional().nullable(),
});

export async function GET(req: NextRequest) {
  const auth = await requireUser(req);
  if ('response' in auth) return auth.response;

  return NextResponse.json({
    profile: {
      id: auth.user.id,
      email: auth.user.email,
      name: auth.user.name,
      avatarUrl: auth.user.avatarUrl,
      defaultCurrency: auth.user.defaultCurrency || 'USD',
    },
  });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireUser(req);
  if ('response' in auth) return auth.response;

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return apiError(400, 'Invalid JSON body', 'INVALID_JSON');
  }

  const parsed = updateProfileSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(400, formatZodError(parsed.error), 'VALIDATION_ERROR');
  }

  try {
    const [updated] = await db
      .update(users)
      .set({
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.defaultCurrency !== undefined
          ? { defaultCurrency: parsed.data.defaultCurrency }
          : {}),
        ...(parsed.data.avatarUrl !== undefined
          ? { avatarUrl: parsed.data.avatarUrl }
          : {}),
      })
      .where(eq(users.id, auth.user.id))
      .returning();

    return NextResponse.json({
      profile: {
        id: updated.id,
        email: updated.email,
        name: updated.name,
        avatarUrl: updated.avatarUrl,
        defaultCurrency: updated.defaultCurrency || 'USD',
      },
    });
  } catch (error) {
    console.error('Error updating profile:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}
