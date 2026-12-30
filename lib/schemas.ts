import { z } from 'zod';
import {
  MAX_AMOUNT_CENTS,
  validateCustomSplit,
  validatePercentageSplit,
} from './money';

export const TRIP_TYPES = ['Travel', 'Event', 'House', 'Roommates', 'Couple', 'Other'] as const;
export const EXPENSE_CATEGORIES = [
  'General',
  'Food',
  'Transport',
  'Lodging',
  'Activity',
  'Groceries',
  'Utilities',
  'Shopping',
  'Other',
] as const;
export const SPLIT_TYPES = ['equal', 'custom', 'percentage'] as const;

const currencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, 'Currency must be a 3-letter ISO code (e.g. USD)');

// Strict YYYY-MM-DD validation (also checks that it's a real calendar date like not 2025-02-31).
const dateStringSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format')
  .refine((val) => {
    const [year, month, day] = val.split('-').map(Number);
    const d = new Date(Date.UTC(year, month - 1, day));
    return (
      d.getUTCFullYear() === year &&
      d.getUTCMonth() === month - 1 &&
      d.getUTCDate() === day
    );
  }, 'Date must be a valid calendar date');

const amountCentsSchema = z
  .number({ error: 'Amount must be a number in cents' })
  .int('Amount must be an integer number of cents')
  .positive('Amount must be greater than zero')
  .max(MAX_AMOUNT_CENTS, 'Amount exceeds the maximum allowed limit');

const positiveIdSchema = z
  .number({ error: 'ID must be a number' })
  .int('ID must be a whole number')
  .positive('ID must be positive');

// ---------------------------------------------------------------------------
// Trips
// ---------------------------------------------------------------------------
export const createTripSchema = z.object({
  name: z.string().trim().min(1, 'Trip name is required').max(100, 'Trip name is too long'),
  description: z.string().trim().max(500, 'Description is too long').optional().nullable(),
  type: z.enum(TRIP_TYPES).optional().default('Travel'),
  baseCurrency: currencySchema.optional().default('USD'),
});

export const updateTripSchema = z
  .object({
    name: z.string().trim().min(1, 'Trip name cannot be empty').max(100).optional(),
    description: z.string().trim().max(500).optional().nullable(),
    type: z.enum(TRIP_TYPES).optional(),
    baseCurrency: currencySchema.optional(),
    coverImageUrl: z.string().trim().url('Cover image URL must be valid').max(1500).optional().nullable(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one field to update',
  });

// ---------------------------------------------------------------------------
// Expenses
// ---------------------------------------------------------------------------
const splitEntrySchema = z.object({
  userId: positiveIdSchema,
  amountCents: z.number().int().min(0).max(MAX_AMOUNT_CENTS).optional(),
  percentage: z.number().finite().min(0).max(100).optional(),
});

const expenseBaseSchema = z.object({
  description: z.string().trim().min(1, 'Description is required').max(200, 'Description is too long'),
  amountCents: amountCentsSchema,
  currency: currencySchema.optional().default('USD'),
  exchangeRate: z.number().finite().positive('Exchange rate must be positive').max(100_000).optional(),
  receiptUrl: z.string().trim().url('Receipt URL must be valid').max(1500).optional().nullable(),
  date: dateStringSchema,
  category: z.enum(EXPENSE_CATEGORIES).optional().default('General'),
  paidById: positiveIdSchema,
  splitType: z.enum(SPLIT_TYPES).optional().default('equal'),
  // Optional list of member IDs participating in an equal split (defaults to all members).
  participantIds: z.array(positiveIdSchema).min(1).optional(),
  // Used for custom and percentage splits.
  splits: z.array(splitEntrySchema).optional(),
});

export const createExpenseSchema = expenseBaseSchema.superRefine((data, ctx) => {
  if (data.splitType === 'custom') {
    if (!data.splits || data.splits.length === 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'Custom split requires a list of splits',
        path: ['splits'],
      });
      return;
    }
    const mapped = data.splits.map((s) => ({
      userId: s.userId,
      amountCents: s.amountCents ?? -1,
    }));
    const check = validateCustomSplit(data.amountCents, mapped);
    if (!check.valid) {
      ctx.addIssue({ code: 'custom', message: check.error, path: ['splits'] });
    }
  }

  if (data.splitType === 'percentage') {
    if (!data.splits || data.splits.length === 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'Percentage split requires a list of splits',
        path: ['splits'],
      });
      return;
    }
    const mapped = data.splits.map((s) => ({
      userId: s.userId,
      percentage: s.percentage ?? -1,
    }));
    const check = validatePercentageSplit(data.amountCents, mapped);
    if (!check.valid) {
      ctx.addIssue({ code: 'custom', message: check.error, path: ['splits'] });
    }
  }
});

export const updateExpenseSchema = expenseBaseSchema.partial();

// ---------------------------------------------------------------------------
// Settlements
// ---------------------------------------------------------------------------
export const createSettlementSchema = z
  .object({
    fromUserId: positiveIdSchema,
    toUserId: positiveIdSchema,
    amountCents: amountCentsSchema,
    note: z.string().trim().max(300, 'Note is too long').optional().nullable(),
  })
  .refine((data) => data.fromUserId !== data.toUserId, {
    message: 'Payer and receiver must be different people',
    path: ['toUserId'],
  });

export const settlementActionSchema = z.object({
  action: z.enum(['confirm', 'cancel']),
});

// ---------------------------------------------------------------------------
// Invites & Members
// ---------------------------------------------------------------------------
export const inviteActionSchema = z.object({
  regenerate: z.boolean().optional().default(false),
});

export const memberActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('updateRole'),
    userId: positiveIdSchema,
    role: z.enum(['admin', 'member']),
  }),
  z.object({
    action: z.literal('remove'),
    userId: positiveIdSchema,
  }),
  z.object({
    action: z.literal('leave'),
  }),
]);

/**
 * Helper to turn a ZodError into a single clean, beginner-readable message.
 */
export function formatZodError(error: z.ZodError): string {
  const first = error.issues[0];
  if (!first) return 'Invalid request body';
  const field = first.path.length > 0 ? `${first.path.join('.')}: ` : '';
  return `${field}${first.message}`;
}
