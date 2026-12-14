import assert from "node:assert/strict";
import test from "node:test";
import { examGroups, examSections, popularExams } from "./competitive";
import subjects from "./exam-subjects.json";
import syllabuses from "./exam-syllabuses.json";

test("every competitive exam has distinct, selectable syllabus topics", () => {
  const exams = examGroups.flatMap(group => group.exams);
  assert.deepEqual(Object.keys(syllabuses).sort(), exams.sort());
  for (const [exam, ids] of Object.entries(syllabuses)) {
    const names = new Set<string>();
    assert.ok(ids.length, exam);
    for (const id of ids) {
      const section = subjects[id as keyof typeof subjects];
      assert.ok(section?.topics.length, exam + " / " + id);
      for (const topic of section.topics) {
        const name = section.title + " — " + topic;
        assert.ok(topic.trim() && name.length <= 300 && !names.has(name), exam + " / " + name);
        names.add(name);
      }
    }
  }
});

test("the exam picker reaches every category once and only lists known exams as popular", () => {
  assert.deepEqual(examSections.flatMap(section => section.types).sort(), examGroups.map(group => group.type).sort());
  const exams = new Set(examGroups.flatMap(group => group.exams));
  for (const exam of popularExams) assert.ok(exams.has(exam), exam);
});

import { examOutline, examSelection, jeePapers } from "./exam-outline";

test("each topic has distinct subtopics within the lesson API limit", () => {
  for (const [exam, ids] of Object.entries(syllabuses)) {
    const sections = examOutline(exam);
    assert.deepEqual(sections.map(s => s.id), ids);
    for (const { id, topics } of sections) {
      assert.deepEqual(topics.map(t => t.topic), subjects[id as keyof typeof subjects].topics);
      for (const { name, items } of topics) {
        assert.ok(items.length >= 2, name);
        assert.equal(new Set(items).size, items.length);
        for (const child of items) {
          assert.ok(child.trim() && (name + " — " + child).length <= 300, name);
        }
      }
    }
  }
});

test("JEE paper and child search preserve hierarchy and selected lesson paths", () => {
  const [engineering, architecture, planning] = Object.keys(jeePapers);
  const match = examOutline("JEE Main", "physics least count", engineering);
  assert.equal(match.length, 1);
  const topic = match[0].topics[0];
  assert.equal(topic.topic, "Units and measurement errors");
  assert.equal(topic.items.length, 1);
  const child = topic.name + " — " + topic.items[0];
  assert.deepEqual([...examSelection(new Set([child]), " Extra \nExtra")], ["topic:" + child, "topic:Extra"]);
  assert.equal(examOutline("JEE Main", "least count", architecture).length, 0);
  assert.ok(examOutline("JEE Main", "market and festival", architecture).length);
  assert.ok(examOutline("JEE Main", "Federalism", planning).length);
});

import formats from "./exam-formats.json";

test("every exam has a paper breakdown and each JEE filter selects one format", () => {
  assert.deepEqual(Object.keys(formats).sort(), Object.keys(syllabuses).sort());
  for (const [exam, papers] of Object.entries(formats)) {
    assert.ok(papers.length, exam);
    for (const { title, sections } of papers) {
      const scores = Object.values(sections);
      assert.ok(title && scores.length && scores.every(score => score > 0), exam);
    }
  }
  for (const label of Object.keys(jeePapers)) {
    assert.equal(formats["JEE Main"].filter(p => p.title.startsWith(label)).length, 1);
  }
});
