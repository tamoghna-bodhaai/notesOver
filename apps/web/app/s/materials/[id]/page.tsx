import Page from "@/app/materials/[id]/page";

export const metadata = { title: "Upload" };

/** Same page as the teacher workspace, inside the student shell. Links stay under /s (lib/workspace.ts). */
export default function StudentUpload() { return <Page />; }
