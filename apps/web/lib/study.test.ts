import assert from "node:assert/strict";
import { test } from "node:test";
import { getSyllabus, subjectsFor } from "@xplain/curriculum";
import { exerciseSize } from "./exerciseSettings";
import { cleanExams, markPlayed, playedEnough, playedPercent, practiceCounts, PRACTICE_SIZES, studentExams, topicDone, trackOf } from "./study";
import { chaptersOf, examTrack, schoolTrack, unitsOf } from "./server/studySyllabus";

test("a video is done at 80% played, and skipping ahead doesn't count", () => {
  let bits = 0;
  for (let t = 0; t < 79; t++) bits = markPlayed(bits, t, 100);
  assert.equal(playedEnough(bits), true);
  let skipped = markPlayed(0, 0, 100);
  skipped = markPlayed(skipped, 99, 100);
  assert.equal(playedPercent(skipped), 10);
  assert.equal(playedEnough(skipped), false);
  assert.equal(markPlayed(0, 5, NaN), 0);
  assert.ok(markPlayed(0, 100, 100) <= 0xfffff);
});

test("a topic is done by its overview or by every subtopic", () => {
  const on = { watched: true }, off = { watched: false };
  assert.equal(topicDone({ unit: on, subs: [off] }), true);
  assert.equal(topicDone({ unit: off, subs: [on, on] }), true);
  assert.equal(topicDone({ unit: off, subs: [on, off] }), false);
  assert.equal(topicDone({ unit: off, subs: [] }), false);
});

test("practice sets always hold the number of questions asked for", () => {
  for (const exam of [null, ...studentExams.map((e) => e.name)]) for (const n of PRACTICE_SIZES) assert.equal(exerciseSize(practiceCounts(exam, n)), n);
  assert.equal(practiceCounts("NEET UG", 5).conceptCheck, 5);
});

test("only offered exams can be saved", () => {
  assert.deepEqual(cleanExams(["NEET UG", "NEET UG"]), ["NEET UG"]);
  assert.equal(cleanExams(["SSC CGL"]), null);
  assert.equal(cleanExams("NEET UG"), null);
  assert.deepEqual(cleanExams([]), []);
});

test("every exam offered opens a syllabus whose addresses are unique", () => {
  assert.equal(new Set(studentExams.map((e) => e.slug)).size, studentExams.length);
  const tracks = studentExams.map((e) => examTrack(e.slug));
  for (const board of ["cbse", "cisce"]) for (const grade of [8, 9, 10, 11, 12]) tracks.push(schoolTrack({ board, grades: [grade], exams: null }));
  for (const track of tracks) {
    assert.ok(track?.subjects.length);
    for (const subject of track.subjects) {
      const chapters = chaptersOf(subject);
      assert.ok(chapters.length, `${track.label} ${subject.label}`);
      assert.equal(new Set(chapters.map((c) => c.id)).size, chapters.length);
      for (const c of chapters) {
        const units = unitsOf(c);
        assert.ok(units.length, c.name);
        assert.equal(new Set(units.map((u) => u.key)).size, units.length, `${track.label} ${c.name}`);
        assert.equal(new Set(units.map((u) => u.text)).size, units.length, `${track.label} ${c.name} text`);
        assert.equal(trackOf(c.lesson.board, c.lesson.chapterRef), track.id);
      }
    }
  }
});

test("school shows every subject of the class, with drafts marked", () => {
  for (const board of ["cbse", "cisce"] as const) for (const grade of [8, 9, 10, 11, 12]) {
    const { subjects } = schoolTrack({ board, grades: [grade], exams: null })!;
    assert.deepEqual(subjects.map((s) => s.id).sort(), subjectsFor(board, grade).sort());
    for (const s of subjects) assert.equal(Boolean(s.draft), getSyllabus(board, grade, s.id)!.status !== "complete", s.id);
  }
});

test("classes without a syllabus and other boards have no school track", () => {
  assert.equal(schoolTrack({ board: "cbse", grades: [7], exams: null }), null);
  assert.equal(schoolTrack({ board: "wbbse", grades: [10], exams: null }), null);
  assert.equal(schoolTrack({ board: "other", grades: [11], exams: null }), null);
  assert.equal(schoolTrack({ board: null, grades: null, exams: null }), null);
});
