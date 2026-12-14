# Deploying the MVP on Railway (with sign-in and the admin panel)

Two services from this repo (web and worker) plus Postgres, Redis and a Bucket. See README for the architecture.

## 1. Clerk sign-in

Clerk verifies Google and phone OTP sign-ins. xplAIn exchanges the Clerk session for its own cookie and ends the Clerk session. App sessions, roles, organizations, invitations, and usage live in Postgres.

1. Create a Clerk application and configure its production domain. Copy the publishable and secret keys from the same Clerk instance. See [Clerk production setup](https://clerk.com/docs/guides/development/deployment/production).
2. Enable Google under **SSO connections**. Production requires your Google OAuth client credentials and the Clerk callback URI. See [Clerk Google setup](https://clerk.com/docs/guides/configure/auth-strategies/social-connections/google).
3. Enable phone sign-up, verification at sign-up, and sign-in with SMS codes. Keep email and phone optional as individual identifiers so Google-only and phone-only accounts can both sign up. Disable email-code and password sign-in for parity with the existing flow. Enable India in the SMS settings and test delivery to a real `+91` number. See [Clerk authentication settings](https://clerk.com/docs/guides/configure/auth-strategies/sign-up-sign-in-options) and [pricing](https://clerk.com/pricing).
4. Set Clerk's access mode to **Open**. With `SIGNUP_MODE=open`, anyone who verifies an email or phone can create a teacher or student account. With `SIGNUP_MODE=invite`, xplAIn checks the verified email or phone against its own invites first.

If the app already has Firebase users, import them into Clerk before switching keys. The import sets Clerk's `external_id` to the Firebase UID. On first Clerk sign-in, xplAIn uses that UID to link the existing Postgres account. It can also link an unambiguous legacy account by verified email or phone. Existing Postgres sessions continue to work until they expire or are revoked. See [Clerk's Firebase migration guide](https://clerk.com/docs/guides/development/migrating/firebase).

## 2. Railway services

| Service | Source | Notes |
|---|---|---|
| Postgres | Railway plugin | Turn on **Backups** in the service settings (daily) |
| Redis | Railway plugin | |
| Bucket | Railway Bucket (or R2/S3) | |
| web | `Dockerfile.web` | migrations run pre-deploy; health check `/api/health` |
| worker | `Dockerfile.worker` | health check `/healthz` |

Create both services from the repository root. In each service's settings choose the Dockerfile builder and set its Dockerfile path to the filename above. Configure the web pre-deploy command as `npx tsx scripts/migrate.mts`, its health check as `/api/health` with a 120-second timeout, and its restart policy as on-failure with five retries. Configure the worker health check as `/healthz` with a 180-second timeout, its restart policy as always, and its draining period as 60 seconds. Generate a public domain for web. The worker does not need a public domain.

Railway no longer accepts the legacy `railway/*.json` configuration for new services. Configure these settings in the dashboard or use Railway infrastructure as code. Existing services using the legacy files need migration before January 1, 2027.

### Web service variables

```
AUTH_MODE=session
CLERK_PUBLISHABLE_KEY=<pk_live_...>
CLERK_SECRET_KEY=<sk_live_...>
SIGNUP_MODE=open
PLATFORM_ADMINS=<your Google email>,<+91 your phone>
APP_ORIGINS=https://<your-domain>
DEFAULT_MONTHLY_VIDEOS=10
DEFAULT_STUDENT_MONTHLY_VIDEOS=20
SENTRY_DSN=<optional>
DATABASE_URL=${{Postgres.DATABASE_URL}}
REDIS_URL=${{Redis.REDIS_URL}}
OPENROUTER_API_KEY, GEMINI_API_KEY
```

Map the Railway Bucket credentials into each service as `S3_ENDPOINT=${{Bucket.ENDPOINT}}`, `S3_REGION=${{Bucket.REGION}}`, `S3_BUCKET=${{Bucket.BUCKET}}`, `S3_ACCESS_KEY=${{Bucket.ACCESS_KEY_ID}}`, and `S3_SECRET_KEY=${{Bucket.SECRET_ACCESS_KEY}}`. Replace `Bucket` with the actual Railway bucket service name. Use the bucket's indicated URL style, setting `S3_FORCE_PATH_STYLE=true` only for a path-style bucket.

Never set `DEV_LOGIN` or `ALLOW_DEMO_IN_PROD` here. The server refuses to start with `DEV_LOGIN=1` in production.

### Worker variables

Set `AUTH_MODE=session`, `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `DATABASE_URL`, `REDIS_URL`, `S3_*`, AI keys and optionally `SENTRY_DSN` on the worker as well. The renderer probes Bubblewrap by default and falls back to reduced isolation if the host cannot start it. In reduced isolation generated Python executes with the worker's filesystem and network access. Use a host with working Bubblewrap and set `RENDER_SANDBOX=bwrap` when this isolation is required.

Scripts and batch solves run on their own queue (`PLAN_CONCURRENCY`, default 10), so they never wait behind renders. Each video renders its scenes in parallel. Every render and encode on the machine shares `RENDER_SLOTS`, which defaults to the container's CPU cores, or fewer when memory (about 1.5 GB per render) is the tighter limit. `WORKER_CONCURRENCY` (default 3) only sets how many videos are in progress at once. To finish more videos per hour, add CPU or worker replicas.

OpenRouter holds the estimated cost of running requests against a budget shared by the whole account, which grows with the credit balance. When it is full OpenRouter answers 402 `in_flight_budget_exhausted`. All videos on a worker share up to `OPENROUTER_PARALLEL` (default 16) requests; a full budget halves that and pauses new requests, and successes raise it again. A request waits up to `OPENROUTER_MAX_WAIT` seconds (default 900) before its video fails. Each replica keeps its own limit, so lower `OPENROUTER_PARALLEL` when adding replicas. Keeping a larger credit balance is what makes generation faster once this limit is reached.

 Final videos render at 720p30; set `VIDEO_QUALITY=h` for 1080p60. Queued jobs are ordered by how many videos each teacher already has in progress, so one teacher's batch can't hold up everyone else.

## 3. First sign-in

1. Open `https://<your-domain>/login` and sign in with an account listed in `PLATFORM_ADMINS`. It becomes a platform admin.
2. Go to **Admin → Organizations**, create the school, then **Invite** its admin (role Admin) by email or phone.
3. Invited people sign in with that Google account or number and land in the organization. With `SIGNUP_MODE=invite`, nobody else can create an account.

Deploy the release and its migration before switching an existing service to `SIGNUP_MODE=open`. Every open sign-up can start paid video generation up to its monthly cap.

## What the admin panel covers

- **Overview:** users, 7-day actives, videos and AI spend this month, 30-day charts, top spenders.
- **Users:** search, filter and sort by spend, videos or last active; CSV export. Per user: monthly usage against caps, 6-month history, spend by pipeline stage, recent videos with failures, signed-in devices, activity log. Actions: monthly limits, suspend or reactivate, platform admin, sign out everywhere, delete the account and its data.
- **Organizations:** members with roles (owner, admin, teacher, student), per-member caps, invites.
- **Invites:** bulk invite by email or +91 number, revoke.
- **Audit log:** every sign-in, sign-out and admin action, with IP.

School admins (owner or admin of a school or institute) see the same pages, limited to their own members. Account-wide actions stay with platform admins.

## Local testing of session mode

```
NEXT_DIST_DIR=.next-session AUTH_MODE=session DEV_LOGIN=1 PLATFORM_ADMINS=admin@test.local npm run dev -w @xplain/web -- -p 3100
```

Then sign in on `/login` with the dev box (localhost only). `NEXT_DIST_DIR` lets this run beside your normal demo-mode dev server.
