import assert from "node:assert/strict";
import test from "node:test";
import { getSyllabus, subjectsFor } from "@xplain/curriculum";
import { SUBJECT_LABEL } from "./labels";

test("common subjects have selectable lessons alongside STEM across school boards", () => {
  for (const grade of [8, 9, 10, 11, 12]) {
    for (const board of ["cbse", "cisce", grade <= 10 ? "wbbse" : "wbchse"] as const) {
      const subjects = subjectsFor(board, grade);
      assert.equal(new Set(subjects).size, subjects.length);
      for (const subject of ["mathematics", "english", "bengali", "hindi", "history", "geography"]) {
        assert.ok(subjects.includes(subject), [board, grade, subject].join("/"));
      }
      for (const subject of subjects) {
        assert.ok(SUBJECT_LABEL[subject]);
        const syllabus = getSyllabus(board, grade, subject)!;
        if (!syllabus.source.url) assert.equal(syllabus.status, "wip");
        if (syllabus.source.url) assert.match(syllabus.source.url, /^https?:\/\//);
        const chapters = syllabus.units.flatMap(unit => unit.chapters);
        assert.ok(chapters.length > 0);
        assert.equal(new Set(chapters.map(ch => ch.id)).size, chapters.length);
        for (const chapter of chapters) {
          assert.ok(chapter.id && chapter.name);
          assert.ok(chapter.topics.length > 0);
        }
      }
    }
  }
});

test("the picker resolves prescribed works by grade, board and course", () => {
  for (const [board, grade, subject, title] of [
    ["cbse", 8, "english", "The Wit that Won Hearts"],
    ["cbse", 9, "english", "How I Taught My Grandmother to Read"],
    ["cbse", 10, "hindi", "नेताजी का चश्मा"],
    ["cbse", 10, "hindi-b", "बड़े भाई साहब"],
    ["cisce", 9, "english", "Act II"],
    ["cisce", 10, "english", "Act V"],
    ["cisce", 11, "english", "The Paper Menagerie"],
    ["wbbse", 10, "english", "Father’s Help"],
    ["wbchse", 11, "bengali", "পুঁইমাচা"],
    ["wbchse", 12, "bengali-b", "মহেশ"],
  ] as const) {
    const syllabus = getSyllabus(board, grade, subject)!;
    assert.ok(syllabus.source.url);
    assert.ok(syllabus.units.some(unit => unit.chapters.some(ch => ch.name === title)));
  }
});

test("language courses cannot silently fall back to shared practice", () => {
  for (const grade of [8, 9, 10, 11, 12]) {
    for (const board of ["cbse", "cisce", grade <= 10 ? "wbbse" : "wbchse"] as const) {
      for (const subject of ["english", "bengali", "hindi"]) {
        const course = getSyllabus(board, grade, subject)!;
        assert.ok(course.source.url, [board, grade, subject].join("/"));
        assert.ok(course.units.flatMap(unit => unit.chapters).length >= 3);
      }
    }
  }
});
