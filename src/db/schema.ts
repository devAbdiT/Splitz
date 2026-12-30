import { relations } from 'drizzle-orm';
import {
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  doublePrecision,
  json,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(), // Firebase Auth UID
  email: text('email').notNull(),
  name: text('name'),
  avatarUrl: text('avatar_url'),
  defaultCurrency: text('default_currency').default('USD'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const trips = pgTable('trips', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description'),
  type: text('type').default('Travel').notNull(),
  coverImageUrl: text('cover_image_url'),
  baseCurrency: text('base_currency').default('USD'),
  archivedAt: timestamp('archived_at'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const tripMembers = pgTable(
  'trip_members',
  {
    id: serial('id').primaryKey(),
    tripId: integer('trip_id').references(() => trips.id).notNull(),
    userId: integer('user_id').references(() => users.id).notNull(),
    role: text('role').notNull().default('member'), // admin, member
    joinedAt: timestamp('joined_at').defaultNow(),
  },
  (table) => [
    uniqueIndex('trip_members_trip_user_unique').on(table.tripId, table.userId),
    index('trip_members_trip_id_idx').on(table.tripId),
    index('trip_members_user_id_idx').on(table.userId),
  ]
);

export const invites = pgTable(
  'invites',
  {
    id: serial('id').primaryKey(),
    tripId: integer('trip_id').references(() => trips.id).notNull(),
    token: text('token').notNull().unique(),
    qrCodeUrl: text('qr_code_url'),
    expiresAt: timestamp('expires_at').notNull(),
  },
  (table) => [
    index('invites_trip_id_idx').on(table.tripId),
    index('invites_token_idx').on(table.token),
  ]
);

export const expenses = pgTable(
  'expenses',
  {
    id: serial('id').primaryKey(),
    tripId: integer('trip_id').references(() => trips.id).notNull(),
    description: text('description').notNull(),
    // Stored as integer cents (e.g. $12.34 -> 1234) to avoid floating-point drift.
    amountCents: integer('amount_cents').notNull(),
    currency: text('currency').notNull().default('USD'),
    exchangeRate: doublePrecision('exchange_rate').default(1.0),
    // Expense amount converted into the trip's base currency at creation/edit time
    // so historical balances never shift when exchange rates change later.
    baseAmountCents: integer('base_amount_cents').notNull().default(0),
    date: text('date').notNull(),
    category: text('category'),
    paidById: integer('paid_by_id').references(() => users.id).notNull(),
    createdById: integer('created_by_id').references(() => users.id),
    receiptUrl: text('receipt_url'),
    splitType: text('split_type').notNull().default('equal'), // equal, custom, percentage
    deletedAt: timestamp('deleted_at'),
    createdAt: timestamp('created_at').defaultNow(),
  },
  (table) => [
    index('expenses_trip_id_idx').on(table.tripId),
    index('expenses_paid_by_id_idx').on(table.paidById),
    index('expenses_created_by_id_idx').on(table.createdById),
    index('expenses_deleted_at_idx').on(table.deletedAt),
  ]
);

export const expenseSplits = pgTable(
  'expense_splits',
  {
    id: serial('id').primaryKey(),
    expenseId: integer('expense_id').references(() => expenses.id).notNull(),
    userId: integer('user_id').references(() => users.id).notNull(),
    // Stored as integer cents so splits always sum exactly to the expense amountCents.
    amountCents: integer('amount_cents').notNull(),
    // Same split converted into the trip's base currency (guaranteed to sum to expense.baseAmountCents).
    baseAmountCents: integer('base_amount_cents').notNull().default(0),
    percentage: doublePrecision('percentage'),
  },
  (table) => [
    index('expense_splits_expense_id_idx').on(table.expenseId),
    index('expense_splits_user_id_idx').on(table.userId),
  ]
);

export const expenseAudits = pgTable(
  'expense_audits',
  {
    id: serial('id').primaryKey(),
    expenseId: integer('expense_id').references(() => expenses.id).notNull(),
    changedById: integer('changed_by_id').references(() => users.id).notNull(),
    changeType: text('change_type').notNull(), // create, update, delete
    beforeData: json('before_data'),
    afterData: json('after_data'),
    at: timestamp('at').defaultNow(),
  },
  (table) => [
    index('expense_audits_expense_id_idx').on(table.expenseId),
    index('expense_audits_changed_by_id_idx').on(table.changedById),
  ]
);

export const settlements = pgTable(
  'settlements',
  {
    id: serial('id').primaryKey(),
    tripId: integer('trip_id').references(() => trips.id).notNull(),
    fromUserId: integer('from_user_id').references(() => users.id).notNull(),
    toUserId: integer('to_user_id').references(() => users.id).notNull(),
    // Stored as integer cents.
    amountCents: integer('amount_cents').notNull(),
    status: text('status').notNull().default('pending'), // pending, settled
    settledAt: timestamp('settled_at'),
    note: text('note'),
  },
  (table) => [
    index('settlements_trip_id_idx').on(table.tripId),
    index('settlements_from_user_id_idx').on(table.fromUserId),
    index('settlements_to_user_id_idx').on(table.toUserId),
  ]
);

// Relations
export const usersRelations = relations(users, ({ many }) => ({
  tripMembers: many(tripMembers),
  expensesPaid: many(expenses),
  expenseSplits: many(expenseSplits),
  settlementsFrom: many(settlements, { relationName: 'settlementsFrom' }),
  settlementsTo: many(settlements, { relationName: 'settlementsTo' }),
}));

export const tripsRelations = relations(trips, ({ many }) => ({
  members: many(tripMembers),
  expenses: many(expenses),
  settlements: many(settlements),
}));

export const tripMembersRelations = relations(tripMembers, ({ one }) => ({
  trip: one(trips, {
    fields: [tripMembers.tripId],
    references: [trips.id],
  }),
  user: one(users, {
    fields: [tripMembers.userId],
    references: [users.id],
  }),
}));

export const expensesRelations = relations(expenses, ({ one, many }) => ({
  trip: one(trips, {
    fields: [expenses.tripId],
    references: [trips.id],
  }),
  paidBy: one(users, {
    fields: [expenses.paidById],
    references: [users.id],
  }),
  splits: many(expenseSplits),
  audits: many(expenseAudits),
}));

export const expenseSplitsRelations = relations(expenseSplits, ({ one }) => ({
  expense: one(expenses, {
    fields: [expenseSplits.expenseId],
    references: [expenses.id],
  }),
  user: one(users, {
    fields: [expenseSplits.userId],
    references: [users.id],
  }),
}));

export const settlementsRelations = relations(settlements, ({ one }) => ({
  trip: one(trips, {
    fields: [settlements.tripId],
    references: [trips.id],
  }),
  fromUser: one(users, {
    fields: [settlements.fromUserId],
    references: [users.id],
    relationName: 'settlementsFrom',
  }),
  toUser: one(users, {
    fields: [settlements.toUserId],
    references: [users.id],
    relationName: 'settlementsTo',
  }),
}));
