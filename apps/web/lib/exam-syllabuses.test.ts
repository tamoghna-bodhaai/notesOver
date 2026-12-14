import assert from "node:assert/strict";
import test from "node:test";
import { examGroups } from "./competitive";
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
