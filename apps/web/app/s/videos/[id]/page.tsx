import Page from "@/app/videos/[id]/page";

export const metadata = { title: "Video" };

/** Same page as the teacher workspace, inside the student shell. Links stay under /s (lib/workspace.ts). */
export default function StudentVideo() { return <Page />; }
