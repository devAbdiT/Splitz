import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/src/lib/auth-server';
import { db } from '@/src/db';
import { tripMembers, trips } from '@/src/db/schema';
import { and, eq, isNull } from 'drizzle-orm';

/**
 * Standard JSON error response used by every API route:
 * { error: string, code?: string }
 */
export function apiError(status: number, error: string, code?: string) {
  return NextResponse.json(code ? { error, code } : { error }, { status });
}

/**
 * Parse a numeric trip ID from a route param string.
 * Returns a positive integer or a 400 NextResponse.
 */
export function parseTripId(rawId: string): { tripId: number } | { response: NextResponse } {
  if (!/^\d+$/.test(rawId)) {
    return { response: apiError(400, 'Invalid trip ID', 'INVALID_TRIP_ID') };
  }
  const tripId = parseInt(rawId, 10);
  if (!Number.isSafeInteger(tripId) || tripId <= 0) {
    return { response: apiError(400, 'Invalid trip ID', 'INVALID_TRIP_ID') };
  }
  return { tripId };
}

/**
 * Require a valid Firebase-authenticated user that exists in our Postgres `users` table.
 */
export async function requireUser(req: NextRequest): Promise<
  | { response: NextResponse }
  | { user: NonNullable<Awaited<ReturnType<typeof getAuthenticatedUser>>> }
> {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return { response: apiError(401, 'Unauthorized', 'UNAUTHORIZED') };
  }
  return { user };
}

/**
 * Require that the caller is authenticated AND a member of a non-archived trip.
 */
export async function requireTripMember(req: NextRequest, tripId: number): Promise<
  | { response: NextResponse }
  | {
      user: NonNullable<Awaited<ReturnType<typeof getAuthenticatedUser>>>;
      trip: typeof trips.$inferSelect;
      role: string;
    }
> {
  const authResult = await requireUser(req);
  if ('response' in authResult) return authResult;

  const rows = await db
    .select({
      trip: trips,
      role: tripMembers.role,
    })
    .from(trips)
    .innerJoin(tripMembers, eq(trips.id, tripMembers.tripId))
    .where(
      and(
        eq(trips.id, tripId),
        eq(tripMembers.userId, authResult.user.id),
        isNull(trips.archivedAt)
      )
    );

  if (rows.length === 0) {
    return {
      response: apiError(404, 'Trip not found or you are not a member', 'NOT_FOUND_OR_FORBIDDEN'),
    };
  }

  return {
    user: authResult.user,
    trip: rows[0].trip,
    role: rows[0].role,
  };
}

/**
 * Require that the caller is authenticated AND an admin of a non-archived trip.
 */
export async function requireTripAdmin(req: NextRequest, tripId: number) {
  const memberResult = await requireTripMember(req, tripId);
  if ('response' in memberResult) return memberResult;

  if (memberResult.role !== 'admin') {
    return {
      response: apiError(403, 'Only trip admins can perform this action', 'FORBIDDEN'),
    };
  }

  return memberResult;
}

/**
 * Check whether every userId in the provided list is a member of `tripId`.
 * Returns the list of non-member IDs (empty array if all are valid members).
 */
export async function findNonMembers(tripId: number, userIds: number[]): Promise<number[]> {
  const uniqueIds = Array.from(new Set(userIds));
  if (uniqueIds.length === 0) return [];

  const members = await db
    .select({ userId: tripMembers.userId })
    .from(tripMembers)
    .where(eq(tripMembers.tripId, tripId));

  const memberSet = new Set(members.map((m) => m.userId));
  return uniqueIds.filter((id) => !memberSet.has(id));
}
