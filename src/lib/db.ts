import "server-only";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as authSchema from "@/db/auth-schema";
import * as tripSchema from "@/db/trip-schema";
import { withSafeErrors } from "@/lib/safe-error";

export const db = withSafeErrors(
  drizzle(neon(process.env.PREVIEW_DATABASE_URL || process.env.DATABASE_URL!), {
    schema: { ...authSchema, ...tripSchema },
  }),
);
