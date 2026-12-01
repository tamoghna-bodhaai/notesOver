/** Create the local demo user (idempotent). */
import { ensureDemoUser } from "../lib/server/auth";
import { pool } from "../lib/server/db";
import { ensureBucket } from "../lib/server/storage";

if (await ensureBucket()) console.log(`[storage] created bucket ${process.env.S3_BUCKET}`);
const u = await ensureDemoUser();
console.log(`[db] demo user ready: ${u.email} (${u.id})`);
await pool().end();
