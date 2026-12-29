import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/db';
import { expenses, tripMembers, users, expenseSplits } from '@/src/db/schema';
import { eq, desc } from 'drizzle-orm';
import {
  apiError,
  findNonMembers,
  parseTripId,
  requireTripMember,
} from '@/src/lib/trip-access';
import { createExpenseSchema, formatZodError } from '@/lib/schemas';
import {
  splitEvenly,
  validateCustomSplit,
  validatePercentageSplit,
} from '@/lib/money';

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
    const tripExpenses = await db
      .select({
        id: expenses.id,
        description: expenses.description,
        amountCents: expenses.amountCents,
        currency: expenses.currency,
        date: expenses.date,
        category: expenses.category,
        splitType: expenses.splitType,
        createdAt: expenses.createdAt,
        paidBy: {
          id: users.id,
          name: users.name,
          email: users.email,
        },
      })
      .from(expenses)
      .innerJoin(users, eq(expenses.paidById, users.id))
      .where(eq(expenses.tripId, parsedId.tripId))
      .orderBy(desc(expenses.createdAt));

    return NextResponse.json({ expenses: tripExpenses });
  } catch (error) {
    console.error('Error fetching expenses:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const parsedId = parseTripId(id);
  if ('response' in parsedId) return parsedId.response;

  const access = await requireTripMember(req, parsedId.tripId);
  if ('response' in access) return access.response;

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return apiError(400, 'Invalid JSON body', 'INVALID_JSON');
  }

  const parsed = createExpenseSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(400, formatZodError(parsed.error), 'VALIDATION_ERROR');
  }

  const {
    description,
    amountCents,
    currency,
    date,
    category,
    paidById,
    splitType,
    participantIds,
    splits,
  } = parsed.data;

  try {
    // Security check: paidById AND every split/participant userId MUST belong to this trip.
    const referencedUserIds = [
      paidById,
      ...(participantIds || []),
      ...(splits ? splits.map((s) => s.userId) : []),
    ];
    const nonMembers = await findNonMembers(parsedId.tripId, referencedUserIds);
    if (nonMembers.length > 0) {
      return apiError(
        400,
        'Payer and all split participants must be members of this trip',
        'NON_MEMBER_USER'
      );
    }

    const newExpense = await db.transaction(async (tx) => {
      // 1. Create the expense record (in integer cents).
      const [insertedExpense] = await tx
        .insert(expenses)
        .values({
          tripId: parsedId.tripId,
          description,
          amountCents,
          currency: currency || access.trip.baseCurrency || 'USD',
          date,
          category,
          paidById,
          splitType,
        })
        .returning();

      // 2. Build split rows in integer cents so they ALWAYS sum to amountCents.
      if (splitType === 'equal') {
        let targetUserIds: number[];
        if (participantIds && participantIds.length > 0) {
          targetUserIds = Array.from(new Set(participantIds));
        } else {
          const allMembers = await tx
            .select({ userId: tripMembers.userId })
            .from(tripMembers)
            .where(eq(tripMembers.tripId, parsedId.tripId));
          targetUserIds = allMembers.map((m) => m.userId);
        }

        const shares = splitEvenly(amountCents, targetUserIds.length);
        await tx.insert(expenseSplits).values(
          targetUserIds.map((userId, idx) => ({
            expenseId: insertedExpense.id,
            userId,
            amountCents: shares[idx],
          }))
        );
      } else if (splitType === 'custom' && splits) {
        const check = validateCustomSplit(
          amountCents,
          splits.map((s) => ({ userId: s.userId, amountCents: s.amountCents ?? 0 }))
        );
        if (!check.valid) throw new Error(check.error);

        await tx.insert(expenseSplits).values(
          check.data.map((s) => ({
            expenseId: insertedExpense.id,
            userId: s.userId,
            amountCents: s.amountCents,
          }))
        );
      } else if (splitType === 'percentage' && splits) {
        const check = validatePercentageSplit(
          amountCents,
          splits.map((s) => ({ userId: s.userId, percentage: s.percentage ?? 0 }))
        );
        if (!check.valid) throw new Error(check.error);

        await tx.insert(expenseSplits).values(
          check.data.map((s) => ({
            expenseId: insertedExpense.id,
            userId: s.userId,
            amountCents: s.amountCents,
            percentage: s.percentage,
          }))
        );
      }

      return insertedExpense;
    });

    return NextResponse.json({ expense: newExpense }, { status: 201 });
  } catch (error) {
    console.error('Error creating expense:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}
