import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/db';
import {
  users,
  tripMembers,
  expenses,
  expenseSplits,
  settlements,
} from '@/src/db/schema';
import { and, eq, isNull } from 'drizzle-orm';
import {
  apiError,
  parseTripId,
  requireTripMember,
} from '@/src/lib/trip-access';
import { formatZodError, memberActionSchema } from '@/lib/schemas';
import { computeBalances } from '@/lib/settlement';
import { formatMoney } from '@/lib/money';

async function getMemberNetBalanceCents(tripId: number, userId: number): Promise<number> {
  const [members, tripExpenses, tripSplits, tripSettlements] = await Promise.all([
    db
      .select({ userId: tripMembers.userId })
      .from(tripMembers)
      .where(eq(tripMembers.tripId, tripId)),
    db
      .select({
        paidById: expenses.paidById,
        amountCents: expenses.baseAmountCents,
      })
      .from(expenses)
      .where(and(eq(expenses.tripId, tripId), isNull(expenses.deletedAt))),
    db
      .select({
        userId: expenseSplits.userId,
        amountCents: expenseSplits.baseAmountCents,
      })
      .from(expenseSplits)
      .innerJoin(expenses, eq(expenseSplits.expenseId, expenses.id))
      .where(and(eq(expenses.tripId, tripId), isNull(expenses.deletedAt))),
    db
      .select({
        fromUserId: settlements.fromUserId,
        toUserId: settlements.toUserId,
        amountCents: settlements.amountCents,
        status: settlements.status,
      })
      .from(settlements)
      .where(eq(settlements.tripId, tripId)),
  ]);

  const netMap = computeBalances(
    members.map((m) => m.userId),
    tripExpenses,
    tripSplits,
    tripSettlements
  );
  return netMap.get(userId) ?? 0;
}

async function countAdmins(tripId: number): Promise<number> {
  const admins = await db
    .select({ id: tripMembers.id })
    .from(tripMembers)
    .where(and(eq(tripMembers.tripId, tripId), eq(tripMembers.role, 'admin')));
  return admins.length;
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const parsedId = parseTripId(id);
  if ('response' in parsedId) return parsedId.response;

  const access = await requireTripMember(req, parsedId.tripId);
  if ('response' in access) return access.response;

  try {
    const members = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        avatarUrl: users.avatarUrl,
        role: tripMembers.role,
        joinedAt: tripMembers.joinedAt,
      })
      .from(tripMembers)
      .innerJoin(users, eq(tripMembers.userId, users.id))
      .where(eq(tripMembers.tripId, parsedId.tripId))
      .orderBy(tripMembers.joinedAt);

    return NextResponse.json({ members });
  } catch (error) {
    console.error('Error fetching members:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const parsedId = parseTripId(id);
  if ('response' in parsedId) return parsedId.response;

  // Allow any trip member here so `action: 'leave'` works; admin checks happen below.
  const access = await requireTripMember(req, parsedId.tripId);
  if ('response' in access) return access.response;

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return apiError(400, 'Invalid JSON body', 'INVALID_JSON');
  }

  const parsed = memberActionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(400, formatZodError(parsed.error), 'VALIDATION_ERROR');
  }

  const data = parsed.data;
  const baseCurrency = access.trip.baseCurrency || 'USD';

  try {
    // 1. Leave trip (any member)
    if (data.action === 'leave') {
      if (access.role === 'admin' && (await countAdmins(parsedId.tripId)) <= 1) {
        return apiError(
          409,
          'You are the last admin. Promote someone else before leaving.',
          'LAST_ADMIN'
        );
      }

      const netCents = await getMemberNetBalanceCents(parsedId.tripId, access.user.id);
      if (netCents !== 0) {
        const direction = netCents > 0 ? 'are owed' : 'owe';
        return apiError(
          409,
          `Settle up before leaving (you ${direction} ${formatMoney(Math.abs(netCents), baseCurrency)}).`,
          'NON_ZERO_BALANCE'
        );
      }

      await db
        .delete(tripMembers)
        .where(
          and(
            eq(tripMembers.tripId, parsedId.tripId),
            eq(tripMembers.userId, access.user.id)
          )
        );
      return NextResponse.json({ success: true });
    }

    // All remaining actions require admin role.
    if (access.role !== 'admin') {
      return apiError(403, 'Only trip admins can manage members', 'FORBIDDEN');
    }

    // 2. Promote / demote admin
    if (data.action === 'updateRole') {
      const [target] = await db
        .select()
        .from(tripMembers)
        .where(
          and(
            eq(tripMembers.tripId, parsedId.tripId),
            eq(tripMembers.userId, data.userId)
          )
        );

      if (!target) {
        return apiError(404, 'Member not found in this trip', 'MEMBER_NOT_FOUND');
      }

      if (target.role === 'admin' && data.role === 'member') {
        if ((await countAdmins(parsedId.tripId)) <= 1) {
          return apiError(
            409,
            'Cannot demote the last admin. Promote another member first.',
            'LAST_ADMIN'
          );
        }
      }

      const [updated] = await db
        .update(tripMembers)
        .set({ role: data.role })
        .where(eq(tripMembers.id, target.id))
        .returning();

      return NextResponse.json({ member: updated });
    }

    // 3. Remove member
    if (data.userId === access.user.id) {
      return apiError(400, 'Use "Leave trip" to remove yourself', 'USE_LEAVE');
    }

    const [target] = await db
      .select()
      .from(tripMembers)
      .where(
        and(
          eq(tripMembers.tripId, parsedId.tripId),
          eq(tripMembers.userId, data.userId)
        )
      );

    if (!target) {
      return apiError(404, 'Member not found in this trip', 'MEMBER_NOT_FOUND');
    }

    if (target.role === 'admin' && (await countAdmins(parsedId.tripId)) <= 1) {
      return apiError(409, 'Cannot remove the last admin.', 'LAST_ADMIN');
    }

    const netCents = await getMemberNetBalanceCents(parsedId.tripId, data.userId);
    if (netCents !== 0) {
      const direction = netCents > 0 ? 'is owed' : 'owes';
      return apiError(
        409,
        `Cannot remove a member with a non-zero balance (${direction} ${formatMoney(Math.abs(netCents), baseCurrency)}). Settle up first.`,
        'NON_ZERO_BALANCE'
      );
    }

    await db.delete(tripMembers).where(eq(tripMembers.id, target.id));
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error updating member:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}
