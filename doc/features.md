# Product and features

[Documentation home](README.md)

## Teacher workspace

| Feature | How it works | Why it exists |
| --- | --- | --- |
| Home and onboarding | The teacher landing page at `/app` offers a Quick explanation composer, lesson shortcuts, active jobs, and finished videos. The onboarding flow introduces the workspace and narrator choices. | A teacher can start from a question, continue preparing a lesson, or find a video before class. |
| Create a lesson | Choose a board, class, subject, chapter, and the topics to cover. Give the lesson a title and set video length, explanation style, and narrator. The selections become ordered lesson items. The curriculum catalogue currently includes CBSE and CISCE Classes 9–12. | Align explanations to what the class is studying and let the teacher choose the scope and pace. |
| Lesson editing | The lesson editor groups topic explainers, worked examples, practice, and additional problems. Teachers can change lesson settings, reorder items, edit or replace problem text and solutions, and remove material. | Put the lesson into the order the teacher intends to use in class and correct content before sharing it. |
| Batch generation | Select items or generate the remaining explainers together. The server reuses eligible finished videos and queues the rest. Each item shows its status and can be opened when ready. Limits apply to new work, including account quota and a lesson budget when set. | A chapter can be prepared in one pass while individual videos remain independently usable and recoverable. |
| Worked examples | Add an example to an explainer or ask for suggested examples with chosen counts for Concept check, Apply, Explain, and Transfer. Suggested examples are saved with their answer or solution; teachers can edit them, generate their videos, and export a worked-example handout. | Show how the concept is used before asking learners to practise on their own. |
| Practice exercises | Generate a topic’s draft questions using the same four question types, with up to 12 questions in an exercise. Review the question, answer, solution, and available diagram, then publish, unpublish, or discard the exercise. Individual questions can have an explainer video. | Give the teacher a publication step and let them choose a mix of recall, application, reasoning, and transfer. |
| Additional problems | Paste questions or upload a source from the lesson editor, review and select extracted problems, then add them to the lesson. Teachers can ask the app to fill in missing solutions, generate videos, or export these questions as a separate set. | Bring existing schoolwork into a syllabus lesson, including questions outside the generated examples and practice. |
| Present and download | Presentation mode uses the lesson sequence and its video and question controls. The lesson ZIP contains finished MP4s numbered in teaching order. Individual finished videos can also be downloaded. | Use the same material on a classroom display or take finished videos to a classroom with unreliable connectivity. |
| Share and track | Create or revoke a general link, or issue named student links. The teacher’s invitation list shows whether each personal link is active or claimed and summarizes saved progress against the lesson’s available content. | Use one link for broad distribution or personal links for continuity and individual follow-up. |

[Lesson creation](../apps/web/app/lessons/new/NewLessonForm.tsx) · [Lesson editor](../apps/web/app/lessons/%5Bid%5D/page.tsx) · [Lesson rules](../apps/web/lib/server/lessons.ts) · [Curriculum coverage](../packages/curriculum/README.md)

The default practice set contains one question of each type. **Concept check** tests understanding with a four-choice question. **Apply** asks learners to use the idea directly. **Explain** asks for a justification or a diagnosis of an error. **Transfer** asks learners to apply the idea in a new situation. The default worked-example set includes Concept check, Apply, and Transfer, with Explain available when selected. [Question type settings](../apps/web/lib/exerciseSettings.ts)

### Quick explanations, uploads, and the Library

1. **Start with text or a source.** The composer accepts a typed or pasted question, PDF, DOCX, image, plain text, or Markdown. Extraction identifies discrete problems with any supplied answer and solution, preserves maths for KaTeX display, and can identify source figures for compatible images or PDFs. The extraction handler caps uploads at 15 MB, text at 60,000 characters, and a single extraction at 20 problems.
2. **Review the problem.** Compare the extracted wording with the original, correct mistakes, and select the questions to use. The browser keeps original source files in IndexedDB for preview and retry where available. When a render needs original figures, the selected source bytes are sent with the video request so the worker can crop them for the opening card.
3. **Use text or video.** A Quick explanation thread at `/chat/[id]` can stream a text answer for the current problem or generate a video. Follow-ups can draw on the thread’s questions, recent turns, and any verified solution or narration from the teacher’s referenced videos. Video options include length, style, and narrator. Quick explanation videos sent to the renderer request storyboard review. In that review, teachers can inspect and edit the visual directions and narration before approving a render.
4. **Return to the result.** The Library separates uploads and videos and supports search and status filters. A material page lists extracted questions and provides retry controls for failed reads when the source is available. The video page offers the player, scene navigation, progress, pause and retry where available, scene regeneration, costs, and a download when finished. Removing a Quick explanation thread leaves its uploads and videos in the Library.

This workflow gives an isolated question a shorter path to a usable answer than building a chapter lesson. Review keeps the teacher in control of what the explanation is based on. Scene regeneration lets the teacher request a local visual correction while reusing eligible work.

[Extraction handler](../apps/web/app/api/extract/route.ts) · [Problem review](../apps/web/components/ProblemReview.tsx) · [Quick explanation thread](../apps/web/components/ChatThread.tsx) · [Library](../apps/web/app/library/page.tsx) · [Video job actions](../apps/web/lib/server/jobs.ts)

### Narrators, branding, and preferences

| Feature | How it works | Why it exists |
| --- | --- | --- |
| Preset narrators | Preview voices and choose the account default or override it on a new video or lesson. The catalogue includes Hinglish, Hindi, Bengali, and Indian English presets. The narrator also supplies the language for script generation. | Teachers can choose a delivery their students are comfortable following without recording a voice sample. |
| Personal voice | The current implementation gates cloning to platform admins. An eligible user can enrol with spoken consent and prompted clips or use the upload flow with consent. The server builds a reference clip for narration and attempts a sample preview. Settings support hold-to-talk or tap recording and deletion of recordings, the reference, and saved copies used by renders. | Preserve a familiar delivery while making enrolment and deletion explicit. |
| School branding | Save a reusable profile with a logo, school name, accent, masthead, optional header and footer, and watermark. Start from a template, preview the page or request a sample PDF, and choose a default. The lesson remembers the brand used for its last worksheet export. | Keep worksheets recognizable and avoid re-entering print settings for every lesson. |
| Worksheet export | Select questions from practice, worked examples, or additional problems. Practice and additional problems can export questions only, an answer key, or worked solutions. Worked examples export with solutions. Choose PDF or editable Word, a filename, and supported options such as a student name line and space for answers. Missing answers or steps can be surfaced at export time. | Prepare distinct handouts for learners and teachers and edit Word copies for a particular class. |
| Preferences and data controls | Settings cover narrator, worksheet default, theme, and browser notifications for completed videos. Teachers can clear workspace data, including lesson links, uploads, videos, tutor transcripts, voice data, and branding. | Keep recurring choices close to the workflow and provide a way to remove saved teaching material. |
| Notifications and support | The signed-in inbox shows applicable announcements and video events. Browser notifications for finished videos require browser permission. The optional tawk.to widget provides support chat for signed-in teachers and students. | Let users return to long-running work when it needs attention and offer support inside the app. |

[Voice settings](../apps/web/app/voice/page.tsx) · [Voice permissions](../apps/web/lib/server/auth.ts) · [Brand model](../apps/web/lib/brand.ts) · [Worksheet dialog](../apps/web/components/WorksheetDialog.tsx) · [Settings](../apps/web/app/settings/page.tsx) · [Inbox](../apps/web/lib/server/notifications.ts)

## Student experience

| Feature | How it works | Why it exists |
| --- | --- | --- |
| General lesson link | Anyone with the current link can open the shared player, view finished videos, and work on published practice. This mode has no personal progress record or voice-tutor session. Switching off general sharing revokes that token. | Distribute one lesson to a class with minimal setup. |
| Personal lesson invitation | The teacher creates a named link. The lesson can save progress and provide tutor access through the link. The student can claim it using their own Google or phone sign-in. Claiming adds the lesson to their dashboard and carries over progress and tutor history. Regenerating or revoking the link disables the previous URL. A previously claimed lesson is also available through its account assignment. | Give students a way to start quickly and later return through their own account or another device. |
| Shared player | The player follows the teaching order with topic explainers, worked examples, and available practice. Unpublished exercises stay out of the student view, and only items with a finished file can play video. | Let the teacher control what is visible and give the student a coherent study sequence. |
| Practice and feedback | Supported four-choice and numeric answers are checked on the server. Numeric checking normalizes a supported set of units. Written responses and unsupported formats use self-review. A student can explicitly reveal an available solution or open a question’s video. The server ties requests to the published exercise revision so edits prompt a reload. | Give immediate feedback where it can be checked reliably and keep written reasoning available for reflection. |
| Progress and My lessons | Personal links and signed-in assignments track watched videos, recorded answers, and the last step. My lessons summarizes progress and resumes a lesson. | Help students pick up where they left off and help teachers see which material the class used. |
| Live tutor and My doubts | On eligible videos, pause and open a spoken conversation about the current scene. The tutor can display equations and resume the video when the conversation ends. Signed-in students can revisit saved tutor conversations in My doubts. | Resolve a specific point of confusion without losing the place in the lesson. |
| Account | Students can edit the display name, sign out, or clear their lessons, progress, and saved doubts. Clearing student data invalidates old personal links attached to that account. | Give students control over their study records and how their name appears to teachers. |

[Shared player](../apps/web/app/l/%5Btoken%5D/SharedPlayer.tsx) · [Invitation and claim rules](../apps/web/lib/server/lessonInvites.ts) · [Answer checker](../apps/web/lib/server/studentAnswers.ts) · [Student workspace](../apps/web/app/s)

## Administration

A platform admin can manage the deployment. An owner or admin of a school or institute can access administrative views for their organization. The app’s student or teacher role controls the workspace. Organization membership and platform privileges separately control administrative operations.

| Feature | How it works | Why it exists |
| --- | --- | --- |
| Overview | Review user counts, recent activity, monthly videos and recorded AI spend, daily charts, and top users in scope. | See adoption and resource use across the school or platform. |
| Users and usage | Search, filter, and sort users and export CSV. The user page includes quotas, monthly history, costs by stage, recent video jobs, and activity. Platform admins can set account-level caps, suspend or reactivate accounts, manage platform admin status, revoke sessions, and delete accounts. | Understand usage and manage account access from one place. |
| Organizations and invites | Create schools or institutes as a platform admin. Scoped admins manage organization settings and member roles and issue or revoke enrollment invites by email or phone. Platform admins manage the deployment-wide invitation scope. | Bring staff and students into the intended organization and keep organization-level access and quotas configurable. |
| Video operations | Filter or inspect jobs, including errors, stage, render progress, and costs. Admins can resume eligible jobs and dismiss failure alerts. The notification system can report failures, resumptions, and completion to the owner. | Let support recover a teacher’s work and see where a job stopped. |
| Announcements | Publish immediately or schedule a start and optional end. Target an organization or specific accounts, or everyone as a platform admin. Broad announcements can be further filtered by teacher or student role. The console tracks reach and reads and can end or delete announcements. | Communicate updates, features, and maintenance to the affected audience. |
| Audit log | Review recorded sign-ins, sign-outs, and important administrative actions, including actor, target, and request context where available. | Trace access and account changes during support or operational review. |

[Admin console](../apps/web/app/admin) · [Admin rules](../apps/web/lib/server/admin.ts) · [Usage limits](../apps/web/lib/server/usage.ts) · [Audit events](../apps/web/lib/server/audit.ts)
