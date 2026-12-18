/** Validated server configuration. Import `env` lazily (inside functions) so `next build` works without secrets. */
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.string().default("development"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  REDIS_URL: z.string().min(1, "REDIS_URL is required"),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default("us-east-1"),
  S3_BUCKET: z.string().min(1, "S3_BUCKET is required"),
  S3_ACCESS_KEY: z.string().min(1),
  S3_SECRET_KEY: z.string().min(1),
  S3_FORCE_PATH_STYLE: z.string().optional().transform((v) => v === "true" || v === "1"),
  AUTH_MODE: z.enum(["demo", "session"]).default("demo"),
  ALLOW_DEMO_IN_PROD: z.string().optional(),
  DEMO_USER_EMAIL: z.string().default("demo@local"),
  // Clerk proves the identity. xplAIn issues its own session.
  CLERK_PUBLISHABLE_KEY: z.string().optional(),
  CLERK_SECRET_KEY: z.string().optional(),
  APP_ORIGINS: z.string().default(""),
  SIGNUP_MODE: z.enum(["open", "invite"]).default("invite"),
  PLATFORM_ADMINS: z.string().default(""), // comma-separated emails / E.164 phones that become platform admins
  DEV_LOGIN: z.string().optional(), // "1": email-only sign-in for local testing; refused in production
  SESSION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  // Default monthly caps per account (an admin can override per user or per organization). 0 = no cap.
  DEFAULT_MONTHLY_VIDEOS: z.coerce.number().min(0).default(10),
  DEFAULT_STUDENT_MONTHLY_VIDEOS: z.coerce.number().min(0).default(20), // student accounts; organization limits don't apply to them
  ENFORCE_LIMITS: z.string().optional(), // "1": apply caps during local testing, where they are normally off
  DEFAULT_MONTHLY_USD: z.coerce.number().min(0).default(0),
  // Support chat is disabled unless explicitly enabled. TAWK_API_KEY enables verified visitor emails.
  TAWK_ENABLED: z.string().optional(),
  TAWK_PROPERTY_ID: z.string().optional(),
  TAWK_WIDGET_ID: z.string().default("default"),
  TAWK_API_KEY: z.string().optional(),
});

export type Env = z.infer<typeof schema>;
let cached: Env | null = null;

export function devLoginEnabled(e = env()) {
  return e.NODE_ENV !== "production" && e.AUTH_MODE === "session" && e.DEV_LOGIN === "1";
}

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error("Invalid server configuration: " + parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  }
  const e = parsed.data;
  if (e.NODE_ENV === "production" && e.AUTH_MODE === "demo" && e.ALLOW_DEMO_IN_PROD !== "1") {
    throw new Error("AUTH_MODE=demo is refused in production. Set AUTH_MODE=session, or ALLOW_DEMO_IN_PROD=1 for a private demo.");
  }
  if (e.NODE_ENV === "production" && e.DEV_LOGIN === "1") throw new Error("DEV_LOGIN=1 is refused in production.");
  if (e.AUTH_MODE === "session" && e.DEV_LOGIN !== "1" && (!e.CLERK_PUBLISHABLE_KEY || !e.CLERK_SECRET_KEY)) {
    throw new Error("AUTH_MODE=session needs CLERK_PUBLISHABLE_KEY and CLERK_SECRET_KEY (or DEV_LOGIN=1 locally).");
  }
  cached = e;
  return e;
}
