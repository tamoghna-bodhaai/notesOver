# Technical architecture

[Documentation home](README.md)

## Runtime topology

```mermaid
flowchart LR
    B["Browser · React, KaTeX, IndexedDB"] --> W["Web · Next.js App Router and API"]
    B <-->|"Live audio over WebSocket"| G["Gemini Live"]
    W -->|"Identity verification"| C["Clerk"]
    W -->|"Single-use Live tokens"| G
    W -->|"Extraction, answers, planning calls, previews"| O["OpenRouter"]
    W <--> P["Postgres · Drizzle"]
    W <--> R["Redis · BullMQ, pub/sub and limits"]
    W <--> S["S3-compatible object storage"]
    R <--> N["Node worker · plans, renders and exports"]
    N <--> P
    N <--> S
    N --> O
    N --> Y["Python · Manim, FFmpeg and document export"]
    Y --> O
```

| Repository area | Responsibility |
| --- | --- |
| [apps/web/app](../apps/web/app) | App Router pages, layouts, and HTTP route handlers for the teacher, student, and admin experiences |
| [apps/web/components](../apps/web/components) and [client state](../apps/web/lib/store.ts) | Shared UI, lesson and video players, chat, extraction review, local persistence, and synchronization with the API. The UI uses React, Tailwind, KaTeX, and Lucide. |
| [apps/web/lib/server](../apps/web/lib/server) | Identity, ownership, curriculum lesson operations, practice, admin scope, AI calls, usage, queueing, and storage |
| [apps/web/worker](../apps/web/worker/index.mts) and [services/worker](../services/worker) | BullMQ consumers and Python rendering. Node orchestrates work and persists state. Python handles Manim, media composition, and document files. |
| [packages/curriculum](../packages/curriculum) and [packages/ui](../packages/ui) | Typed syllabus and concept data with validation, plus shared design tokens |
| [infra](../infra) and [container builds](../Dockerfile.worker) | Local backing services and separate web and worker images for deployment |

Keeping the web process separate from CPU-heavy rendering lets browser requests and progress updates continue while animations are generated. Separating planning, rendering, and document work into different queues keeps their wait times independent.

## State and persistence

| Storage | Responsibilities |
| --- | --- |
| Postgres | Accounts, sessions, organizations, memberships, enrollment invites, and audit events. Workspace tables hold materials, problems, threads, client video records, and settings. Lesson tables hold course references, ordered items, publication, student assignments, and progress. Render jobs, video cache, costs, tutor history, textbooks and notes, branding, exports, notifications, and announcements have their own tables. |
| Redis | BullMQ scheduling and retries, cancellation signals, job progress fan-out, worker heartbeat, fixed-window limits, and coordination locks |
| Object storage | Render run archives and finished MP4s, uploaded originals needed for rendering source figures, voice clips and reference snapshots, and worksheet files. Keys generally sit under a user prefix. Authorized route handlers resolve the relevant key for playback or download. |
| Browser | IndexedDB caches the workspace and available original source files. The browser syncs workspace snapshots through `/api/state`. The server reconciles changes against the submitted baseline. Job progress and render output are driven by server job records. |

The client’s video entry represents a workspace item. The `render_jobs` row records the server attempt, request, storyboard, job and scene status, output keys, and timing. Lesson items track the owner of the associated render as well as its video ID so the server can resolve eligible cached files.

A lesson belongs to a teacher and points to a syllabus chapter. Its items represent topic or concept explainers and problems. A problem attached as a worked example or exercise points back to a topic item. Publication is stored on that topic. Student progress is keyed by lesson and student identity. Updates merge watched and response maps so independent changes on two devices can coexist. The server filters responses against the current published revision.

[Schema](../apps/web/lib/server/db/schema.ts) · [Workspace synchronization](../apps/web/lib/server/state.ts) · [Object storage](../apps/web/lib/server/storage.ts) · [Progress persistence](../apps/web/lib/server/studentProgress.ts)

## Identity and access

- **Session exchange.** Clerk verifies a Google identity or phone OTP. The server checks enrollment rules and exchanges that identity for an app session. The browser receives the HTTP-only `nb_session` cookie and Postgres stores the session token hash. Subsequent requests resolve the current account through xplAIn’s session store.
- **Scope.** Teacher routes resolve resources using the signed-in user ID. Admin requests apply platform or organization scope. The workspace role, organization membership role, and platform privilege are distinct. Voice cloning checks the platform admin privilege on the server.
- **Lesson sharing.** A general token resolves the shared lesson for any holder. A personal token resolves to a lesson-scoped identity, and only the token hash is stored. Upon claim, a transaction binds the invitation to the student account, saves the assignment, and transfers progress and tutor history. Authenticated account lesson access checks the assignment. Revoking a personal URL clears its hash. A valid URL grants bearer access to the associated lesson and personal context, so it should be distributed individually.
- **Request handling.** The Next.js proxy checks session presence for gated routes and rejects disallowed cross-site writes. Handlers still authenticate the session and check ownership, share access, or admin scope. Student practice checks publication and the current revision before grading or returning a solution.
- **Local identity.** Demo mode resolves requests as the seeded demo user. Local session mode offers three development accounts for testing permissions and student access. Production configuration defaults to refusing demo mode and always refuses development sign-in.

[Authentication](../apps/web/lib/server/auth.ts) · [Session exchange](../apps/web/app/api/auth/session/route.ts) · [Request proxy](../apps/web/proxy.ts) · [Shared access](../apps/web/lib/server/lessons.ts) · [Claim transaction](../apps/web/lib/server/lessonInvites.ts)

## From question to MP4

1. **Extract and review.** The extraction handler sends text, images, or PDF content to the OpenRouter parsing model. Word content is first converted to text. The result contains problem text, answers or solutions where provided, tags, and applicable figure metadata. The teacher can edit the extraction before generation. A syllabus item enters the pipeline with a scoped explanation request built from its topic.
2. **Accept and queue.** The web process validates ownership and generation inputs, checks quota and applicable budget, and persists the request and narrator configuration. Lesson batches resolve reusable renders first. A batch with multiple problem items can run a shared solve and attach verified results before individual planning.
3. **Solve and storyboard.** The planning worker validates a supplied solution or solves the problem, asks the model to verify it, and produces scene titles, visual directions, and narration. Web requests that ask for review enter the `review` state. Approval starts rendering. Lesson batch jobs proceed automatically. Model verification supports consistency checks, and teacher review can catch issues in the resulting explanation.
4. **Generate narration.** The Python pipeline generates per-scene audio through OpenRouter, using a preset or a snapshot of the enrolled reference. It probes actual audio duration before animating so scene lengths follow the narration.
5. **Build and fix animations.** The worker generates Manim scene code and renders a low-resolution layout check first. Failures can trigger repairs, then a simpler rewrite and a summary-card fallback. The final render reports quality warnings when it uses a lower-resolution scene or a summary card. Manim generates the visuals, and FFmpeg muxes audio and video for each scene.
6. **Finalize and publish.** The worker builds an opening card from the question or study title. Compatible uploaded figures can be cropped into the opening card. FFmpeg concatenates the scenes, normalizes audio, and outputs a fast-start MP4. The pipeline checks for required media streams and duration. The Node worker uploads the result and updates the job state. The player derives scene offsets from the scene durations.
7. **Recover and refine.** Run archives in object storage carry reusable intermediate files across retries and workers. Scene regeneration invalidates the selected visual code and video part and can reuse narration. Pause, retry, and delete use an attempt identifier and cancellation signalling. Updates from a stale attempt are discarded.

```mermaid
stateDiagram-v2
    [*] --> Planning
    Planning --> Review: review requested
    Planning --> Rendering: automatic generation
    Review --> Rendering: approved
    Planning --> Failed
    Planning --> Paused
    Rendering --> Done
    Rendering --> Failed
    Rendering --> Paused
    Paused --> Planning: resume planning
    Paused --> Rendering: resume render
    Paused --> Review: approval required
    Failed --> Planning: retry planning
    Failed --> Rendering: retry render
    Failed --> Review: approval required
    Done --> Rendering: regenerate scene
```

Planning and batch solves go to `video-plan`. Video rendering goes to `video-jobs`. Each queue job ID includes the owner, video or batch ID, attempt, and job type. Priority favours teachers with fewer active jobs, giving single jobs precedence over batch work at equal load. The video and lesson event endpoints use Server-Sent Events, with Redis messages prompting updates from stored job state. Client code also polls for job state in some views.

Lesson cache keys include lesson or question identity as appropriate and the output settings, including style, length, and narrator. Cloned narration is scoped to its owner, and the worker uses archived intermediates for scene-level reuse. These are two separate paths to faster generation.

[Job lifecycle](../apps/web/lib/server/jobs.ts) · [Queue implementation](../apps/web/lib/server/queue.ts) · [Solver](../apps/web/lib/server/solver.ts) · [Node worker](../apps/web/worker/index.mts) · [Python pipeline](../services/worker/pipeline.py)

## Renderer isolation and resource controls

Generated Manim Python runs in a renderer subprocess. In `bwrap` mode, Bubblewrap uses a separate namespace with network isolation and a constrained filesystem view. The worker’s default `auto` mode probes Bubblewrap and can select reduced isolation if it is unavailable. In `none` mode, the process environment is reduced and resource limits apply. Generated code can still reach portions of the worker filesystem and network accessible to its process. Set `RENDER_SANDBOX=bwrap` on a compatible host to require Bubblewrap before accepting work. The service health response exposes the selected mode.

The worker limits active videos and concurrent planning requests separately. Python separately limits active scenes, TTS calls, and machine-level Manim rendering and encoding. Render slots are sized from CPU and memory by default. The queue and resource controls let workers use parallelism without treating every scene of every video as independent capacity.

[Sandbox implementation](../services/worker/render_sandbox.py) · [Worker startup](../apps/web/worker/index.mts) · [Operations settings](operations.md)

## Live tutor and worksheet services

**Live tutor.** A player pauses at a timestamp and requests a session for its current scene. Next.js builds an instruction using the scene, earlier explanation, and available solution. It mints a short-lived, single-use Gemini Live token. The browser uses AudioWorklets for microphone input and audio playback and connects directly to Gemini Live. Tool calls can display KaTeX math or hand control back to the video. The app applies time limits, can resume playback after inactivity, and stores transcripts and usage reports under the authorized video context.

**Textbooks & notes.** Uploads go to object storage and a `notesover-corpus` job. `split_source.py` writes one PDF per page, and the worker sends small page groups to a vision model, which returns sections. Finished pages are recorded so a retry resumes. Once no file is waiting, a second job detects the teaching style; a later detection replaces only the parts the teacher hasn't edited. A lesson stores its source, and each topic stores the matching section IDs for one material revision. When a batch starts, the style and matched excerpts are copied into each job request, so edits and retries can't change a running video. The video cache key adds the material, revision, and mode only for these lessons. The solver and reviewer check correctness within the material's scope. Reading and matching costs are recorded in the cost ledger under the `corpus` stage. [Records and matching](../apps/web/lib/server/corpus.ts) · [Reader](../apps/web/lib/server/corpusReader.ts) · [Prompt text](../apps/web/lib/server/sourcePrompt.ts)

**Worksheet exports.** The API resolves the selected items and applicable answers and solutions, builds a worksheet and brand snapshot, and checks for a matching export. New work goes to `notesover-exports`. Python uses a Jinja HTML template and Playwright/Chromium for PDFs. Word generation uses python-docx with Pandoc conversion for supported math. Structured practice diagrams are rendered from the same data used on screen. The worker uploads the finished file and updates the export record. The browser checks status and downloads it through an authorized route.

**Usage and observability.** The app records model costs by work stage, including recorded tutor usage, and presents them on video and admin views. Monthly usage starts on the first day of the month in Asia/Kolkata. Limits come from account overrides, an applicable organization limit, or environment defaults. The optional Sentry integration captures errors from web and worker. Application logs and audit records carry job and administrative context.

[Tutor server](../apps/web/lib/server/tutor.ts) · [Tutor client](../apps/web/lib/useLiveTutor.ts) · [Export service](../apps/web/lib/server/exports.ts) · [Python export](../services/worker/export.py) · [Usage policy](../apps/web/lib/server/usage.ts)
