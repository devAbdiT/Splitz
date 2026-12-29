import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/db';
import { trips, tripMembers, invites, users } from '@/src/db/schema';
import { eq, and, gt } from 'drizzle-orm';
import { apiError, requireUser } from '@/src/lib/trip-access';

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;

  try {
    const inviteData = await db
      .select({
        tripName: trips.name,
        tripDescription: trips.description,
        tripType: trips.type,
        tripId: trips.id,
        archivedAt: trips.archivedAt,
      })
      .from(invites)
      .innerJoin(trips, eq(invites.tripId, trips.id))
      .where(and(eq(invites.token, token), gt(invites.expiresAt, new Date())));

    if (inviteData.length === 0) {
      return apiError(404, 'Invite not found or expired', 'INVITE_INVALID');
    }

    if (inviteData[0].archivedAt) {
      return apiError(410, 'This trip has been archived and cannot be joined', 'TRIP_ARCHIVED');
    }

    const { tripId, tripName, tripDescription, tripType } = inviteData[0];

    const members = await db
      .select({
        id: users.id,
        name: users.name,
        avatarUrl: users.avatarUrl,
      })
      .from(tripMembers)
      .innerJoin(users, eq(tripMembers.userId, users.id))
      .where(eq(tripMembers.tripId, tripId))
      .limit(6);

    return NextResponse.json({
      trip: { tripId, tripName, tripDescription, tripType, members },
    });
  } catch (error) {
    console.error('Error fetching invite:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;

  const auth = await requireUser(req);
  if ('response' in auth) return auth.response;

  try {
    const inviteData = await db
      .select({
        tripId: invites.tripId,
        archivedAt: trips.archivedAt,
      })
      .from(invites)
      .innerJoin(trips, eq(invites.tripId, trips.id))
      .where(and(eq(invites.token, token), gt(invites.expiresAt, new Date())));

    if (inviteData.length === 0) {
      return apiError(404, 'Invite not found or expired', 'INVITE_INVALID');
    }

    if (inviteData[0].archivedAt) {
      return apiError(410, 'This trip has been archived and cannot be joined', 'TRIP_ARCHIVED');
    }

    const tripId = inviteData[0].tripId;

    await db
      .insert(tripMembers)
      .values({
        tripId,
        userId: auth.user.id,
        role: 'member',
      })
      .onConflictDoNothing({ target: [tripMembers.tripId, tripMembers.userId] });

    return NextResponse.json({ success: true, tripId });
  } catch (error) {
    console.error('Error accepting invite:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}
