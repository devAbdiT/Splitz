import { NextRequest, NextResponse } from 'next/server';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { db } from '@/src/db';
import {
  expenses,
  expenseSplits,
  settlements,
  tripMembers,
  users,
} from '@/src/db/schema';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { apiError, parseTripId, requireTripMember } from '@/src/lib/trip-access';
import { computeBalances, computeSettlementPlan } from '@/lib/settlement';
import { formatMoney } from '@/lib/money';

// Standard A4 dimensions in points (72 dpi)
const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 44;

const BRAND = rgb(0.357, 0.357, 0.839); // #5B5BD6
const INK = rgb(0.078, 0.086, 0.102); // #14161A
const MUTED = rgb(0.42, 0.447, 0.502); // #6B7280
const GREEN = rgb(0.086, 0.639, 0.29); // #16A34A
const RED = rgb(0.898, 0.282, 0.302); // #E5484D
const BORDER = rgb(0.91, 0.91, 0.89); // #E8E8E3

function safeText(text: string): string {
  // Standard PDF WinAnsi fonts only support Latin-1 characters; replace anything else cleanly.
  return text.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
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
    const currency = access.trip.baseCurrency || 'USD';

    const [members, tripExpenses, tripSplits, tripSettlements] = await Promise.all([
      db
        .select({ id: users.id, name: users.name, email: users.email })
        .from(tripMembers)
        .innerJoin(users, eq(tripMembers.userId, users.id))
        .where(eq(tripMembers.tripId, parsedId.tripId)),
      db
        .select({
          id: expenses.id,
          date: expenses.date,
          description: expenses.description,
          category: expenses.category,
          paidById: expenses.paidById,
          amountCents: expenses.amountCents,
          baseAmountCents: expenses.baseAmountCents,
          currency: expenses.currency,
        })
        .from(expenses)
        .where(and(eq(expenses.tripId, parsedId.tripId), isNull(expenses.deletedAt)))
        .orderBy(desc(expenses.date), desc(expenses.id)),
      db
        .select({
          userId: expenseSplits.userId,
          amountCents: expenseSplits.baseAmountCents,
        })
        .from(expenseSplits)
        .innerJoin(expenses, eq(expenseSplits.expenseId, expenses.id))
        .where(and(eq(expenses.tripId, parsedId.tripId), isNull(expenses.deletedAt))),
      db
        .select({
          id: settlements.id,
          fromUserId: settlements.fromUserId,
          toUserId: settlements.toUserId,
          amountCents: settlements.amountCents,
          status: settlements.status,
          settledAt: settlements.settledAt,
          note: settlements.note,
        })
        .from(settlements)
        .where(eq(settlements.tripId, parsedId.tripId))
        .orderBy(desc(settlements.id)),
    ]);

    const nameOf = (userId: number) => {
      const m = members.find((u) => u.id === userId);
      return safeText(m?.name || m?.email.split('@')[0] || 'Member');
    };

    const netMap = computeBalances(
      members.map((m) => m.id),
      tripExpenses.map((e) => ({ paidById: e.paidById, amountCents: e.baseAmountCents })),
      tripSplits,
      tripSettlements
    );
    const plan = computeSettlementPlan(netMap);
    const totalSpentCents = tripExpenses.reduce((sum, e) => sum + e.baseAmountCents, 0);

    const pdf = await PDFDocument.create();
    const fontRegular = await pdf.embedFont(StandardFonts.Helvetica);
    const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);

    let page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    let y = PAGE_HEIGHT - MARGIN;

    const ensureSpace = (needed: number) => {
      if (y - needed < MARGIN) {
        page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
        y = PAGE_HEIGHT - MARGIN;
      }
    };

    const drawLine = () => {
      page.drawLine({
        start: { x: MARGIN, y },
        end: { x: PAGE_WIDTH - MARGIN, y },
        thickness: 0.75,
        color: BORDER,
      });
    };

    // Header band
    page.drawRectangle({
      x: 0,
      y: PAGE_HEIGHT - 88,
      width: PAGE_WIDTH,
      height: 88,
      color: BRAND,
    });
    page.drawText('LUNCH MONEY  •  TRIP SUMMARY', {
      x: MARGIN,
      y: PAGE_HEIGHT - 34,
      size: 9,
      font: fontBold,
      color: rgb(0.9, 0.9, 1),
    });
    page.drawText(safeText(access.trip.name), {
      x: MARGIN,
      y: PAGE_HEIGHT - 60,
      size: 20,
      font: fontBold,
      color: rgb(1, 1, 1),
    });
    page.drawText(
      `Total spent: ${formatMoney(totalSpentCents, currency)}  |  Base currency: ${currency}  |  Generated ${new Date().toLocaleDateString('en-US')}`,
      {
        x: MARGIN,
        y: PAGE_HEIGHT - 77,
        size: 9,
        font: fontRegular,
        color: rgb(0.92, 0.92, 1),
      }
    );

    y = PAGE_HEIGHT - 118;

    // 1. Member Balances
    page.drawText('Member Balances', { x: MARGIN, y, size: 13, font: fontBold, color: INK });
    y -= 18;
    for (const m of members) {
      ensureSpace(18);
      const net = netMap.get(m.id) ?? 0;
      const label = nameOf(m.id);
      const val =
        net > 0
          ? `+${formatMoney(net, currency)} (owed)`
          : net < 0
          ? `-${formatMoney(Math.abs(net), currency)} (owes)`
          : `${formatMoney(0, currency)} (settled)`;
      page.drawText(label, { x: MARGIN, y, size: 10, font: fontRegular, color: INK });
      page.drawText(val, {
        x: PAGE_WIDTH - MARGIN - fontBold.widthOfTextAtSize(val, 10),
        y,
        size: 10,
        font: fontBold,
        color: net > 0 ? GREEN : net < 0 ? RED : MUTED,
      });
      y -= 16;
    }

    y -= 8;
    drawLine();
    y -= 22;

    // 2. Settlement Plan
    page.drawText(
      `Settlement Plan (${plan.transferCount} ${plan.transferCount === 1 ? 'payment' : 'payments'}, ${plan.strategy})`,
      { x: MARGIN, y, size: 13, font: fontBold, color: INK }
    );
    y -= 18;
    if (plan.transfers.length === 0) {
      page.drawText('All settled up — no payments needed.', {
        x: MARGIN,
        y,
        size: 10,
        font: fontRegular,
        color: GREEN,
      });
      y -= 16;
    } else {
      for (const t of plan.transfers) {
        ensureSpace(18);
        const left = `${nameOf(t.fromUserId)}  ->  ${nameOf(t.toUserId)}`;
        const amt = formatMoney(t.amountCents, currency);
        page.drawText(left, { x: MARGIN, y, size: 10, font: fontRegular, color: INK });
        page.drawText(amt, {
          x: PAGE_WIDTH - MARGIN - fontBold.widthOfTextAtSize(amt, 10),
          y,
          size: 10,
          font: fontBold,
          color: INK,
        });
        y -= 16;
      }
    }

    y -= 8;
    drawLine();
    y -= 22;

    // 3. Itemized Expenses Table
    page.drawText(`Expenses (${tripExpenses.length})`, {
      x: MARGIN,
      y,
      size: 13,
      font: fontBold,
      color: INK,
    });
    y -= 18;

    const colDate = MARGIN;
    const colDesc = MARGIN + 72;
    const colPayer = MARGIN + 305;
    const colAmtRight = PAGE_WIDTH - MARGIN;

    page.drawText('Date', { x: colDate, y, size: 9, font: fontBold, color: MUTED });
    page.drawText('Description', { x: colDesc, y, size: 9, font: fontBold, color: MUTED });
    page.drawText('Paid By', { x: colPayer, y, size: 9, font: fontBold, color: MUTED });
    const amtHdr = 'Amount';
    page.drawText(amtHdr, {
      x: colAmtRight - fontBold.widthOfTextAtSize(amtHdr, 9),
      y,
      size: 9,
      font: fontBold,
      color: MUTED,
    });
    y -= 8;
    drawLine();
    y -= 14;

    for (const ex of tripExpenses) {
      ensureSpace(18);
      page.drawText(ex.date, { x: colDate, y, size: 9, font: fontRegular, color: MUTED });
      const desc = safeText(
        ex.description.length > 38 ? `${ex.description.slice(0, 35)}...` : ex.description
      );
      page.drawText(desc, { x: colDesc, y, size: 9, font: fontRegular, color: INK });
      page.drawText(nameOf(ex.paidById).slice(0, 18), {
        x: colPayer,
        y,
        size: 9,
        font: fontRegular,
        color: MUTED,
      });
      const amtStr = `${formatMoney(ex.amountCents, ex.currency)} ${ex.currency}`;
      page.drawText(amtStr, {
        x: colAmtRight - fontRegular.widthOfTextAtSize(amtStr, 9),
        y,
        size: 9,
        font: fontRegular,
        color: INK,
      });
      y -= 15;
    }

    // 4. Settlement History
    if (tripSettlements.length > 0) {
      y -= 10;
      ensureSpace(40);
      drawLine();
      y -= 22;
      page.drawText('Settlement History', { x: MARGIN, y, size: 13, font: fontBold, color: INK });
      y -= 18;
      for (const st of tripSettlements) {
        ensureSpace(16);
        const desc = `${nameOf(st.fromUserId)} paid ${nameOf(st.toUserId)} [${st.status}]${
          st.note ? ` - ${safeText(st.note).slice(0, 28)}` : ''
        }`;
        const amt = formatMoney(st.amountCents, currency);
        page.drawText(desc, { x: MARGIN, y, size: 9, font: fontRegular, color: INK });
        page.drawText(amt, {
          x: PAGE_WIDTH - MARGIN - fontRegular.widthOfTextAtSize(amt, 9),
          y,
          size: 9,
          font: fontRegular,
          color: st.status === 'settled' ? GREEN : MUTED,
        });
        y -= 15;
      }
    }

    const pdfBytes = await pdf.save();
    const fileName = `${access.trip.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-summary.pdf`;

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${fileName}"`,
      },
    });
  } catch (error) {
    console.error('Error generating PDF export:', error);
    return apiError(500, 'Could not generate PDF export', 'PDF_ERROR');
  }
}
