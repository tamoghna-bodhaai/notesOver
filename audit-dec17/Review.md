# xplAIn · Usability and accessibility review

Chrome · 17 Dec 2026 · Local demo accounts · 1366, 375 and 320 CSS pixels. Selected screens were checked at multiple widths. Keyboard checks, source review and axe-core 4.11.4 WCAG A/AA rules through 2.2. No page-wide overflow in the included captures. This is a sample, not a compliance certification. No screen reader, physical device, live tutor, production login, generated video, completed export or outbound sharing test. Demo data includes account identifiers. Keep local.

Prioritize steps 11–12, 14–17 and 3. High means risk to a primary task or access decision. Medium indicates avoidable friction. Good identifies a strength in the observed state.

## 1. Entry · Discover the lesson (Good)

The sample and first-lesson action sit together. Skip to content is available. Axe flagged a decorative square-root glyph elsewhere on the page. Keep decoration separate from meaningful equations.

![Discover the lesson at 1366px](screens/01-start.png)


## 2. Entry · Choose a demo role (Scope)

The three role buttons let us compare the same school across accounts. Local development only. Production authentication, verification errors and onboarding remain untested.

![Choose a demo role at 1366px](screens/02-login.png)


## 3. Student · Ask a question (High)

Video stays selected while the status says it is unavailable. Typing enables Send. Offer “Switch to Chat” beside the warning and keep the draft. Make it clear what Send will do. No request was submitted.

![Ask a question at 1366px](screens/03-question.png)

![Ask a question at 375px](screens/03-home-sm.png)


## 4. Student · Find an assignment (Good)

Subject grouping, a Done label and a named progress bar agree. The whole lesson is a link. Keep the text equivalent when adding more progress graphics.

![Find an assignment at 1366px](screens/04-list.png)


## 5. Student · Review a completed answer (Good)

The saved answer has a question-specific label and Correct appears as a status. At 320 px the step arrows separate onto different lines. Keep them together. This was a previously completed exercise.

![Review a completed answer at 1366px](screens/05-motion.png)

![Review a completed answer at 320px](screens/05-motion-sm.png)


## 6. Student · Choose a syllabus (Medium)

A school student with no profile sees the competitive exam prompt first. The school syllabus requires a trip to Account. Put board and class here and offer exam preparation second.

![Choose a syllabus at 1366px](screens/06-study.png)

![Choose a syllabus at 375px](screens/06-study-sm.png)


## 7. Student · Set up a profile (Medium)

The teacher connection and student ID are clear. Offer Save and return to Study when entering from the syllabus. This review stopped before saving any profile changes.

![Set up a profile at 1366px](screens/07-account.png)


## 8. Student · Find past questions (Medium)

The empty state explains where to ask a doubt but offers no direct route to a lesson. Link to My lessons and explain which videos support the tutor.

![Find past questions at 1366px](screens/07-doubts.png)


## 9. Student · Find saved videos (Good)

The empty state explains what will appear here and offers Ask a question. Reuse this pattern on My doubts.

![Find saved videos at 1366px](screens/07-library.png)


## 10. Teacher · Start teaching (Medium)

At 375 px the main form is a quick explanation, with lesson creation a small text link. Give Create lesson equal prominence, especially when rendering is unavailable.

![Start teaching at 375px](screens/08-home-sm.png)


## 11. Teacher · Choose a chapter (High)

Axe flagged 15 chapter checkboxes at both widths. Each has a 16 × 16 px target beside a separate expand action. Give selection its own padded label at least 24 × 24 px, ideally 44 × 44 for touch. TopicList.tsx 129–134.

![Choose a chapter at 1366px](screens/09-new.png)

![Choose a chapter at 375px](screens/09-new-sm.png)


## 12. Teacher · Select with the keyboard (High)

At 375 × 812, focus Real Numbers and press Space. Lesson details covers the focused box. Tab twice and the next checkbox is also out of sight. Keep details in normal flow or collapse them into a review button. Test forward and reverse Tab. NewLessonForm.tsx 149.

![Select with the keyboard at 375px](screens/09-focus.png)

![Select with the keyboard at 375px](screens/09-tab.png)


## 13. Teacher · Review lesson scope (Medium)

Real Numbers says 2 topics but selecting it shows a total of 12 explainer videos. “With examples” and “Include worked examples with solutions” are independent. Show the total before selection and distinguish examples in narration from separate exercises.

![Review lesson scope at 375px](screens/09-details.png)


## 14. Teacher · Understand readiness (High)

The same lesson says 0 of 2 videos ready, 50% ready and 0 of 1 grown. Only one explainer is outstanding and the exercise is published. Count videos separately from exercises and use one vocabulary. lessons/[id]/page.tsx 688 and ChapterVine.tsx 37.

![Understand readiness at 1366px](screens/10-editor.png)

![Understand readiness at 320px](screens/10-editor-sm.png)


## 15. Teacher · Prepare a worksheet (High)

Preview remained on Typesetting for over 75 seconds locally. Provide a timeout and retry without losing selections. Escape restored focus to Worksheet. Axe flagged the 16 px group checkbox inside an expandable summary. Separate Select all from Expand, give each a distinct focus stop and verify that Space changes only one state. WorksheetDialog.tsx 125–135.

![Prepare a worksheet at 1366px](screens/10-final.png)


## 16. Teacher · Present in class (Good)

An exercise can be presented even with zero videos. The dock includes step position and exit. Replace “white pill” with a named step picker so people can locate it without colour or shape.

![Present in class at 375px](screens/10-present.png)


## 17. Teacher · Check student access (High)

The ticket says “Not shared yet” and 0/2 videos, yet one student is assigned and can see the exercise. Show link status, assignments and visible content separately. Add Preview as student. No public link was created.

![Check student access at 1366px](screens/10-sharing.png)


## 18. Teacher · Connect a student (Good)

Instructions explain where students find their ID and that they approve requests. Keep this distinction between requesting and granting access. No invitation was sent.

![Connect a student at 1366px](screens/11-students.png)


## 19. Teacher · Browse saved work (Medium)

Search and tabs are easy to find. The small count beside the group heading measures 2.96 to 1. Remove the 70% opacity and verify at least 4.5 to 1 for normal text. library/page.tsx 114.

![Browse saved work at 1366px](screens/12-library.png)


## 20. Teacher · Choose a narrator (Medium)

Preview buttons name the speaker, but repeated Use buttons lack that context. Name each “Use [name], [language]”. Selected voice metadata measures 3.67 to 1. Increase contrast to 4.5 to 1. PresetPicker.tsx 94–104.

![Choose a narrator at 1366px](screens/13-voice.png)


## 21. Teacher · Add source material (Good)

A file picker accompanies drag and drop. Formats and limits appear before upload. Keep the limits visible after file selection. Upload processing and error recovery were not exercised.

![Add source material at 1366px](screens/13-textbooks-new.png)


## 22. Teacher · Set up branding (Good)

The empty state describes the output and provides one clear setup action. Consider showing a sample worksheet before asking for school assets.

![Set up branding at 1366px](screens/13-identity.png)


## 23. Teacher · Change defaults (Medium)

Profile, narrator and branding are grouped. The sidebar calls the destination School branding while Settings says Manage school branding. Use consistent names and show which defaults affect existing lessons.

![Change defaults at 1366px](screens/14-settings.png)


## 24. Admin · Monitor activity (Good)

Summary cards reflow and charts offer table views. The mobile navigation cuts off after a few items. Add an All sections menu and retain the current section label.

![Monitor activity at 1366px](screens/15admin.png)

![Monitor activity at 375px](screens/15admin-sm.png)


## 25. Admin · Find a user (Medium)

At 320 px filters stack above the results. Keep Search visible and collapse secondary filters behind a button showing the active count. The section strip spans about 890 px.

![Find a user at 320px](screens/16-users-sm.png)


## 26. Admin · Inspect video usage (Medium)

Cost and completion metrics stay readable but push actual videos below the fold. Add a jump link to results. Keep the summary available for monitoring.

![Inspect video usage at 320px](screens/16-videos-sm.png)


## 27. Admin · Review organizations (Medium)

The creation form precedes the schools list on a small screen. Let admins open New organization on demand so existing schools appear sooner.

![Review organizations at 320px](screens/16-orgs-sm.png)


## 28. Admin · Invite people (Medium)

The form explains that no email is sent, but the button says Send invites. Use Create invites and show a copyable next step. No invitations were created.

![Invite people at 320px](screens/16-invites-sm.png)


## 29. Admin · Draft an announcement (Medium)

Everyone is selected by default. Require an explicit audience selection and keep the recipient scope visible while composing. Verify the confirmation step before release. No message was sent.

![Draft an announcement at 320px](screens/16-announcements-sm.png)


## 30. Admin · Review the audit log (Medium)

Events reflow into labelled fields, but raw action identifiers such as auth.sign_in slow scanning. Show “Signed in” first and keep the technical value available for investigation.

![Review the audit log at 320px](screens/16-audit-sm.png)

