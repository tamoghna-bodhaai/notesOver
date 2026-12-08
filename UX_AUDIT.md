# notesOver UX audit: usability, routing, accessibility, ease of use

_Date: 2026-12-08. Method: read every route and shared component in `apps/web`, then tested the running app (`localhost:3001`) in Chrome at 1280px and at a 390px phone width, with an automated pass over 19 routes (page titles, headings, landmarks, unlabelled controls, WCAG text contrast). Complements `UI_AUDIT.md` (2026-12-01, state bugs, all fixed); nothing here repeats it._

**Status (2026-12-08, same day):** Fixed with teachers as the main persona. `next build` and `tsc` pass. Checked in Chrome at desktop width and 390px: the sidebar, lesson page and its "⋯" menu (keyboard), phone layouts, present mode, all three 404 states and the chapter-switch prompt. "Delete all my data" was changed but not run, because it is destructive.
- **Navigation:** the sidebar is now Create lesson (primary) → Home · Lessons · Syllabus · Library → Quick explanations (formerly "Question chats") → Voice & narrators · Settings. A left bar marks the active page. Lesson, material and lesson-creation pages have breadcrumbs. Back links say where they go ("Back to lesson"). Lesson pages link videos with `?from=` so Back returns to the lesson. Present mode has no app chrome and has a full-screen button. On phones the header button is "Create lesson", or "New quick explanation" inside explanations.
- **Not done:** #13 captions for `Stage` (no captions track is available to it yet). Arrow-key navigation for the Settings theme switch. The KaTeX MathML output change in #12.

Severity: **High** = blocks a task, loses data or breaks trust. **Medium** = confusing, inconsistent or hard to use with a keyboard or screen reader. **Low** = polish.

---

## Summary

The core teacher flow works and the basics are in place: landmarks, `aria-current` on navigation, labelled icon buttons, a visible focus ring, reduced-motion support, and mostly good error copy. The biggest problems are:

1. **On phones, the Explain composer's Send button is off-screen** (#1), and the lesson outline is crushed (#2).
2. **The app has two audiences with no clear split.** The landing page, onboarding and navigation switch between "teacher building lessons" and "student who is stuck" (#4).
3. **Routes with no matching content fail badly.** You get Next's default black 404, a bare red line, or an endless spinner (#5, #6).
4. **Muted text fails contrast** on every page in both themes (#9).
5. **"Delete all my data" leaves lessons and live student links behind** (#3).

---

## High

### 1. Mobile: Send and Attach are pushed off-screen on `/explain` (and in chats)
- **Seen:** at 390px the page scrolls sideways (scrollWidth 415px). Send sits at x=396–415 and Attach at 369–388, both beyond the visible edge. The voice and depth pills plus the camera, attach and send buttons don't fit on one row.
- **Where:** `components/Composer.tsx` (toolbar row `flex items-center gap-2 px-3 pb-3`)
- **Fix:** let the row wrap (`flex-wrap`), or collapse the two pills into one "Options" pill under ~420px. Keep Send pinned right (`ml-auto shrink-0`). The `max-w-[9rem]` on the voice label isn't enough on its own.

### 2. Mobile: lesson outline rows are crushed and their icons overlap the text
- **Seen:** on `/lessons/[id]` each row has up to 7 icon buttons (32px wide) in a fixed right column. Titles wrap one or two words per line, and the icons draw over "Ready $0.06". The sticky batch bar takes about a quarter of the screen.
- **Where:** `app/lessons/[id]/page.tsx` (outline `<li>`, batch bar)
- **Fix:** under `sm`, show Watch plus a "⋯" menu (Regenerate, Edit, Move, Remove), or move the actions below the text. Make the batch bar a compact bottom bar on mobile.

### 3. "Delete all my data" keeps lessons and their public student links
- **Where:** `app/api/state/route.ts:28` (DELETE removes jobs, voice, snapshot and files, but not `lessons`), `app/settings/page.tsx` (copy lists "Materials, videos, chats…")
- **Problem:** after "delete everything", the lessons still exist and any shared `/l/<token>` link keeps serving to students. That is a privacy and trust issue.
- **Fix:** delete the user's lessons (or at least clear `shareToken`) in that handler, and add "lessons and student links" to the Settings copy.

### 4. Two audiences, one front door
- **Seen:**
  - Landing hero: "Build video lessons for your class" (teacher). Closing section: "What are you stuck on?" (student).
  - Onboarding: "Upload your notes / Lend us your voice / Watch it explained" (student). It then lands on `/app`, "Plan your next lesson" (teacher).
  - Syllabus "Video" buttons create a **Question chat** with the generated prompt "Explain X for a CBSE Class 10 student", so a teacher's syllabus video shows up under "Question chats".
- **Impact:** first-run users don't know which mode they're in, and the sidebar's "Question chats" fills with syllabus requests.
- **Fix:** decide the main persona (the code and nav say teacher). Rewrite the onboarding panels to match the teacher flow: pick a syllabus topic → add worksheet problems → present or share. Rename "Question chats" to something like "Quick explanations", and stop syllabus "Video" prompts from reading as questions (give them a real title such as the topic name).

### 5. Not-found and error states are inconsistent, and some are dead ends
| Route | What the user sees |
|---|---|
| `/does-not-exist` | Next's default **black** 404 panel inside the light app shell |
| `/l/<bad or revoked token>` | Full-screen black "404 This page could not be found." Students get no explanation |
| `/lessons/<bad id>` | A single red line, "Lesson not found", top-left; no heading, no link back |
| `/lessons/<id>/present` when the fetch fails | Endless spinner (`.catch(() => {})`) |
| `/chat`, `/videos`, `/materials` with a bad id | Good: friendly empty state with a way out |
- **Fix:**
  - Add `app/not-found.tsx` and `app/error.tsx` that use `EmptyState`.
  - Add `app/l/[token]/not-found.tsx`: "This lesson link isn't active. Ask your teacher for a new one."
  - On the lesson page, give the load error a heading and a "Back to lessons" link.
  - In present mode, show the error instead of spinning forever.

### 6. Picking items from a second chapter silently clears the selection
- **Where:** `app/lessons/new/NewLessonForm.tsx` (`picker.toggle`)
- **Problem:** a lesson covers one chapter, so ticking a box in chapter B throws away everything ticked in chapter A, with no warning, undo or announcement.
- **Fix:** either confirm ("Start over in *Polynomials*? You'll lose 4 items from *Real Numbers*"), or disable checkboxes in other chapters and explain why. Announce the change through a `role="status"` region.

---

## Medium: routing and navigation

### 7. Page titles: 12 of 19 routes are just "notesOver"
- **Seen:** only `/`, `/app`, `/topics` and `/lessons/new` set a title. `/explain`, `/lessons`, `/lessons/[id]`, `/library`, `/voice`, `/settings`, chats, videos and materials all show "notesOver", so tabs, history and screen-reader page announcements are indistinguishable.
- **Fix:** add a `metadata` export where the page is a server component (`/lessons`). For client pages, set `document.title` in an effect, or split each page into a server wrapper with `generateMetadata`. Use the pattern "Real Numbers · Lessons · notesOver".

### 8. Navigation targets that don't match where the user came from or what they expect
- **Present mode keeps the full app sidebar** (`/lessons/[id]/present`). For projecting in class, hide the chrome as `/l/` does, and add a fullscreen button.
- **The "Leave" button on a generating video** goes to `/app` (lesson planning), not back to the chat or lesson that started the video. Use the same `back` value the Back link already computes.
- **The mobile header "+"** always means "Create lesson", even inside Explain or a chat, where a user would expect "New chat".
- **The lesson page's Present button** is disabled with `pointer-events-none opacity-40` but can still be focused and activated by keyboard. Render a disabled `<button>` instead, or add `aria-disabled` and `tabIndex={-1}`.
- **The lesson breadcrumb** shows raw ids: "mathematics", and settings as "medium · intuitive". Elsewhere they read "Maths" and "Standard · Intuitive".
- **A lesson with 13/14 videos ready** is listed as a "Draft" with "Continue preparing", and "Recent lessons" says nothing is ready. Consider calling it "Ready (1 missing)", or count failed or skipped items separately.

---

## Medium: accessibility

### 9. Muted text fails WCAG AA contrast everywhere
- `--text-muted` is 3.24:1 on the light canvas and 3.38:1 on white. In dark theme it is 4.01:1 on the canvas and 3.70:1 on surfaces. AA needs 4.5:1 for text this small (12–13.5px).
- It appears on every route: sidebar group labels, syllabus unit headings, chapter meta ("2 topics · 2 ready-made visuals"), "soon" chips, captions, and placeholders.
- `--accent-yellow` on light is 3.71:1. It's used for small "Paused" text and video notices.
- **Fix:** light muted → about `#6e6e78` (≈4.9:1), dark muted → about `#868d99`, light yellow → about `#8a6500`. Keep the lighter shade only for decorative or disabled elements.

### 10. Dialogs and menus don't manage focus
- **Mobile nav drawer** (`AppShell`), the **"How should we explain it?" sheet** (`materials/[id]`) and the **player's "More options" menu**: no focus trap, no initial focus, focus not returned to the trigger, no Escape key on the drawer, sheet or player menu, and the page behind still scrolls.
- Composer menus are marked as `role="menu"` but have no arrow-key navigation and don't focus their first item.
- **Fix:** use the native `<dialog>` element with `showModal()`, which gives focus trapping, Escape and an inert background for free, or add a small `useFocusTrap` hook. For the menus, either implement roving focus or drop the `role="menu"` semantics, which promise arrow keys, and keep plain buttons.

### 11. No skip link; keyboard users tab through 30+ sidebar links on every page
- **Fix:** add `<a href="#main" class="sr-only focus:not-sr-only">Skip to content</a>` as the first element in `AppShell`, and `id="main"` on `<main>`.

### 12. Controls and status that only make sense visually
- Lesson outline checkboxes are all labelled "Select item". Use something like `Select "Why Every Number Has a Prime Recipe"`.
- Icon-only row actions (Watch, Open, Regenerate, Edit, Up, Down, Remove) have labels but are tiny: 32px on desktop and 24px or less on mobile (17 controls under 24px). Moving the first item up or the last item down does nothing, but the buttons aren't disabled.
- "Remove from lesson" runs at once with no confirmation or undo. Deleting a lesson uses the native `window.confirm`; deleting a chat or material uses an inline confirm. Pick one pattern: inline confirm or an undo toast.
- The lesson-creation error (`NewLessonForm`) has no `role="alert"`.
- The Budget field saves on blur, gives no feedback, and has no currency. Costs are shown in USD to an Indian teacher audience; decide whether to show USD or local currency.
- Onboarding dots use `role="tablist"`/`tab` without tab panels. Use plain buttons labelled "Go to step 2 of 3".
- The Library's Materials/Videos tabs have no `role="tabpanel"`, `aria-controls` or arrow-key handling.
- The voice-recording progress bar has no `aria-valuemin` or accessible name.
- `MathText` builds screen-reader text from LaTeX (`speakLatex`). It handles only fractions and powers, so most other notation is read out as raw command names. Consider KaTeX's MathML output (`output: "htmlAndMathml"`) instead.

### 13. The generated video player
- Good: keyboard handling on the player region, labelled controls, captions on by default.
- The custom controls auto-hide with `aria-hidden` while they can still receive focus through `onFocusCapture`. Check that a screen reader can reach them.
- `Stage` (present mode and student link) uses a bare `<video autoPlay>` with no captions track. Students on shared links get no captions, unlike in the Player.

---

## Low: ease of use and polish

- **Sidebar chat titles show raw LaTeX text**, e.g. "If f(x)= begin cases x+…" and "Evaluate S∫²…". Strip `\commands` when making the title in `problemTitle`, or let the model write a short title.
- **Inconsistent names for video length:** Short/Medium/Deep (material sheet, lesson header), Quick/Standard/Deep dive (composer), Short (~2 min)/Standard (~4 min)/Deep (~7 min) (new lesson form). Use one vocabulary.
- **The syllabus page offers two actions on every topic and subtopic** ("Start lesson" and "Video"), which gets busy. Consider making the row itself start a lesson and moving "Quick video" into a "⋯" menu.
- **The Library's video empty state** says "Pick a problem and tap 'Explain this'" but offers no button. Add a CTA like the Materials empty state has.
- **The "Generate selected" button is disabled** with no hint why. Add helper text such as "Tick items that aren't made yet".
- **`themeColor` is fixed to the light colour**, so the mobile browser bar stays light in dark mode. Use the `media`-based pair.
- **The voice "Ready" screen's primary CTA is "Go to library".** For teachers, "Back to lessons" or "Create lesson" fits better.
- **The landing page's "Try the tutor" and "Explain a question"** send first-time visitors through student onboarding before they can try anything.
- **Next's dev-mode "N" badge** overlaps the bottom-left account chip in dev only. Ignore it.

---

## Suggested order
1. #1, #2 (mobile blockers), #3 (privacy), #5 (404 and error pages).
2. #9 contrast tokens (a two-line CSS change), #11 skip link, #7 page titles.
3. #4 persona and onboarding copy, #6 chapter selection, #8 navigation targets.
4. #10, #12, #13 accessibility pass, then the low items.
