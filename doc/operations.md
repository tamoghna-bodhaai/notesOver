# Development and operations

[Documentation home](README.md)

## Local setup

Use Node.js 22 and npm to match the container builds. Install Docker with Compose for local backing services. For the rendering and document worker on Linux, install `uv`, FFmpeg and FFprobe, Manim’s Cairo and Pango dependencies, LaTeX with `dvisvgm`, and Bubblewrap if running with namespace isolation. The worker’s Python project requires Python 3.12 or later. The worker Dockerfile includes the system dependencies and the Chromium setup.

Create the local environment from the repository root.

```bash
cp .env.example .env
# On a fresh checkout where apps/web/.env is absent, link it to the root file.
ln -s ../../.env apps/web/.env
```

Next.js and the workspace scripts read environment variables from `apps/web`. The symlink makes their local environment match the root file used by the Python pipeline. Set `OPENROUTER_API_KEY` for model-backed extraction, generation, previews, and narration. Set `GEMINI_API_KEY` for the live voice tutor. The included Compose configuration starts Postgres at port 5432, Redis at port 6380, and RustFS at port 9000. After filling in the environment file, install dependencies and prepare the database and bucket. Setup starts the containers, applies migrations, and seeds the demo user and local bucket.

```bash
npm install
npm run setup
```

Run the following commands to start the worker with video and worksheet support.

```bash
cd services/worker
uv sync --frozen
uv run --no-sync playwright install chromium
cd ../..
npm run dev
```

The web app defaults to [localhost:3000](http://localhost:3000). To run one process at a time, use `npm run dev:web` and `npm run worker:dev`. Run the following command from `services/worker` to verify Bubblewrap against the installed Python environment.

```bash
RENDER_SANDBOX=bwrap uv run --no-sync python -c 'from render_sandbox import check_sandbox; check_sandbox()'
```

[Environment template](../.env.example) · [Compose services](../infra/docker-compose.yml) · [Web image](../Dockerfile.web) · [Worker image](../Dockerfile.worker)

### Test the three workspaces

After setup, start `npm run dev:local` in place of the standard web process, and open the [local sign-in screen](http://localhost:3000/login?switch=1). The development shortcuts seed the demo school and its approvals. Use separate browser profiles to keep multiple roles open. If testing generation in this mode, also start `npm run worker:dev` with the same backing services.

| Demo account | Email | What to exercise |
| --- | --- | --- |
| Teacher | `teacher@test.local` | Open the seeded motion lesson, review its exercise, and inspect the student invite. |
| Student | `student@test.local` | Open the assigned lesson, attempt a published question, and revisit saved progress. |
| Admin | `admin@test.local` | Open Admin, inspect school membership, and view accepted invites. |

Without provider keys or a renderer, some Quick explanation paths can display an in-browser preview. A real MP4 requires the rendering worker and OpenRouter, and the tutor requires Gemini Live and a permitted microphone. [Local sign-in instructions](../README.md) · [Demo account seed](../apps/web/lib/server/demoAccounts.ts) · [Preview handling](../apps/web/lib/store.ts)

## Deployment

The repository’s Railway setup uses two services built from the same checkout. The web service runs Next.js from `Dockerfile.web` and runs the Drizzle migration script before deployment. The private worker service uses `Dockerfile.worker` to run the Node consumers and Python tools. Both services use the same Postgres database, Redis instance, and S3-compatible bucket. The web service handles public traffic, authentication, and the browser API. The worker exposes its own health endpoint.

Use `AUTH_MODE=session` and configure Clerk for verified Google and phone identities. `SIGNUP_MODE=open` lets anyone create a teacher or student account. `SIGNUP_MODE=invite` limits new accounts to invited emails and phones. Set `PLATFORM_ADMINS` before first sign-in to bootstrap platform access, then create an organization and invite staff through Admin. See the deployment guide for environment mapping, health checks, and legacy identity migration. [Railway deployment guide](../DEPLOY_RAILWAY.md)

| Configuration | Role |
| --- | --- |
| `DATABASE_URL`, `REDIS_URL`, `S3_*` | Shared data, queues, event delivery, and binary files. Use credentials and S3 URL style appropriate to the chosen bucket. |
| `AUTH_MODE`, `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `APP_ORIGINS` | App session mode, identity verification, and allowed application origins. |
| `SIGNUP_MODE`, `PLATFORM_ADMINS`, `SESSION_DAYS` | Enrollment policy, admin bootstrap identities, and app session lifetime. |
| `OPENROUTER_API_KEY`, `PARSE_MODEL`, `PLAN_MODEL`, `CHAT_MODEL`, `CODEGEN_MODEL`, `TTS_MODEL`, `PRESET_TTS_MODEL` | Model access and stage-specific selection. Defaults are defined in the relevant server or pipeline module. |
| `GEMINI_API_KEY`, `LIVE_MODEL`, `TUTOR_SOFT_SECONDS`, `TUTOR_HARD_SECONDS` | Live tutor access, model, and conversation limits. |
| `DEFAULT_MONTHLY_VIDEOS`, `DEFAULT_MONTHLY_USD` | Default per-teacher monthly quota when account and organization values do not supply one. Months follow India time. |
| `DEFAULT_STUDENT_MONTHLY_VIDEOS` | Monthly video quota for students, 20 by default. An account limit set in Admin overrides it. Organization limits do not apply to students. |
| `ENFORCE_LIMITS` | Set to `1` to apply quotas to local development sign-ins, which are otherwise exempt. |
| `WORKER_CONCURRENCY`, `PLAN_CONCURRENCY` | Per-worker active render and model-only planning limits. Defaults are 3 and 10. |
| `RENDER_SLOTS`, `RENDER_MEMORY_GB`, `SCENE_PARALLEL`, `TTS_PARALLEL`, `VIDEO_QUALITY` | Manim/encoding slots, memory estimate per slot, within-video scene and narration concurrency, and final resolution. The default quality is `m` (720p30). `h` selects 1080p60. |
| `RENDER_SANDBOX`, `WORK_DIR` | Renderer isolation policy and temporary working directory. `auto` probes Bubblewrap. A host running with `bwrap` required must support its Linux namespaces. |
| `SENTRY_DSN`, `SENTRY_TRACES_SAMPLE_RATE`, `TAWK_ENABLED`, `TAWK_PROPERTY_ID`, `TAWK_WIDGET_ID`, `TAWK_API_KEY` | Optional monitoring and signed-in support chat. Chat is disabled by default; set `TAWK_ENABLED=1` and configure the property ID to enable it. |

## Verify and troubleshoot

| Symptom or check | Where to look |
| --- | --- |
| The web deployment is unhealthy | `GET /api/health` returns 503 when Postgres, Redis, or object storage is unavailable. Check the corresponding per-service flag and environment configuration. |
| The web service responds, but generation reports no renderer | The web health body includes worker availability from Redis even when its HTTP status is 200. Check worker `GET /healthz`, startup logs, and whether both processes use the same Redis. |
| Storyboard is ready but generation is waiting | A job requesting review must be approved. Open the storyboard and confirm or edit the scenes. |
| Job failed or used a fallback | Open the video’s error or scene warning, or inspect the job in Admin. Use retry or scene regeneration as appropriate. Worker logs carry stage and job context. |
| Worksheet is queued or failed | Check the export status and worker export log. For PDF, confirm that the Chromium install is available to the worker. |
| Tutor fails to connect | Check the Gemini configuration, browser microphone permission, and the lesson access mode. The tutor uses a direct browser connection to Gemini Live. |
| Student link or exercise changed | Verify sharing or the personal invite state and exercise publication. Reload the lesson when the API reports a stale practice revision. |

### Repository checks

Run these from the repository root after installing JavaScript dependencies.

```bash
npm run typecheck
npm run validate -w @xplain/curriculum
cd apps/web
node --import tsx --test lib/studentPractice.test.ts lib/server/*.test.ts components/ProblemReview.test.tsx
```

Run the Python checks from `services/worker` after `uv sync --frozen`.

```bash
uv run --no-sync pytest
```

For a schema change, update the Drizzle schema, run `npm run db:generate -w @xplain/web`, and review and commit the generated migration and metadata under `apps/web/drizzle/`. Apply pending migrations with `npm run db:migrate`. The optional legacy import is available through `npm run db:import-legacy` for older local data. [Database schema](../apps/web/lib/server/db/schema.ts) · [Migration directory](../apps/web/drizzle) · [Curriculum validation](../packages/curriculum/README.md)
