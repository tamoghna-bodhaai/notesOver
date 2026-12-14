# API reference

[Documentation home](README.md)

The Next.js route handlers under [`apps/web/app/api`](../apps/web/app/api) serve the web app. Paths below are relative to `/api`. A name in braces is a path parameter. Most writes accept JSON. File inputs and binary outputs are called out in the tables.

In session mode the browser authenticates with the `nb_session` cookie. Authenticated handlers resolve the user server-side. Lesson and video handlers check the owner, share handlers resolve a lesson link or student assignment, and admin handlers check administrative scope. Unauthenticated callers can access health, sign-in bootstrap, and the share route family, whose individual handlers still validate the relevant access token. Typical responses include 400 for invalid input, 401 for a required session, 403 for denied access, 404 for unavailable resources, 409 for stale state, 429 for rate limits, and 503 for unavailable dependencies. Generation quota and budget checks can return 402.

## Sign-in, workspace, and notifications

| Path | Methods | Purpose |
| --- | --- | --- |
| `/health` | GET | Check backing services and report renderer, sandbox, and model capabilities. |
| `/auth/config` | GET | Provide the current sign-in mode, public Clerk configuration, signup mode, and local sign-in availability. |
| `/auth/session` | POST, DELETE | Exchange a verified Clerk identity for an app session or end an existing session. |
| `/auth/dev` | POST | Start a local development session when enabled. |
| `/me` | GET | Return the current user, workspace role, admin access, and usage limits. |
| `/state` | GET, PUT, POST, DELETE | Read, reconcile, or clear the teacher workspace. POST also supports a browser beacon when a page closes. |
| `/notifications` | GET, POST | Read the inbox or mark selected entries or all entries as read. |
| `/support/config` | GET | Retrieve optional support-widget configuration and signed-in visitor details. |
| `/profile` | GET, POST | Read or save `{role, name, board, grades}`. The first save finishes sign-up. The role is fixed once lessons, enrollments or a school invite depend on it. |
| `/student/account` | DELETE | Clear student study data. |
| `/student/enrollments` | POST | Answer or end an enrollment with `{teacherId, action}`, where action is `accept`, `decline` or `leave`. |
| `/student/lessons/{id}/seen` | POST | Mark an assigned lesson as opened. |
| `/students` | GET, POST, DELETE | Teacher only. List students, request enrollment with `{codes}`, or remove one with `{studentId}`. |

## Extraction, video, and voice

| Path | Methods | Purpose |
| --- | --- | --- |
| `/extract` | POST | Extract problems from JSON `{text}` or multipart `file`. |
| `/intent` | POST | Interpret a Quick explanation prompt or follow-up within its current context. |
| `/chat/answer` | POST | Stream a plain-text answer grounded in the supplied thread context and eligible video records. |
| `/script` | POST | Generate a storyboard for the preview path. |
| `/videos` | GET, POST | List the user’s server video jobs or start one. Use JSON for the job request, or multipart when a figure source must accompany it. |
| `/videos/{id}` | GET, DELETE | Read job status and details or delete the job. |
| `/videos/{id}/events` | GET | Subscribe to video progress via Server-Sent Events. |
| `/videos/{id}/approve` | POST | Approve a storyboard, with optional scene edits. |
| `/videos/{id}/pause`, `/videos/{id}/retry`, `/videos/{id}/regenerate` | POST | Pause a job, restart a paused or failed attempt, or regenerate one scene with optional feedback. |
| `/videos/{id}/file` | GET | Play or download a finished MP4. |
| `/videos/{id}/tutor/session`, `/videos/{id}/tutor/usage` | POST | Mint a live tutor session or report its usage. |
| `/videos/{id}/tutor/history` | GET, POST, DELETE | Load, save, or clear tutor conversations. |
| `/voice/presets`, `/voice/presets/{id}` | GET | List the preset catalogue or play a preset preview. |
| `/voice` | GET, DELETE | Read the voice enrollment state or remove voice data. |
| `/voice/clips`, `/voice/upload`, `/voice/clone` | POST | Submit enrollment recordings, upload a reference recording with consent, or build the reference and sample. Personal voice actions require clone access. |
| `/voice/preview` | GET | Play the enrollment preview or reference. |

## Lessons and student links

| Path | Methods | Purpose |
| --- | --- | --- |
| `/lessons` | GET, POST | List owned lessons or create one from syllabus choices and generation settings. |
| `/lessons/{id}` | GET, PATCH, POST, DELETE | Read a lesson, change its settings and order, append additional problems, or delete the lesson. Its generated videos remain in the Library. |
| `/lessons/{id}/events` | GET | Subscribe to lesson job updates via Server-Sent Events. |
| `/lessons/{id}/examples` | POST | Add a worked example or request suggestions. |
| `/lessons/{id}/problems/solve` | POST | Fill missing solutions for selected additional problems. |
| `/lessons/{id}/generate` | POST | Start a batch for `{itemIds, force?}`. |
| `/lessons/{id}/items/{itemId}` | GET, PATCH, DELETE | Read video information for an item, edit its problem data, or remove it. |
| `/lessons/{id}/items/{itemId}/exercise` | POST, PATCH, DELETE | Generate the topic exercise, set `{published}`, or discard it after unpublishing. Here `itemId` identifies the parent topic. |
| `/lessons/{id}/items/{itemId}/file` | GET | Stream an owned lesson item’s finished video. |
| `/lessons/{id}/items/{itemId}/tutor/session` | POST | Start a tutor session for a teacher’s lesson item. |
| `/lessons/{id}/share` | POST | Enable or revoke general sharing through `{on}`. Enabling issues a fresh token. |
| `/lessons/{id}/assignments` | GET, PUT | List the teacher’s students with their progress, or set who has the lesson with `{studentIds}`. |
| `/lessons/{id}/invites` | GET, POST, PATCH | List named invitations and progress, create with `{name}`, or manage a link with `{studentId, active}`. |
| `/lessons/{id}/download` | GET | Stream completed lesson videos as a ZIP in teaching order. |
| `/share/{token}/claim` | POST | Attach a named student invitation to the authenticated account. |
| `/share/{token}/items/{itemId}` | GET | Serve an authorized finished lesson video through a signed redirect or a byte-range response. Exercise files are served through the app so playback requests recheck publication. |
| `/share/{token}/items/{itemId}/practice` | POST | Check an answer with `{action: "check", revision, answer}` or request a solution with `{action: "solution", revision}`. |
| `/share/{token}/progress` | GET, PATCH | Read or merge progress for a personal link or assigned student. |
| `/share/{token}/items/{itemId}/tutor/{action}` | GET, POST, DELETE | For personal or assigned access, get video scene context, start a session, report usage, or manage history. Actions are `video` (GET), `session` and `usage` (POST), and `history` (GET, POST, DELETE). |

## Textbooks & notes

Teacher accounts only. Reads are open to the owner and, when shared, to teachers of the same school. Changes are owner only. `POST /lessons` and `PATCH /lessons/{id}` accept `source: {corpusId, mode}` with mode `close` or `guide`; `null` means AI generated.

| Path | Methods | Purpose |
| --- | --- | --- |
| `/corpora` | GET, POST | List usable materials, or create one with `{name, board?, grade?, subject?}`. |
| `/corpora/{id}` | GET, PATCH, DELETE | Read files, sections, and style; update details, `style`, or `shared`, or request `detectStyle`; delete. |
| `/corpora/{id}/files` | POST | Upload one multipart `file`, up to 30 MB and 60 pages. Reading continues in the worker. |
| `/corpora/{id}/files/{fileId}` | POST, DELETE | Read a failed file again from where it stopped, or remove it. |
| `/corpora/{id}/sections/{sectionId}` | GET | Read one section's transcript. |
| `/lessons/{id}/source-match` | POST | Find the sections that teach each lesson item and flag topics the material doesn't cover. |

## Documents and branding

| Path | Methods | Purpose |
| --- | --- | --- |
| `/lessons/{id}/worksheet` | GET | List exportable questions and solution availability by worksheet kind. |
| `/lessons/{id}/exports` | POST | Request a PDF or Word file using selected items, worksheet kind, variant, options, and optional branding. |
| `/exports/{id}`, `/exports/{id}/file` | GET | Read export status or download the completed file. |
| `/brand-templates` | GET | List branding templates and configuration choices. |
| `/brands` | GET, POST | List or create reusable brand profiles. |
| `/brands/{id}` | GET, PUT, DELETE | Read, update, or remove a profile. |
| `/brands/preview` | POST | Queue a sample PDF using the supplied branding draft. |

## Administration

| Path | Methods | Purpose |
| --- | --- | --- |
| `/admin/overview`, `/admin/audit` | GET | Read dashboard statistics or query the audit log. |
| `/admin/users`, `/admin/users/export` | GET | Query scoped users or download their CSV. |
| `/admin/users/{id}` | GET, PATCH, DELETE | Inspect or update the user, or delete the account as a platform admin. |
| `/admin/users/{id}/sessions` | DELETE | Revoke all sessions for a user as a platform admin. |
| `/admin/orgs` | GET, POST | List scoped organizations or create one as a platform admin. |
| `/admin/orgs/{id}` | GET, PATCH | Read or update an organization. |
| `/admin/orgs/{id}/members/{userId}` | PATCH, DELETE | Change a member role or remove a member. |
| `/admin/invites` | GET, POST | List enrollment invites or create them for contacts. |
| `/admin/invites/{id}` | DELETE | Revoke an enrollment invite. |
| `/admin/videos/{userId}/{videoId}/resume`, `/admin/videos/{userId}/{videoId}/dismiss` | POST | Resume an eligible job or dismiss its alert. |
| `/admin/announcements` | GET, POST | List or create announcements. |
| `/admin/announcements/{id}` | PATCH, DELETE | End or remove an announcement. |

The video operations pages at `/admin/videos` and `/admin/videos/[userId]/[videoId]` read their lists and details on the server. The API exposes their resume and dismiss actions. [Admin video pages](../apps/web/app/admin/videos)
