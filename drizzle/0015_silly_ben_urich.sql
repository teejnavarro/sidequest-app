CREATE TABLE "notify_setting" (
	"user_id" text PRIMARY KEY NOT NULL,
	"costs" boolean DEFAULT true NOT NULL,
	"payments" boolean DEFAULT true NOT NULL,
	"bookings" boolean DEFAULT false NOT NULL,
	"schedule" boolean DEFAULT false NOT NULL,
	"ideas" boolean DEFAULT false NOT NULL,
	"approvals" boolean DEFAULT false NOT NULL,
	"people" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notify_throttle" (
	"trip_id" text NOT NULL,
	"kind" text NOT NULL,
	"sent_at" timestamp NOT NULL,
	CONSTRAINT "notify_throttle_trip_id_kind_pk" PRIMARY KEY("trip_id","kind"),
	CONSTRAINT "notify_throttle_kind_check" CHECK ("notify_throttle"."kind" in ('schedule', 'ideas'))
);
--> statement-breakpoint
CREATE TABLE "push_phone" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"user_id" text NOT NULL,
	"address" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "push_phone_address_unique" UNIQUE("address")
);
--> statement-breakpoint
ALTER TABLE "trip_member" ADD COLUMN "muted" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "notify_setting" ADD CONSTRAINT "notify_setting_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notify_throttle" ADD CONSTRAINT "notify_throttle_trip_id_trip_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trip"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_phone" ADD CONSTRAINT "push_phone_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "push_phone_userId_idx" ON "push_phone" USING btree ("user_id");