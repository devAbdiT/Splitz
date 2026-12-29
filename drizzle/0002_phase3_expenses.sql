-- Phase 3: Add creator tracking, multi-currency base amounts, receipt URLs, and soft deletes.
ALTER TABLE "expenses" ADD COLUMN "base_amount_cents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "created_by_id" integer;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "receipt_url" text;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "deleted_at" timestamp;--> statement-breakpoint
ALTER TABLE "expense_splits" ADD COLUMN "base_amount_cents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint

-- Backfill existing rows so balances stay accurate immediately.
UPDATE "expenses" SET "base_amount_cents" = "amount_cents", "created_by_id" = "paid_by_id" WHERE "base_amount_cents" = 0;--> statement-breakpoint
UPDATE "expense_splits" SET "base_amount_cents" = "amount_cents" WHERE "base_amount_cents" = 0;--> statement-breakpoint

-- Foreign key & indexes
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "expenses_created_by_id_idx" ON "expenses" USING btree ("created_by_id");--> statement-breakpoint
CREATE INDEX "expenses_deleted_at_idx" ON "expenses" USING btree ("deleted_at");
