/** Apply pending Drizzle migrations (Railway preDeployCommand: npm run db:migrate). */
import { migrate } from "drizzle-orm/node-postgres/migrator";
import path from "node:path";
import { db, pool } from "../lib/server/db";

await migrate(db(), { migrationsFolder: path.join(import.meta.dirname, "..", "drizzle") });
console.log("[db] migrations applied");
await pool().end();
