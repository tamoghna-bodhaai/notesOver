import type { Metadata } from "next";
import { syllabi, type BoardId } from "@xplain/curriculum";
import { examGroups } from "@/lib/competitive";
import { Landing, type LandingTopic } from "./Landing";
import "./landing.css";

export const metadata: Metadata = {
  title: { absolute: "xplAIn — Ask a question. Watch the answer move." },
  description:
    "Ask about any CBSE, ICSE / ISC or West Bengal chapter, or a JEE, NEET or other exam topic, and get an animated video explained in Hindi, Hinglish, Bengali, Gujarati, Marathi or Indian English, with a live AI tutor to ask when you're stuck.",
};

const BOARD_ORDER: BoardId[] = ["cbse", "cisce", "wbbse", "wbchse"];
const BOARD_LABEL: Record<BoardId, string> = { cbse: "CBSE", cisce: "ICSE / ISC", wbbse: "West Bengal", wbchse: "West Bengal" };
/** The landing search covers maths and science chapters, plus every exam. */
const SUBJECT_LABEL: Partial<Record<string, string>> = {
  mathematics: "Maths", science: "Science", physics: "Physics", chemistry: "Chemistry", biology: "Biology",
  "physical-science": "Physical Science", "life-science": "Life Science",
};

function landingTopics(): LandingTopic[] {
  const seen = new Map<string, LandingTopic>();
  const books = syllabi
    .filter((s) => SUBJECT_LABEL[s.subject])
    .sort((a, b) => BOARD_ORDER.indexOf(a.board) - BOARD_ORDER.indexOf(b.board) || a.grade - b.grade || a.subject.localeCompare(b.subject));
  for (const s of books) {
    for (const c of s.units.flatMap((u) => u.chapters)) {
      if (c.assessment === "practical") continue;
      const key = c.name.toLowerCase();
      if (!seen.has(key)) seen.set(key, { name: c.name, meta: `${SUBJECT_LABEL[s.subject]}, ${BOARD_LABEL[s.board]} Class ${s.grade}` });
    }
  }
  const exams = examGroups.flatMap((g) => g.exams).map((name) => ({ name, meta: "Exam" }));
  return [...seen.values(), ...exams];
}

export default function Page() {
  const examCount = examGroups.reduce((n, g) => n + g.exams.length, 0);
  return <Landing topics={landingTopics()} examCount={examCount} />;
}
