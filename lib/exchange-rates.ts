/**
 * Exchange rate fetcher with 12-hour server-side in-memory cache.
 * Uses the free Frankfurter API (no API key required).
 */

const CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

interface CacheEntry {
  rate: number;
  fetchedAt: number;
}

const rateCache = new Map<string, CacheEntry>();

export function clearExchangeRateCache() {
  rateCache.clear();
}

export async function getExchangeRate(
  fromCurrency: string,
  toCurrency: string
): Promise<{ rate: number; source: 'identity' | 'cache' | 'live' } | null> {
  const from = fromCurrency.trim().toUpperCase();
  const to = toCurrency.trim().toUpperCase();

  if (from === to) {
    return { rate: 1, source: 'identity' };
  }

  const key = `${from}->${to}`;
  const cached = rateCache.get(key);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return { rate: cached.rate, source: 'cache' };
  }

  try {
    const res = await fetch(
      `https://api.frankfurter.app/latest?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      { signal: AbortSignal.timeout(5000) }
    );
    if (!res.ok) return null;

    const data = (await res.json()) as { rates?: Record<string, number> };
    const rate = data.rates?.[to];
    if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) {
      return null;
    }

    rateCache.set(key, { rate, fetchedAt: Date.now() });
    return { rate, source: 'live' };
  } catch {
    return null;
  }
}

/**
 * Convert integer cents in the expense currency into integer cents in the trip's base currency.
 */
export function convertToBaseCents(amountCents: number, exchangeRate: number): number {
  if (!Number.isInteger(amountCents) || amountCents < 0) {
    throw new Error('amountCents must be a non-negative integer');
  }
  if (!Number.isFinite(exchangeRate) || exchangeRate <= 0) {
    throw new Error('exchangeRate must be a positive finite number');
  }
  return Math.round(amountCents * exchangeRate);
}
