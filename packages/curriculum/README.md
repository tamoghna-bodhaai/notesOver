# @xplain/curriculum

Syllabus catalogue for topic-based lesson creation and concept references for saved lessons.

## School subjects for 2026–27

The lesson picker uses the files in `syllabus/<board>/<grade>/`. Language, social science, computing, commerce, humanities and physical education entries are drafts. Each file links to its board, book or school reference. Chapter lists can be partial. Lesson topics include teaching prompts written for the app. A reference link does not establish that a course has been fully checked against the current exam rules.

- CBSE Classes 8–10 include Social Science with separate subject views. Class 10 includes Hindi A and B. Senior English, Hindi and Sanskrit use Core.
- CISCE reading lists include book choices. Check the school's selection and exam year, especially for Classes 9 and 11 where some subject references cover an earlier cohort.
- Class 8 Bengali uses school examples from GD Goenka Dakshineswar and Don Bosco Liluah for CBSE and CISCE respectively.
- WBCHSE English defaults to B, with A available separately. Bengali and Hindi default to A, with B available separately.
- The following selections remain practice only in `src/common.ts` until a course reference is confirmed. CISCE Class 8 Sanskrit, WBBSE Classes 8–10 Sanskrit, Civics, Computer Applications and Physical Education, and WBBSE Classes 9–10 Economics. Adding a corresponding JSON file takes precedence after rebuilding the index.

## STEM coverage

| Board | Classes | Subjects | Status |
|---|---|---|---|
| CBSE | 9–10 | Mathematics, Science (chapters tagged physics / chemistry / biology / earth-science) | complete, 2026-27 |
| CBSE | 11–12 | Physics, Chemistry, Mathematics, Biology | complete, 2026-27 |
| CISCE (ICSE) | 9–10 | Mathematics, Physics, Chemistry, Biology | complete, ICSE 2027 regulations |
| CISCE (ISC) | 11–12 | Physics, Chemistry, Mathematics, Biology | complete, ISC 2027 / revised 2026 |
| CBSE, WBBSE | 8 | Mathematics, Science | Draft |
| CISCE | 8 | Mathematics, Physics, Chemistry, Biology | Draft |
| WBBSE | 9–10 | Mathematics, Physical Science, Life Science | Draft |
| WBCHSE | 11–12 | Mathematics, Physics, Chemistry, Biology | Draft, grouped by topic pending semester review |
| All boards | 1–7 | — | **wip**: plan in `boards.json` |

Stages follow NEP / NCF-SE: foundational (1–2), preparatory (3–5), middle (6–8), secondary (9–10), higher-secondary (11–12).

## Layout

```
boards.json              boards, stages, coverage and wip plans
visual-types.json        visual type -> renderer (manim | manim+rdkit | 3d | svg-motion)
syllabus/<board>/<grade>/<subject>.json   official structure: units -> chapters -> topics (CBSE and CISCE: topics carry subtopics)
concepts/<subject>.json  shared concept graph (one concept ≈ one 1–3 minute visual)
sources/manifest.json    every source PDF: URL, sha256, retrieval date, which files use it
src/                     typed loader: getSyllabus, conceptsForChapter, chaptersForConcept, prerequisitesOf…
scripts/validate.mjs     schema, references, prerequisite cycles
```

A concept points at chapters with refs like `cbse/10/science#electricity`. One concept can appear in several boards and grades, so one rendered visual can serve all of them. For example, `ohms-law` is shared by CBSE 10, ICSE 10, CBSE 12 and ISC 12.

## Commands

```
npm run validate -w @xplain/curriculum      # must report 0 errors
npm run build:index -w @xplain/curriculum   # after adding or removing a JSON file
```

## Caveats

- Every syllabus has `review.state: "pending"`. CBSE PDFs extract cleanly. The CISCE PDFs use a two-column layout that scrambles the text order, so their topic wording is partly normalised (checked against the source text, but a subject teacher should spot-check).
- Some topic lists add a sub-point named in the matching NCERT chapter where the syllabus line is terse (e.g. CBSE 12 "Genetic Engineering" → restriction enzymes, vectors, PCR).
- CBSE chapters marked `assessment: "formative"` are taught but not examined in the board exam.
- CBSE science practicals for Classes 9–12 and ICSE Biology and Chemistry practicals for Classes 9–10 are grouped under Practical Work. Chapters with `assessment: "practical"` cover laboratory concepts and skills.
- ISC Mathematics Section B (pure) and Section C (applied) are both included, tagged by `section`.
- Draft syllabi use plain topic strings with no subtopics. Existing CBSE and CISCE Classes 9–12 topics are `{ name, subtopics[] }`. Topic names follow the official syllabus. CBSE subtopics follow the matching NCERT (rationalised) chapter sections; CISCE subtopics expand the syllabus detail lines and were written by hand, so a subject teacher should review them. Use `normalizeTopics()` to read topics from any board in one shape.
