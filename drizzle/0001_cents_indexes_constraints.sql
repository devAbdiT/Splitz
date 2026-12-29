-- Phase 1: Migrate money columns from double precision to integer cents,
-- preserving existing rows by multiplying by 100 and rounding.
ALTER TABLE "expenses" RENAME COLUMN "amount" TO "amount_cents";--> statement-breakpoint
ALTER TABLE "expenses" ALTER COLUMN "amount_cents" TYPE integer USING ROUND("amount_cents" * 100)::integer;--> statement-breakpoint
ALTER TABLE "expense_splits" RENAME COLUMN "amount" TO "amount_cents";--> statement-breakpoint
ALTER TABLE "expense_splits" ALTER COLUMN "amount_cents" TYPE integer USING ROUND("amount_cents" * 100)::integer;--> statement-breakpoint
ALTER TABLE "settlements" RENAME COLUMN "amount" TO "amount_cents";--> statement-breakpoint
ALTER TABLE "settlements" ALTER COLUMN "amount_cents" TYPE integer USING ROUND("amount_cents" * 100)::integer;--> statement-breakpoint

-- Unique constraint: prevent duplicate memberships for the same (trip, user) pair.
CREATE UNIQUE INDEX "trip_members_trip_user_unique" ON "trip_members" USING btree ("trip_id","user_id");--> statement-breakpoint

-- Indexes on every foreign key and on invites.token for fast lookups.
CREATE INDEX "trip_members_trip_id_idx" ON "trip_members" USING btree ("trip_id");--> statement-breakpoint
CREATE INDEX "trip_members_user_id_idx" ON "trip_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "invites_trip_id_idx" ON "invites" USING btree ("trip_id");--> statement-breakpoint
CREATE INDEX "invites_token_idx" ON "invites" USING btree ("token");--> statement-breakpoint
CREATE INDEX "expenses_trip_id_idx" ON "expenses" USING btree ("trip_id");--> statement-breakpoint
CREATE INDEX "expenses_paid_by_id_idx" ON "expenses" USING btree ("paid_by_id");--> statement-breakpoint
CREATE INDEX "expense_splits_expense_id_idx" ON "expense_splits" USING btree ("expense_id");--> statement-breakpoint
CREATE INDEX "expense_splits_user_id_idx" ON "expense_splits" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "expense_audits_expense_id_idx" ON "expense_audits" USING btree ("expense_id");--> statement-breakpoint
CREATE INDEX "expense_audits_changed_by_id_idx" ON "expense_audits" USING btree ("changed_by_id");--> statement-breakpoint
CREATE INDEX "settlements_trip_id_idx" ON "settlements" USING btree ("trip_id");--> statement-breakpoint
CREATE INDEX "settlements_from_user_id_idx" ON "settlements" USING btree ("from_user_id");--> statement-breakpoint
CREATE INDEX "settlements_to_user_id_idx" ON "settlements" USING btree ("to_user_id");
