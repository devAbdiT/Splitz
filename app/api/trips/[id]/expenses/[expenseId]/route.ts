import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/db';
import {
  expenses,
  expenseSplits,
  expenseAudits,
  tripMembers,
  users,
} from '@/src/db/schema';
import { and, desc, eq } from 'drizzle-orm';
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
  { params }: { params: Promise<{ id: string; expenseId: string }> }
) {
  const { id, expenseId: rawExpenseId } = await params;
  const parsedId = parseTripId(id);
  if ('response' in parsedId) return parsedId.response;
  const parsedExpense = parseTripId(rawExpenseId);
  if ('response' in parsedExpense) {
    return apiError(400, 'Invalid expense ID', 'INVALID_EXPENSE_ID');
  }

  const access = await requireTripMember(req, parsedId.tripId);
  if ('response' in access) return access.response;

  try {
    const [expense] = await db
      .select()
      .from(expenses)
      .where(
        and(
          eq(expenses.id, parsedExpense.tripId),
          eq(expenses.tripId, parsedId.tripId)
        )
      );

    if (!expense) return apiError(404, 'Expense not found', 'NOT_FOUND');

    const [splits, audits] = await Promise.all([
      db
        .select({
          userId: expenseSplits.userId,
          amountCents: expenseSplits.amountCents,
          percentage: expenseSplits.percentage,
          userName: users.name,
          userEmail: users.email,
        })
        .from(expenseSplits)
        .innerJoin(users, eq(expenseSplits.userId, users.id))
        .where(eq(expenseSplits.expenseId, expense.id)),
      db
        .select({
          id: expenseAudits.id,
          changeType: expenseAudits.changeType,
          at: expenseAudits.at,
          changedByName: users.name,
          changedByEmail: users.email,
        })
        .from(expenseAudits)
        .innerJoin(users, eq(expenseAudits.changedById, users.id))
        .where(eq(expenseAudits.expenseId, expense.id))
        .orderBy(desc(expenseAudits.at)),
    ]);

    return NextResponse.json({ expense, splits, audits });
  } catch (error) {
    console.error('Error fetching expense detail:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; expenseId: string }> }
) {
  const { id, expenseId: rawExpenseId } = await params;
  const parsedId = parseTripId(id);
  if ('response' in parsedId) return parsedId.response;
  const parsedExpense = parseTripId(rawExpenseId);
  if ('response' in parsedExpense) {
    return apiError(400, 'Invalid expense ID', 'INVALID_EXPENSE_ID');
  }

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

    const updated = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(expenses)
        .where(
          and(
            eq(expenses.id, parsedExpense.tripId),
            eq(expenses.tripId, parsedId.tripId)
          )
        );
      if (!existing) return null;

      const [nextExpense] = await tx
        .update(expenses)
        .set({
          description,
          amountCents,
          currency: currency || existing.currency,
          date,
          category,
          paidById,
          splitType,
        })
        .where(eq(expenses.id, existing.id))
        .returning();

      await tx.delete(expenseSplits).where(eq(expenseSplits.expenseId, existing.id));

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
            expenseId: existing.id,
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
            expenseId: existing.id,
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
            expenseId: existing.id,
            userId: s.userId,
            amountCents: s.amountCents,
            percentage: s.percentage,
          }))
        );
      }

      await tx.insert(expenseAudits).values({
        expenseId: existing.id,
        changedById: access.user.id,
        changeType: 'update',
        beforeData: existing,
        afterData: nextExpense,
      });

      return nextExpense;
    });

    if (!updated) return apiError(404, 'Expense not found', 'NOT_FOUND');
    return NextResponse.json({ expense: updated });
  } catch (error) {
    console.error('Error updating expense:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; expenseId: string }> }
) {
  const { id, expenseId: rawExpenseId } = await params;
  const parsedId = parseTripId(id);
  if ('response' in parsedId) return parsedId.response;
  const parsedExpense = parseTripId(rawExpenseId);
  if ('response' in parsedExpense) {
    return apiError(400, 'Invalid expense ID', 'INVALID_EXPENSE_ID');
  }

  const access = await requireTripMember(req, parsedId.tripId);
  if ('response' in access) return access.response;

  try {
    const deleted = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(expenses)
        .where(
          and(
            eq(expenses.id, parsedExpense.tripId),
            eq(expenses.tripId, parsedId.tripId)
          )
        );
      if (!existing) return null;

      await tx.delete(expenseSplits).where(eq(expenseSplits.expenseId, existing.id));
      await tx.delete(expenseAudits).where(eq(expenseAudits.expenseId, existing.id));
      await tx.delete(expenses).where(eq(expenses.id, existing.id));
      return existing;
    });

    if (!deleted) return apiError(404, 'Expense not found', 'NOT_FOUND');
    return NextResponse.json({ success: true, deleted });
  } catch (error) {
    console.error('Error deleting expense:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}
