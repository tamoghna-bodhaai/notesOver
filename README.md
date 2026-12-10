# xplAIn

Web app (milestone 4 in ARCHITECTURE.md), built to UI_GUIDELINES.md.

```
cp .env.example .env     # add OPENROUTER_API_KEY / GEMINI_API_KEY
npm install
npm run setup            # docker compose (Postgres, Redis, S3) + migrations + demo user
npm run dev              # web on http://localhost:3000 + render worker
npm run db:import-legacy # optional, once: import the old data/ folder into the demo user
```

## Test the three roles locally

After setup, run `npm run dev:local` in place of `npm run dev`. Open
[local sign-in](http://localhost:3000/login?switch=1) and choose a demo account.
The buttons also appear on any local session server started with `DEV_LOGIN=1`.
The first demo sign-in creates all three accounts and their approvals in **Demo school**.
No password or Clerk setup is required.

| Account | Email | Opens |
|---|---|---|
| Demo student | `student@test.local` | The student player with a published motion exercise |
| Demo teacher | `teacher@test.local` | The teacher editor for the same lesson |
| Demo admin | `admin@test.local` | The admin dashboard, with both approvals under **Invites → Show accepted and revoked** |

The demo admin has already approved the teacher, and the demo teacher has already
approved the student. Reopen the local sign-in link to switch roles, or use separate
browser profiles to keep the sessions open side by side.

## Architecture (production)

| Piece | Local | Railway |
|---|---|---|
| Web + API (Next.js route handlers) | `npm run dev:web` | service from `Dockerfile.web` (migrations run pre-deploy) |
| Render worker (BullMQ consumer + `pipeline.py`) | `npm run worker:dev` | service from `Dockerfile.worker` |
| Postgres (Drizzle, `apps/web/lib/server/db/schema.ts`) | docker compose | Postgres plugin → `DATABASE_URL` |
| Redis (queue, cancel signals, SSE fan-out, rate limits) | docker compose, host port 6380 | Redis plugin → `REDIS_URL` |
| Object storage (uploads, voice, videos, run archives) | RustFS (S3-compatible) | Railway Bucket / R2 / S3 → `S3_*` |

- **Sign-in & admin:** Clerk verifies Google and phone OTP sign-ins. `/api/auth/session` issues the xplAIn session cookie. Postgres stores organizations and roles, and `/admin` tracks usage per user. See [DEPLOY_RAILWAY.md](DEPLOY_RAILWAY.md).
- **Users:** every row is scoped by `user_id`; storage keys live under `users/<id>/`. `AUTH_MODE=demo` resolves all requests to the seeded `demo@local` user, and production refuses it unless `ALLOW_DEMO_IN_PROD=1`. `AUTH_MODE=session` checks an `nb_session` cookie against the `sessions` table (`lib/server/auth.ts`, `lib/server/accounts.ts`).
- **Jobs:** `render_jobs` holds each video's state. Web enqueues `plan`/`render` jobs and the worker runs them, writing progress, heartbeat and costs back. Pause, retry and delete bump an `attempt` id so stale results are discarded. Cached pipeline stages are archived to storage, so any worker can resume a job or regenerate a scene.
- **Sandbox:** the worker probes Bubblewrap at boot. If the host forbids user namespaces (Railway), it falls back to `RENDER_SANDBOX=none`: an env-stripped, rlimited subprocess. That is weaker isolation. `/api/health` reports the active mode.
- **Schema changes:** edit `schema.ts`, run `npm run db:generate -w @xplain/web`, then commit `apps/web/drizzle/`.

- `packages/ui/tokens.ts`: design tokens: the app theme (mirrors `apps/web/app/globals.css`), the Spark logo, and the video palette
- `apps/web`: Next.js App Router + Tailwind v4 + KaTeX + Lucide
- `apps/web/lib/store.ts`: client state, synced per user to Postgres through `/api/state` (IndexedDB is an offline cache).

## Real video exports

On Linux, install `uv`, FFmpeg and FFprobe, Manim system dependencies
(including Cairo and Pango), a LaTeX installation with `dvisvgm`, and
Bubblewrap (`bwrap`). The host must allow Bubblewrap to create user and network
namespaces. Set `OPENROUTER_API_KEY` in the web app's environment.

From `services/worker`, run `uv sync`, then check the isolated renderer with
`uv run --no-sync python -c 'from render_sandbox import check_sandbox; check_sandbox()'`.
