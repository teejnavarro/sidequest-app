ALTER TABLE "cost" ADD COLUMN "booking_id" text;--> statement-breakpoint
ALTER TABLE "cost" ADD CONSTRAINT "cost_booking_id_booking_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."booking"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cost_bookingId_idx" ON "cost" USING btree ("booking_id");