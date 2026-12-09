# notesOver teacher UX audit: classroom readiness and SaaS gaps

_Date: 2026-12-09. Method: walked the running app (`localhost:3001`) in the built-in browser at 1366×768 (a typical classroom laptop or projector) and 768×1024 (a tablet). Read the code behind each step. The persona is a CBSE or ICSE teacher who has never seen a demo, preparing tonight and teaching tomorrow. This builds on `UX_AUDIT.md` (2026-12-08) and `UI_AUDIT.md` (2026-12-01) and doesn't repeat what they fixed._

**Status (2026-12-09, same day): the four "before any classroom pilot" items are fixed.** `tsc` passes; checked in the browser at 1366×768. `next build` was not run, because the dev server was using `.next`.
- **#1 prompt on screen:** new lesson videos already got the "study" card. 6 older videos still had the prompt card, and `npm run db:refresh-intros -w @notesover/web -- --apply` re-rendered just their opening card from the saved run (no model or voice calls, $0 logged). A dry run now finds 0. The worker and the script share `jobStudyText()` in `lib/server/lessons.ts`.
- **#2 projector:** present mode has its own type scale (`.present-scale`, about 22px on a 1366px screen), the video fits the screen height, the outline sits under the player and stays on screen at 768px, the counter is in sentence case, and diagrams scale up.
- **#3 unfinished state:** "Solution pending" and "Check for solutions" are gone from present mode and the student link. Finished solutions appear on their own (checked every 30 s). Steps open paused with a large Play button. Budget and sharing says how many videos students won't see yet.
- **Offline:** "Save offline" on the lesson page downloads every finished video, numbered in teaching order, as one zip streamed from storage (`/api/lessons/[id]/download`, `lib/server/zip.ts`). Checked with `unzip -t` on a 13-video lesson.

Severity: **P0** = embarrassing in front of a class, or blocks the task. **P1** = the teacher hesitates, needs to ask someone, or loses trust. **P2** = polish.

---

## Verdict

**Building a lesson** (syllabus → tick topics → Create lesson) already needs no demo. The board/class/subject pills, the one-chapter guard and the sticky "Create lesson" bar are clear.

**Teaching** and **following up** are where a teacher would still need help or would be caught out:
1. Generated topic videos show the system prompt on screen in front of the class (#1).
2. Present mode uses desk-reading text sizes on a projector and shows unfinished state to the room (#2, #3).
3. The lesson page is organised around how the system stores things (Topic / Concept visual / Exercise / Worked example / Problem, with prices in USD), not the order the teacher will teach in (#4, #5).
4. After class there is nothing: no class roster, no assignment, no view of who watched or what they got wrong (SaaS gaps).

---

## The teacher's day, step by step

### A. First visit (landing → onboarding → Home)
Works. The persona is consistent now, and three onboarding panels then "Create your first lesson" is the right length.
- **P2** Home says "Plan your next lesson" even for a teacher with four lessons in progress. On a teaching day the question is "What am I teaching today?" Put the most recently edited lesson first with **Present** as its main button, so present mode is one click from Home.
- **P1** "Real Numbers: 13 of 14 videos ready" sits under *In progress*, and *Ready to teach* is empty. One failed or skipped video keeps a usable lesson out of "Ready". Show "Ready · 1 skipped" and allow presenting from the card.

### B. Building a lesson (`/lessons/new`)
- **P1** The syllabus line reads "topic list **awaiting teacher review**" (also on `/topics`). A teacher reads this as "this content isn't checked, don't trust it". That is internal QA state; take it out of the teacher UI or replace it with "Syllabus 2026-27 · official source".
- **P1** The sticky bar doesn't say what will happen: how many videos will be made, roughly how long they take, or whether clicking costs anything. Add one line, e.g. "Creates 2 topic videos + worked examples · ready in about 10 min".
- **P2** Three dropdowns (Depth, Style, Narrator) plus a checkbox in a single row. Most teachers will never change Style. Collapse Depth/Style/Narrator into a single "Standard · Intuitive · Ananya (Hinglish) — Change" summary, as the lesson page already does.
- **P2** The only subjects are "Maths / Science" for Class 10. That's expected while the catalogue is in progress, but the "soon" chips for West Bengal and 1–8 should explain what "soon" means, or be hidden.

### C. Preparing the lesson (`/lessons/[id]`)
- **P0 → #4. The page is organised by content type, not teaching order.** Sections run Topic videos → Exercises → Worked examples → Additional problems. Present mode then plays them in a separate order (`lessonOrder.ts`) that the teacher never sees while preparing. Show one ordered **run sheet** (what will play in class, top to bottom), with drag to reorder, and group items under the run sheet instead of under type headings.
- **P1 → #5. Too many terms.** A teacher meets *Topic, Concept visual, Exercise, Worked example, Problem, Draft, Published, Generate, Generate exercise, Generate missing exercises, Suggest example, Suggest worked examples, Add problems, Add worked example* on a single page. Consolidate to three nouns teachers already use: **Explanation video**, **Solved example**, **Practice sheet**.
- **P1** Near-duplicate videos: "Why Every Number Has a Prime Recipe" (Topic) and "Why Every Number Has Prime DNA" (Concept visual) explain the same theorem. Either merge them, or explain the difference ("concept visual = 60-second animation, no worked steps").
- **P1** Extraction artefacts are shown to the teacher as problem text: "Suppose they both start at the **[text cut off in image]**". Flag these items ("Part of this problem couldn't be read — edit or re-upload") instead of quietly listing them as "Not made yet".
- **P1** Prices on every row ($0.06, $0.05 …) in USD. A teacher doesn't decide anything based on six cents. Move cost to Budget and sharing, show it in ₹, and keep rows to status only.
- **P1** "Budget and sharing" bundles two unrelated jobs. Sharing is a main action (after Present), so give it its own **Share with students** button. Budget belongs in Settings or an admin view.
- **P2** The delete-lesson trash icon sits right next to **Present** in the header (and on a tablet it is the next tap target). Move it into a "⋯" menu.
- **P2** On a 768px tablet the full sidebar stays open and takes about 35% of the width. Switch to the drawer below `lg`.

### D. Teaching in class (`/lessons/[id]/present`)
- **P0 → #1. The system prompt is shown on screen.** Topic videos open with the title card "Here's what we are going to solve", followed by `Explain "Fundamental Theorem of Arithmetic" for a CBSE Class 10 Maths student (chapter: Real Numbers).` That string is `topicPrompt()` in `lib/server/lessons.ts:74`, passed to the pipeline as if it were the problem statement. Students see the instruction to the AI. Fix: send topic items with a separate teacher-facing statement (the topic name, or "Fundamental Theorem of Arithmetic"), keep the instruction in a field the renderer never shows, and regenerate the affected cached videos.
- **P0 → #2. Projector legibility.** Present mode uses the app's desk type scale: worksheet questions at 14.5px, captions and outline at 12–13.5px, the lesson title at 16px. Nobody beyond the first two rows can read that. Present mode needs its own scale (questions ≥ 28px, title ≥ 32px, high-contrast theme) and should fit the video to the viewport height. At 768px tall the "Lesson outline" jump list sits below the fold today.
- **P0 → #3. Unfinished state is shown to the class.** Each question on a projected practice sheet shows "Solution pending" and a "Check for solutions" button. The student link shows the same (`/l/<token>`). Present mode should hide steps that aren't ready (or show them only on the teacher's screen), and sharing should warn when items are still pending.
- **P1** Every step autoplays (`LessonVideo.tsx:30,40`). In class, a teacher usually introduces a step before playing it. Open each step paused, with a large Play button, and keep autoplay as an option.
- **P1** No teacher controls for live use: no "reveal answer" on MCQs, no pen/annotate over a paused frame, no blank whiteboard step, no timer for a practice sheet. Pause-and-ask is the core classroom gesture, and the live tutor is built for students. A teacher-facing "pause and annotate" would be used daily.
- **P1** No offline playback. Lesson videos pass `downloadable={false}`, and there is no "Prepare for offline" option. School Wi-Fi is the most common way a live lesson fails. Let the teacher save a lesson (video files, a PWA cache, or one zip) before class.
- **P2** "Video 1 **Of** 13" and "Step 1 **Of** 1": the `capitalize` class on the counter (`LessonStage.tsx`) capitalises every word, including the screen-reader label ("Basic Proportionality Theorem (Proof) And Its Converse Exercise"). Use sentence case.

### E. After class (student links)
- **P1** Student invites are created one name at a time, for each lesson (`StudentInvites.tsx`, `lessonInvites.ts`). For 3 sections × 40 students × 10 lessons, that is 1,200 manual entries. See *Class and roster* below.
- **P1** The shared practice sheet is read-only: students can't choose an MCQ option or submit an answer, so the teacher learns nothing.
- **P2** The student page title is the generic "Lesson · notesOver"; use the lesson title. A WhatsApp share preview (Open Graph title/image) matters more in India than email.

### F. Library, voice, settings
- **P1** Library cards are named after the uploaded file: "image.png" (×10), "Screenshot from 2026-12-08…", "hellow". Failed uploads ("Couldn't read this file") stay mixed in. Name materials from their content ("Ch 1 Ex 1.2 · 6 problems"), add rename, search and a filter by lesson, and group failures with a retry option.
- **P2** Settings has no teacher profile (name, school, default board/class/subject). The app asks for board/class every time and defaults to CBSE 10.
- **P2** The voice-clone consent screen is good. Add how long recording takes (e.g. "about 3 minutes, 20 sentences") before "I understand, continue".

---

## Accessibility (what's new since the last audit)

The previous fixes hold: skip link, landmarks, page titles, aria-current, the chapter-switch alertdialog, `role="status"` announcements.
- Present mode type scale (#2) is also a low-vision issue for students in the room.
- Generated videos: check caption contrast on the yellow-on-black title cards and that no text in the rendered video is the only copy of information (the problem statement should also be on the page, and it is for problems but not topics).
- The tutor is voice-first. Students who can't speak aloud in class (or are deaf or hard of hearing) need a typed input with the same context.
- The UI is English only, while narration is Hindi, Hinglish and Bengali. A Hindi UI toggle would widen the teacher base far more than any styling change.

---

## Gaps for a complete, professional ed-tech SaaS

Ordered by how soon they would come up with a paying school.

| # | Gap | Today | What "complete" looks like |
|---|---|---|---|
| 1 | **Accounts and sign-in** | `AUTH_MODE=demo` only; login and signup are "next milestone" | Email OTP + Google sign-in (teachers use school Google accounts), password-free; session expiry; account deletion |
| 2 | **Schools and roles** | Single user; no org, admin or co-teacher | School workspace → admin, teachers, students; share lessons within a department; usage seen by the school admin |
| 3 | **Class and roster** | Per-lesson invite links typed one at a time | Classes (10-A, 10-B) with a roster imported from CSV or Google Classroom; assign a lesson to a class in one step; a class join code or QR on the projector |
| 4 | **Assignments and student analytics** | Share link; no submissions | Due dates, MCQ auto-grading, who watched how much, the most-asked tutor questions per step, a printable class report |
| 5 | **Content quality loop** | Teacher-review flag shown as text; no "report a mistake" | Preview and approve each video before students see it (the storyboard review exists for quick explanations; bring it to lessons); a "this step is wrong" flag that regenerates the scene; a reviewed badge on syllabus content |
| 6 | **Ready-made content** | Every lesson starts from zero and costs generation time | A shared catalogue of pre-generated, reviewed videos per syllabus topic (the cache already de-duplicates), so a new teacher gets a lesson in seconds |
| 7 | **Billing and plans** | USD cost per video and a per-lesson budget | ₹ pricing, a free tier, monthly video credits per teacher, school invoicing (GST), Razorpay/UPI |
| 8 | **Offline and low bandwidth** | Streaming only | Download a lesson before class; adaptive bitrate (the architecture plan mentions HLS); small low-resolution rendering for phones on mobile data |
| 9 | **Print and export** | None | Practice sheet → printable PDF with answer key; lesson → slide deck or one-page handout; QR on the sheet that links to each solution video |
| 10 | **Integrations** | None | Google Classroom (roster + assignment), WhatsApp share with a preview, embed in an LMS (LTI) or school site |
| 11 | **Help and support** | No help link | A "?" on each page with a 30-second clip; a sample lesson preloaded for new accounts; an in-app chat or contact form; a status page |
| 12 | **Compliance and trust** | Delete-all exists; voice consent screen | DPDP Act 2023 (India) consent for children's data, parental notice for student accounts, a data processing agreement for schools, retention policy for tutor transcripts and voice clips, privacy policy and terms pages |
| 13 | **Reliability and observability** | Health endpoint, job heartbeats | Error tracking (Sentry), uptime alerts, an email or in-app notice when a long generation fails overnight, backups |
| 14 | **Localisation** | English UI | Hindi (then Bengali) UI strings; numbers and dates in Indian format |

---

## Suggested order

1. **Before any classroom pilot:** #1 (prompt on screen, then regenerate affected videos), #2 projector type scale, #3 hide pending steps, open steps paused, offline download.
2. **To make first use need no demo:** run sheet in teaching order (#4), three-noun vocabulary (#5), remove "awaiting teacher review", "what will happen" line on Create, Present from Home.
3. **To be sellable to a school:** sign-in, classes and rosters, assignments with MCQ capture, video approval before sharing, ₹ billing, DPDP compliance.
4. **To grow:** pre-made catalogue, Google Classroom and WhatsApp, Hindi UI, print/PDF.
