import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/db';
import {
  expenses,
  tripMembers,
  users,
  expenseSplits,
  expenseAudits,
} from '@/src/db/schema';
import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import {
  apiError,
  findNonMembers,
  parseTripId,
  requireTripMember,
} from '@/src/lib/trip-access';
import { createExpenseSchema, formatZodError } from '@/lib/schemas';
import { convertToBaseCents, getExchangeRate } from '@/lib/exchange-rates';
import { computeExpenseSplits } from '@/lib/expense-service';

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
        exchangeRate: expenses.exchangeRate,
        baseAmountCents: expenses.baseAmountCents,
        date: expenses.date,
        category: expenses.category,
        splitType: expenses.splitType,
        receiptUrl: expenses.receiptUrl,
        createdById: expenses.createdById,
        createdAt: expenses.createdAt,
        paidBy: {
          id: users.id,
          name: users.name,
          email: users.email,
          avatarUrl: users.avatarUrl,
        },
      })
      .from(expenses)
      .innerJoin(users, eq(expenses.paidById, users.id))
      .where(and(eq(expenses.tripId, parsedId.tripId), isNull(expenses.deletedAt)))
      .orderBy(desc(expenses.date), desc(expenses.createdAt));

    const expenseIds = tripExpenses.map((e) => e.id);
    const splitRows =
      expenseIds.length > 0
        ? await db
            .select({
              expenseId: expenseSplits.expenseId,
              userId: expenseSplits.userId,
              amountCents: expenseSplits.amountCents,
              baseAmountCents: expenseSplits.baseAmountCents,
              percentage: expenseSplits.percentage,
              userName: users.name,
              userEmail: users.email,
            })
            .from(expenseSplits)
            .innerJoin(users, eq(expenseSplits.userId, users.id))
            .where(inArray(expenseSplits.expenseId, expenseIds))
        : [];

    const splitsByExpense: Record<number, typeof splitRows> = {};
    for (const row of splitRows) {
      if (!splitsByExpense[row.expenseId]) splitsByExpense[row.expenseId] = [];
      splitsByExpense[row.expenseId].push(row);
    }

    const enriched = tripExpenses.map((ex) => {
      const exSplits = splitsByExpense[ex.id] || [];
      const mySplit = exSplits.find((s) => s.userId === access.user.id);
      const myShareCents = mySplit ? mySplit.baseAmountCents : 0;
      const iPaid = ex.paidBy.id === access.user.id;
      const myNetCents = iPaid ? ex.baseAmountCents - myShareCents : -myShareCents;

      return {
        ...ex,
        splits: exSplits,
        myShareCents,
        myNetCents,
        involved: iPaid || Boolean(mySplit),
      };
    });

    return NextResponse.json({
      expenses: enriched,
      currentUserId: access.user.id,
    });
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
    const expenseCurrency = (currency || baseCurrency).toUpperCase();

    // Determine exchange rate to the trip's base currency.
    let exchangeRate = 1;
    if (expenseCurrency !== baseCurrency) {
      if (clientRate && clientRate > 0) {
        exchangeRate = clientRate;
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

    const newExpense = await db.transaction(async (tx) => {
      const [insertedExpense] = await tx
        .insert(expenses)
        .values({
          tripId: parsedId.tripId,
          description,
          amountCents,
          currency: expenseCurrency,
          exchangeRate,
          baseAmountCents,
          date,
          category,
          paidById,
          createdById: access.user.id,
          receiptUrl: receiptUrl || null,
          splitType,
        })
        .returning();

      await tx.insert(expenseSplits).values(
        splitResult.rows.map((row) => ({
          expenseId: insertedExpense.id,
          userId: row.userId,
          amountCents: row.amountCents,
          baseAmountCents: row.baseAmountCents,
          percentage: row.percentage,
        }))
      );

      await tx.insert(expenseAudits).values({
        expenseId: insertedExpense.id,
        changedById: access.user.id,
        changeType: 'create',
        afterData: insertedExpense,
      });

      return insertedExpense;
    });

    return NextResponse.json({ expense: newExpense }, { status: 201 });
  } catch (error) {
    console.error('Error creating expense:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}
