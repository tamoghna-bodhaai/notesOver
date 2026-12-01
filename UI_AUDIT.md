# notesOver UI audit: loopholes, edge cases, missing links, lost state

_Date: 2026-12-01. Method: static review of `apps/web` (store, every page and component, API routes, server job/state code). Findings were traced in code, not reproduced in a browser._

**Status (2026-12-01):** All 27 items fixed; the typecheck and `next build` pass, but nothing has been tried in a browser. Decisions: #5 keep videos when deleting a material; #6 keep videos and uploads when deleting a chat; #8 a video made from a material page is added to the chat that uploaded it, or to a new chat; #15 delete-all keeps onboarding and theme; #19 the model decides revision vs new question (`/api/intent` with `mode: "followup"`), keywords only offline. Extra: open tabs stay in sync (BroadcastChannel after each save), and when several tabs reload at once only one resumes interrupted work.

Severity: **High** = the user sees the wrong state or gets stuck. **Medium** = broken/misleading links or lost/out-of-sync state. **Low** = polish.

---

## High

### 1. Library shows failed and paused videos as "Generating"
- **Where:** `app/library/page.tsx:98,103`
- **Problem:** Only `done` is checked; anything else gets a spinner, "Generating" and its `subStatus`.
- **Fix:** Branch on status the way `app/app/page.tsx:67-70` does: `failed` → red "Failed", `paused` → "Paused", review stage → "Needs review", otherwise spinner. Use the same label in the footer line.

### 2. "Retry the affected material" with no retry action
- **Where:** `lib/store.ts:441`, `app/materials/[id]/page.tsx:53`, `components/ChatThread.tsx` (failed bot turn)
- **Problem:** The message asks for a retry, but there is no way to retry. Re-uploading is the only way out.
- **Fix:** Add `retryMaterial(id)` in the store. It re-runs `extract()` from the saved source file (see #3) or from stored text for text materials. Show a "Try again" button on the failed material page and on failed chat turns. For a chat turn, re-run the routing step for that message.

### 3. Reloading kills extractions and chat replies that are in progress
- **Where:** `lib/store.ts:76-79` (`hydrate`), `lib/source-files.ts`
- **Problem:** Uploaded files live only in memory, so a reload marks the work failed and loses the file.
- **Fix:** Save source files in IndexedDB (a `files` object store keyed by material id) when they are uploaded. On hydrate, restart extraction for `extracting` materials whose file is still stored, instead of failing them. Also store the original text for text materials. Resume `thinking` messages after their materials finish.

### 4. "Original image/PDF" preview disappears after a reload
- **Where:** `components/ProblemReview.tsx` (`SourcePreview`)
- **Fix:** Read from the IndexedDB file store added for #3 (an async `getSourceFile(id)`), falling back to the in-memory map.

### 5. Deleting a material leaves its videos orphaned
- **Where:** `lib/store.ts:323`, `app/videos/[id]/page.tsx:38`
- **Problem:** The video page loses its problem text, and Back goes to `/` (the marketing page).
- **Fix:** In the confirmation, list the videos that will be affected, and either delete them too (calling `deleteVideo` for server jobs) or keep them and their problems. In any case, make the video page's fallback back link `/library`, not `/`.

### 6. Deleting a chat is instant and leaves its records behind
- **Where:** `components/AppShell.tsx:56`, `lib/store.ts:488`
- **Fix:** Add an inline confirm (or an "Undo" toast). Choose a policy: either keep the videos and materials in the Library (state this in the confirmation), or delete materials that only that thread uses. Also redirect to `/app` if the deleted thread is the one open.

### 7. A deep link on first visit loses its destination
- **Where:** `components/AppShell.tsx:102`, `app/onboarding/page.tsx:33`
- **Fix:** Redirect to `/onboarding?next=<path>`. `finish()` then does `router.replace(next ?? "/app")`, after checking that `next` starts with `/` and not `//`. Optionally skip onboarding for `/videos/*` deep links.

### 8. "Make the video" can be double-clicked; the video isn't linked to a chat
- **Where:** `app/materials/[id]/page.tsx:118`
- **Problem:** Two clicks start two paid jobs, and the video never appears in chat history.
- **Fix:** Add a `busy` state that disables the button after the first click. Optionally create a thread for the video, or show a "Made from material X" entry so it can still be found.

---

## Medium: links

### 9. `/upload` redirects to the landing page
- **Where:** `app/upload/page.tsx:5`
- **Fix:** `redirect("/app")`.

### 10. Buttons labelled "library" go to `/app`
- **Where:** `app/videos/[id]/page.tsx:36`, `app/voice/page.tsx:63`, `app/voice/page.tsx:95`
- **Fix:** Point them at `/library`, or rename them to "New chat" / "Start a lesson" where `/app` is the right target. The preset step reads best as "Use X for new videos" → `/app`.

### 11. Video Back link ignores where the user came from
- **Where:** `app/videos/[id]/page.tsx:38`
- **Fix:** Use `router.back()` when the previous page was in the app, otherwise fall back to the owning thread (look up `threads` for a message containing the video id), then the material, then `/library`. Hide the synthetic `restored` material as a target.

### 12. Stale voice preview after re-cloning an uploaded voice
- **Where:** `app/voice/page.tsx:81`
- **Fix:** Store a `previewVersion` (a timestamp) in `voice` when `cloneVoice` succeeds and use `?v=${previewVersion}`. The server can also send `Cache-Control: no-store`.

### 13. Notifications toggle stays "on" when the browser blocks it
- **Where:** `app/settings/page.tsx:87`
- **Fix:** Ask for permission first and save `notifications: granted`. When denied, keep the switch off and show the "blocked" hint.

---

## Medium: state

### 14. "Delete all my data" leaves tutor transcripts behind
- **Where:** `lib/useLiveTutor.ts:11`, `lib/store.ts:852` (`deleteAllData`), `lib/store.ts:753` (`deleteVideo`)
- **Problem:** Privacy issue: the setting promises to delete everything.
- **Fix:** In `deleteAllData`, remove every `localStorage` key starting with `tutor-history:`. In `deleteVideo`, remove `tutor-history:<id>`. Better still, move the history into the store/SQLite so one path covers it.

### 15. Delete-all also resets onboarding
- **Where:** `lib/store.ts:862`
- **Fix:** Keep `settings.onboarded` (and the theme) when resetting, unless a full reset is wanted. Decide which, and say so in the setting's hint.

### 16. The storyboard draft is copied only once
- **Where:** `components/StoryboardReview.tsx:7`
- **Problem:** Scenes that arrive later, or a re-planned script, leave an old or empty draft and a disabled button.
- **Fix:** Reset the draft when the server's scene content changes and the user hasn't edited it yet (track a `dirty` flag), or key the component on `video.id + JSON hash of scenes`.

### 17. "Render requested" can hang
- **Where:** `components/StoryboardReview.tsx:23`
- **Fix:** After a successful approve, `patchVideo` straight to `stage: "voicing"` / "Starting the renderer". If the poll still shows `review` after N seconds, clear `accepted` and show an error.

### 18. The chat composer allows a send while the previous turn is unresolved
- **Where:** `app/chat/[id]/page.tsx:15`, `lib/store.ts:423`
- **Fix:** Treat any bot message in `thinking` as busy (not just the last one), and while files are extracting. When resolving `previousTurn`, use the latest turn that has `problemIds`, or a `pick` turn's pool.

### 19. Follow-up detection is a keyword regex
- **Where:** `lib/store.ts:463`
- **Problem:** "can you go slower" creates a new material instead of revising the video.
- **Fix:** When there is a previous problem, always send the message to `/api/intent` with that problem as context, and let the model decide "new question vs revision". Keep the regex only for offline mode, and widen it (slower, simpler, depth, differently, …).

### 20. A paused video resumed elsewhere stays "Paused"
- **Where:** `lib/store.ts:560`
- **Fix:** Also poll `paused` server videos, less often (for example every 10 s), or listen for `visibilitychange` and run `restoreServerVideos` when the tab is focused.

### 21. The "My voice" narrator silently produces a preview when no voice is set up
- **Where:** `components/Composer.tsx:168`, `lib/store.ts:533`
- **Fix:** Disable "My voice" (with a link to `/voice`) when `voice.status !== "ready"`, or show the `RenderNote` text in the chat reply ("Preview only. Set up your voice to get an MP4.").

---

## Low

| # | Issue | Where | Fix |
|---|---|---|---|
| 22 | All videos that are still rendering get the heading "Let's see why this works" | `videos/[id]/page.tsx:80` | Use `video.title` |
| 23 | Native `window.confirm` on the voice page | `voice/page.tsx:40` | Inline confirm like Settings |
| 24 | Light/dark theme flash on load | `app/layout.tsx` | Small inline script that reads a cached theme from `localStorage` before paint |
| 25 | File-limit error is misleading and names only one over-size file | `Composer.tsx:113` | Name every rejected file; say which ones were kept |
| 26 | A failed script call is only logged; the preview plays placeholder narration | `store.ts:679` | Set a `video.notice` and show it on the player |
| 27 | Chat hint "Videos take a few minutes" shows even when no video was started | `chat/[id]/page.tsx:31` | Show it only when the thread has running videos |

---

## Suggested order
1. #1, #9, #10, #13, #22: one-line fixes.
2. #14, #6, #8: privacy issue, plus guards against data loss and duplicate paid jobs.
3. #3 + #4 + #2: save source files in IndexedDB, then add retry on top.
4. #5, #11, #7: deletion cascades and the navigation model.
5. #16–#21: chat/storyboard sync.
