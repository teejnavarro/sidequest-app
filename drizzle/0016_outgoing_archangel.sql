CREATE TABLE "feedback" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"message" text NOT NULL,
	"screen" text,
	"device" text,
	"status" text DEFAULT 'new' NOT NULL,
	"reply" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "feedback_kind_check" CHECK ("feedback"."kind" in ('bug', 'suggestion')),
	CONSTRAINT "feedback_status_check" CHECK ("feedback"."status" in ('new', 'planned', 'fixed', 'not-planned'))
);
--> statement-breakpoint
ALTER TABLE "notify_setting" ADD COLUMN "replies" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "notify_setting" ADD COLUMN "feedback" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "feedback" ADD CONSTRAINT "feedback_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "feedback_userId_createdAt_idx" ON "feedback" USING btree ("user_id","created_at");