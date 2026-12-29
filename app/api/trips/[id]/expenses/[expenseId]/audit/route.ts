import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/db';
import { expenseAudits, expenses, users } from '@/src/db/schema';
import { and, desc, eq } from 'drizzle-orm';
import { formatAuditSummary } from '@/lib/audit-format';
import { apiError, parseTripId, requireTripMember } from '@/src/lib/trip-access';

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
      .select({ id: expenses.id })
      .from(expenses)
      .where(
        and(
          eq(expenses.id, parsedExpense.tripId),
          eq(expenses.tripId, parsedId.tripId)
        )
      );

    if (!expense) {
      return apiError(404, 'Expense not found', 'NOT_FOUND');
    }

    const rows = await db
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
      .orderBy(desc(expenseAudits.at));

    return NextResponse.json({
      audits: rows.map(formatAuditSummary),
    });
  } catch (error) {
    console.error('Error fetching expense audit trail:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}
