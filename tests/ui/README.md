# xplAIn interface regression checks

Start the local services and run `npm run dev:local` as described in the repository README. Use demo data, including the published Motion exercise, one assigned student and an unconfigured school profile to exercise the profile setup branch. A configured student gets the syllabus check instead.

From this folder run `npm ci`, then `CHROME_BIN=/usr/bin/google-chrome npm test`. Alternatively install Playwright Chromium with `npx playwright install chromium` and run `npm test`. To check one role use `npm test -- teacher`, `npm test -- student` or `npm test -- admin`.

The suite uses real local demo login and navigation. It simulates worker outages, a rejected lesson submission, profile saves, invite creation and announcement delivery to exercise UI behavior without sending messages or changing profile details. Signing in provisions demo data and opening a lesson can mark it seen. The clipboard test copies local sign-in instructions inside headless Chromium.

## Additional verification on 17 December 2026

The browser runs covered 20 scenarios with 30 axe scans at selected widths of 320, 375 and 1366 CSS pixels. They checked forward and reverse keyboard navigation, worksheet selection, timeout and retry, teacher preview practice, assignment status, student navigation, announcements, filters and admin navigation. All passed on the final role runs.

In a disposable local PostgreSQL database, separate browser sessions also verified these changes against the real application endpoints.

1. A teacher enabled the Motion playback link, a signed-out visitor opened it, and the revoked link returned HTTP 404.
2. The teacher selected all Real Numbers topics in CBSE Class 10 Maths, disabled separate worked examples and created a lesson with 12 planned videos. Assigning it made it visible to the demo student.
3. The student could still open the assigned Motion exercise, check an answer and reload with feedback intact. Saving Class 9 from Study restored the school syllabus.
4. The demo admin created an invite, confirmed a targeted announcement and opened a newly created organization. The announcement appeared in the demo student's inbox. No external message was sent.

A local worker completed the queued demo worksheet. Chrome downloaded the PDF and text extraction confirmed the expected question. A separate Redis queue verified that failed and completed jobs could be retried under the same job ID.

TypeScript checking, all 19 web test files and all 21 worker branding tests passed. Production authentication, new AI video generation, live tutoring, physical devices and screen readers were outside these checks. Automated scans alone cannot certify WCAG conformance.
