CREATE TABLE "booking" (
	"id" text PRIMARY KEY NOT NULL,
	"trip_id" text NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"flight_number" text,
	"from_code" text,
	"to_code" text,
	"from_name" text,
	"to_name" text,
	"from_zone" text,
	"to_zone" text,
	"start_day" date NOT NULL,
	"start_time" text,
	"end_day" date NOT NULL,
	"end_time" text,
	"address" text,
	"reference" text,
	"notes" text,
	"price_per_person" integer,
	"price_currency" text,
	"created_by" text NOT NULL,
	"updated_by" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "booking_kind_check" CHECK ("booking"."kind" in ('flight', 'stay')),
	CONSTRAINT "booking_flight_check" CHECK ("booking"."kind" <> 'flight' or (
        "booking"."flight_number" is not null
        and "booking"."from_zone" is not null and "booking"."to_zone" is not null
        and "booking"."start_time" is not null and "booking"."end_time" is not null
        and ("booking"."from_code" is null) <> ("booking"."from_name" is null)
        and ("booking"."to_code" is null) <> ("booking"."to_name" is null)
      )),
	CONSTRAINT "booking_stay_check" CHECK ("booking"."kind" <> 'stay' or (
        "booking"."flight_number" is null
        and "booking"."from_code" is null and "booking"."from_name" is null and "booking"."from_zone" is null
        and "booking"."to_code" is null and "booking"."to_name" is null and "booking"."to_zone" is null
        and "booking"."end_day" > "booking"."start_day"
      )),
	CONSTRAINT "booking_time_format" CHECK (("booking"."start_time" is null or "booking"."start_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
        and ("booking"."end_time" is null or "booking"."end_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')),
	CONSTRAINT "booking_price_pair" CHECK (("booking"."price_per_person" is null) = ("booking"."price_currency" is null))
);
--> statement-breakpoint
ALTER TABLE "booking" ADD CONSTRAINT "booking_trip_id_trip_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trip"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking" ADD CONSTRAINT "booking_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking" ADD CONSTRAINT "booking_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "booking_tripId_idx" ON "booking" USING btree ("trip_id");