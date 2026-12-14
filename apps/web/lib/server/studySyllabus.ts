/** The syllabuses a student can study, in one shape for school boards and competitive exams. */
import { chapterRef, getSyllabus, normalizeTopics, subjectsFor, type BoardId, type Chapter } from "@xplain/curriculum";
import { examOutline } from "../exam-outline";
import { boardLabel, courseLabel, groupSubjects } from "../labels";
import { examTopicPrompt } from "../lessonOrder";
import { SCHOOL_TRACK, slug, studentExams } from "../study";
import { topicPrompt } from "./lessons";

/** One video's worth of study. `text` is the request it is made from, shared word for word with teachers' lessons. */
export type Unit = { key: string; name: string; text: string };
export type StudyTopic = { key: string; name: string; unit: Unit | null; subs: Unit[] };
export type StudyChapter = {
  id: string; name: string; /** Outside the theory exam. */ formative: boolean; topics: StudyTopic[];
  /** How the chapter is stored as a lesson. */
  lesson: { board: string; grade: number; subject: string; chapterId: string; chapterRef: string };
};
export type StudySubject = {
  id: string; label: string; /** Topics not yet checked against the board's own syllabus, and where they came from. */ draft?: { title: string; url?: string };
  groups: { name: string; marks?: number; chapters: StudyChapter[] }[];
};
export type StudyTrack = { id: string; label: string; exam: string | null; subjects: StudySubject[] };
type Student = { board: string | null; grades: number[] | null; exams: string[] | null };

/** Two topics can share a slug (or have none, in some scripts): number the repeats. */
function keys() {
  const seen = new Map<string, number>();
  return (name: string) => {
    const base = slug(name) || "topic";
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n > 1 ? `${base}-${n}` : base;
  };
}

/** School boards students can study: the ones they can pick in their profile. */
const STUDY_BOARDS = ["cbse", "cisce"];

/** Every subject of the student's class, with drafts marked. */
export function schoolTrack({ board, grades }: Student): StudyTrack | null {
  const grade = grades?.[0];
  if (!grade || !board || !STUDY_BOARDS.includes(board)) return null;
  const subjects = groupSubjects(subjectsFor(board as BoardId, grade)).flatMap((g) => g.subjects).flatMap((subject): StudySubject[] => {
    const syl = getSyllabus(board as BoardId, grade, subject);
    if (!syl) return [];
    const chapterView = (c: Chapter): StudyChapter => {
      const key = keys();
      const at = { board, grade, subject };
      return {
        id: c.id, name: c.name, formative: c.assessment === "formative",
        lesson: { ...at, chapterId: c.id, chapterRef: chapterRef(syl, c.id) },
        topics: normalizeTopics(c.topics).map((t) => {
          const topic = key(t.name);
          return {
            key: topic, name: t.name, unit: { key: topic, name: t.name, text: topicPrompt(t.name, undefined, at, c.name) },
            subs: t.subtopics.map((name) => ({ key: key(name), name, text: topicPrompt(name, t.name, at, c.name) })),
          };
        }),
      };
    };
    const groups = syl.units.map((u) => ({ name: u.name, marks: u.marks, chapters: u.chapters.filter((c) => c.assessment !== "practical").map(chapterView) }));
    const shown = groups.filter((g) => g.chapters.length);
    return shown.length ? [{ id: subject, label: courseLabel(board, grade, subject), draft: syl.status === "complete" ? undefined : syl.source, groups: shown }] : [];
  });
  return subjects.length ? { id: SCHOOL_TRACK, label: `Class ${grade} ${boardLabel(board)}`, exam: null, subjects } : null;
}

export function examTrack(id: string): StudyTrack | null {
  const exam = studentExams.find((e) => e.slug === id);
  if (!exam) return null;
  return {
    id, label: exam.name, exam: exam.name,
    subjects: examOutline(exam.name).map((section) => {
      const chapterKey = keys();
      return {
        id: section.id, label: section.title,
        groups: [{
          name: section.title,
          chapters: section.topics.map(({ name, topic, items }) => {
            const key = keys();
            return {
              id: chapterKey(topic), name: topic, formative: false,
              lesson: { board: "competitive", grade: 0, subject: exam.type, chapterId: name, chapterRef: `competitive:${exam.name}` },
              topics: items.map((item) => {
                const k = key(item);
                return { key: k, name: item, unit: { key: k, name: item, text: examTopicPrompt(`${name} — ${item}`, exam.name, exam.type) }, subs: [] };
              }),
            };
          }),
        }],
      };
    }),
  };
}

export const trackById = (user: Student, id: string) => (id === SCHOOL_TRACK ? schoolTrack(user) : examTrack(id));
export const chaptersOf = (subject: StudySubject) => subject.groups.flatMap((g) => g.chapters);
export const unitsOf = (chapter: StudyChapter) => chapter.topics.flatMap((t) => [...(t.unit ? [t.unit] : []), ...t.subs]);

export function findStudyChapter(user: Student, trackId: string, subjectId: string, chapterId: string) {
  const track = trackById(user, trackId);
  const subject = track?.subjects.find((s) => s.id === subjectId);
  const chapter = subject && chaptersOf(subject).find((c) => c.id === chapterId);
  return track && subject && chapter ? { track, subject, chapter } : null;
}
