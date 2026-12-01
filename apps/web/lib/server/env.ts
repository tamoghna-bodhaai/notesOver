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
});

export type Env = z.infer<typeof schema>;
let cached: Env | null = null;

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
  cached = e;
  return e;
}
