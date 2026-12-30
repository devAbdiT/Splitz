import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/db';
import {
  expenses,
  expenseSplits,
  expenseAudits,
  tripMembers,
  users,
} from '@/src/db/schema';
import { and, desc, eq, isNull } from 'drizzle-orm';
import {
  apiError,
  findNonMembers,
  parseTripId,
  requireTripMember,
} from '@/src/lib/trip-access';
import { createExpenseSchema, formatZodError } from '@/lib/schemas';
import { convertToBaseCents, getExchangeRate } from '@/lib/exchange-rates';
import { computeExpenseSplits } from '@/lib/expense-service';
import { formatAuditSummary } from '@/lib/audit-format';

function canModifyExpense(
  existing: { createdById: number | null; paidById: number },
  userId: number,
  role: string
) {
  if (role === 'admin') return true;
  if (existing.createdById !== null) return existing.createdById === userId;
  // Legacy rows created before createdById existed fall back to payer.
  return existing.paidById === userId;
}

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
          eq(expenses.tripId, parsedId.tripId),
          isNull(expenses.deletedAt)
        )
      );

    if (!expense) return apiError(404, 'Expense not found', 'NOT_FOUND');

    const [splits, rawAudits] = await Promise.all([
      db
        .select({
          userId: expenseSplits.userId,
          amountCents: expenseSplits.amountCents,
          baseAmountCents: expenseSplits.baseAmountCents,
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
          beforeData: expenseAudits.beforeData,
          afterData: expenseAudits.afterData,
          at: expenseAudits.at,
          changedByName: users.name,
          changedByEmail: users.email,
        })
        .from(expenseAudits)
        .innerJoin(users, eq(expenseAudits.changedById, users.id))
        .where(eq(expenseAudits.expenseId, expense.id))
        .orderBy(desc(expenseAudits.at)),
    ]);

    return NextResponse.json({
      expense,
      splits,
      audits: rawAudits.map(formatAuditSummary),
    });
  } catch (error) {
    console.error('Error fetching expense detail:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}

async function handleUpdate(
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
    exchangeRate: clientRate,
    receiptUrl,
    date,
    category,
    paidById,
    splitType,
    participantIds,
    splits,
  } = parsed.data;

  try {
    const [existing] = await db
      .select()
      .from(expenses)
      .where(
        and(
          eq(expenses.id, parsedExpense.tripId),
          eq(expenses.tripId, parsedId.tripId),
          isNull(expenses.deletedAt)
        )
      );

    if (!existing) return apiError(404, 'Expense not found', 'NOT_FOUND');

    if (!canModifyExpense(existing, access.user.id, access.role)) {
      return apiError(
        403,
        'Only the expense creator or a trip admin can edit this expense',
        'FORBIDDEN'
      );
    }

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

    const baseCurrency = (access.trip.baseCurrency || 'USD').toUpperCase();
    const expenseCurrency = (currency || existing.currency || baseCurrency).toUpperCase();

    let exchangeRate = 1;
    if (expenseCurrency !== baseCurrency) {
      if (clientRate && clientRate > 0) {
        exchangeRate = clientRate;
      } else if (existing.currency === expenseCurrency && existing.exchangeRate) {
        exchangeRate = existing.exchangeRate;
      } else {
        const fetched = await getExchangeRate(expenseCurrency, baseCurrency);
        if (!fetched) {
          return apiError(
            400,
            `Could not fetch exchange rate for ${expenseCurrency} to ${baseCurrency}. Provide exchangeRate manually.`,
            'RATE_REQUIRED'
          );
        }
        exchangeRate = fetched.rate;
      }
    }

    const baseAmountCents = convertToBaseCents(amountCents, exchangeRate);

    const allMembers = await db
      .select({ userId: tripMembers.userId })
      .from(tripMembers)
      .where(eq(tripMembers.tripId, parsedId.tripId));

    const splitResult = computeExpenseSplits({
      amountCents,
      baseAmountCents,
      splitType,
      participantIds,
      allMemberIds: allMembers.map((m) => m.userId),
      splits,
    });

    if (!splitResult.ok) {
      return apiError(400, splitResult.error, 'VALIDATION_ERROR');
    }

    const updated = await db.transaction(async (tx) => {
      const [nextExpense] = await tx
        .update(expenses)
        .set({
          description,
          amountCents,
          currency: expenseCurrency,
          exchangeRate,
          baseAmountCents,
          date,
          category,
          paidById,
          receiptUrl: receiptUrl !== undefined ? receiptUrl : existing.receiptUrl,
          splitType,
        })
        .where(eq(expenses.id, existing.id))
        .returning();

      await tx.delete(expenseSplits).where(eq(expenseSplits.expenseId, existing.id));
      await tx.insert(expenseSplits).values(
        splitResult.rows.map((row) => ({
          expenseId: existing.id,
          userId: row.userId,
          amountCents: row.amountCents,
          baseAmountCents: row.baseAmountCents,
          percentage: row.percentage,
        }))
      );

      await tx.insert(expenseAudits).values({
        expenseId: existing.id,
        changedById: access.user.id,
        changeType: 'update',
        beforeData: existing,
        afterData: nextExpense,
      });

      return nextExpense;
    });

    return NextResponse.json({ expense: updated });
  } catch (error) {
    console.error('Error updating expense:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}

export const PUT = handleUpdate;
export const PATCH = handleUpdate;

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
    const [existing] = await db
      .select()
      .from(expenses)
      .where(
        and(
          eq(expenses.id, parsedExpense.tripId),
          eq(expenses.tripId, parsedId.tripId),
          isNull(expenses.deletedAt)
        )
      );

    if (!existing) return apiError(404, 'Expense not found', 'NOT_FOUND');

    if (!canModifyExpense(existing, access.user.id, access.role)) {
      return apiError(
        403,
        'Only the expense creator or a trip admin can delete this expense',
        'FORBIDDEN'
      );
    }

    // Soft delete so audit history remains visible while balances ignore this row.
    const deleted = await db.transaction(async (tx) => {
      const [softDeleted] = await tx
        .update(expenses)
        .set({ deletedAt: new Date() })
        .where(eq(expenses.id, existing.id))
        .returning();

      await tx.insert(expenseAudits).values({
        expenseId: existing.id,
        changedById: access.user.id,
        changeType: 'delete',
        beforeData: existing,
        afterData: softDeleted,
      });

      return softDeleted;
    });

    return NextResponse.json({ success: true, deleted });
  } catch (error) {
    console.error('Error deleting expense:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}
