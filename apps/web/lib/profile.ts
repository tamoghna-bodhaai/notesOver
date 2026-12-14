/** Who someone is (teacher or student), their board and classes. Shared by the sign-up dialog, settings and the server. */
export type ProfileRole = "teacher" | "student";
export type ProfileInput = { role: ProfileRole; name: string; board: string; grades: number[] };

export const PROFILE_BOARDS = [
  { id: "cbse", label: "CBSE" },
  { id: "cisce", label: "ICSE / ISC" },
  { id: "other", label: "Other board" },
] as const;
export const MIN_PROFILE_GRADE = 1;
export const MAX_PROFILE_GRADE = 12;

export function isProfileGrade(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= MIN_PROFILE_GRADE && value <= MAX_PROFILE_GRADE;
}

export function parseProfileGrades(text: string, student: boolean): number[] {
  const entries = (student ? [text] : text.split(",")).map((entry) => entry.trim());
  if (!entries.every((entry) => /^\d+$/.test(entry))) return [];
  const grades = entries.map(Number);
  if (!grades.every(isProfileGrade)) return [];
  return [...new Set(grades)].sort((a, b) => a - b);
}

/** Check a submitted profile. Returns the cleaned values or a message to show. */
export function cleanProfile(v: unknown): { ok: true; value: ProfileInput } | { ok: false; error: string } {
  const b = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const fail = (error: string) => ({ ok: false as const, error });
  if (b.role !== "teacher" && b.role !== "student") return fail("Choose whether you are a teacher or a student.");
  const name = typeof b.name === "string" ? b.name.trim() : "";
  if (!name || name.length > 80) return fail("Enter a name up to 80 characters.");
  if (!PROFILE_BOARDS.some((x) => x.id === b.board)) return fail("Choose your board.");
  const grades = [...new Set(Array.isArray(b.grades) ? b.grades : [])];
  if (!grades.length || !grades.every(isProfileGrade)) return fail(`Enter class numbers from ${MIN_PROFILE_GRADE} to ${MAX_PROFILE_GRADE}.`);
  if (b.role === "student" && grades.length > 1) return fail("Enter one class.");
  return { ok: true, value: { role: b.role, name, board: b.board as string, grades: grades.sort((a, b) => a - b) } };
}

/** Crockford base 32: no I, L, O or U, so an ID read off a screen or a phone call survives. */
export const CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const CODE_LENGTH = 8;

/** 7K4M9QTD → XP-7K4M-9QTD */
export const formatStudentCode = (code: string) => `XP-${code.slice(0, 4)}-${code.slice(4)}`;

/** What a teacher typed or pasted → the stored code, or null when it can't be one. */
export function parseStudentCode(v: string): string | null {
  let s = v.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (s.length === CODE_LENGTH + 2 && s.startsWith("XP")) s = s.slice(2);
  s = s.replace(/O/g, "0").replace(/[IL]/g, "1");
  return s.length === CODE_LENGTH && [...s].every((c) => CODE_ALPHABET.includes(c)) ? s : null;
}
