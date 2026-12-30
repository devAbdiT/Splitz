import { NextRequest, NextResponse } from 'next/server';
import { getExchangeRate } from '@/lib/exchange-rates';
import { apiError, requireUser } from '@/src/lib/trip-access';

export async function GET(req: NextRequest) {
  const auth = await requireUser(req);
  if ('response' in auth) return auth.response;

  const from = (req.nextUrl.searchParams.get('from') || '').trim().toUpperCase();
  const to = (req.nextUrl.searchParams.get('to') || '').trim().toUpperCase();

  if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) {
    return apiError(400, 'Provide valid 3-letter currency codes for from and to', 'INVALID_CURRENCY');
  }

  const result = await getExchangeRate(from, to);
  if (!result) {
    return apiError(
      503,
      'Live exchange rate unavailable. You can enter a rate manually.',
      'RATE_UNAVAILABLE'
    );
  }

  return NextResponse.json({
    from,
    to,
    rate: result.rate,
    source: result.source,
  });
}
