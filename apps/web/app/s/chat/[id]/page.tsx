import Page from "@/app/chat/[id]/page";

export const metadata = { title: "Explanation" };

/** Same page as the teacher workspace, inside the student shell. Links stay under /s (lib/workspace.ts). */
export default function StudentExplanation() { return <Page />; }
