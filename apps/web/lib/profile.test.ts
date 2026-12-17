import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanProfile, formatStudentCode, parseStudentCode } from "./profile";

test("student IDs survive being read aloud and retyped", () => {
  assert.equal(formatStudentCode("7K4M9QTD"), "XP-7K4M-9QTD");
  for (const typed of ["XP-7K4M-9QTD", "xp 7k4m 9qtd", "7K4M9QTD", " 7k4m-9qtd "]) assert.equal(parseStudentCode(typed), "7K4M9QTD");
  assert.equal(parseStudentCode("XP-O1IL-0000"), "01110000");
  assert.equal(parseStudentCode("XPAB12CD"), "XPAB12CD"); // a code may itself start with XP
  for (const bad of ["", "XP-7K4M", "7K4M9QTU", "XP-7K4M-9QTD-1"]) assert.equal(parseStudentCode(bad), null);
});

test("students have one class and teachers may have several", () => {
  const base = { name: " Asha ", board: "cbse" };
  const teacher = cleanProfile({ ...base, role: "teacher", grades: [12, 9, 12] });
  assert.deepEqual(teacher, { ok: true, value: { role: "teacher", name: "Asha", board: "cbse", grades: [9, 12] } });
  assert.equal(cleanProfile({ ...base, role: "student", grades: [9, 10] }).ok, false);
  for (const grade of [1, 8, 10, 12]) {
    assert.equal(cleanProfile({ ...base, role: "student", grades: [grade] }).ok, true);
  }
  for (const bad of [null, { ...base, role: "admin", grades: [9] }, { ...base, role: "student", grades: [] }, { ...base, role: "student", grades: [0] },
    { ...base, role: "student", grades: [13] },
    { ...base, role: "student", grades: ["9"] }, { ...base, board: "x", role: "student", grades: [9] }, { role: "student", name: " ", board: "cbse", grades: [9] }]) {
    assert.equal(cleanProfile(bad).ok, false);
  }
});
