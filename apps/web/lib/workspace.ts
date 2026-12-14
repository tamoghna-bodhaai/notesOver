import { STUDENT_HOME } from "./studentLinks";

export const isStudentPath = (path: string) => path === STUDENT_HOME || path.startsWith(`${STUDENT_HOME}/`);
export const inStudentApp = () => typeof window !== "undefined" && isStudentPath(window.location.pathname);

/** The student version of a teacher workspace page: chats, videos, uploads and the library live under /s, the rest is the student home. */
export function studentPath(path: string) {
  return /^\/(library$|(chat|videos|materials)\/)/.test(path) ? `${STUDENT_HOME}${path}` : STUDENT_HOME;
}

/** Chat, video and upload pages are shared by both apps: keep links inside the one that's open. */
export const workspacePath = (path: string) => (inStudentApp() ? studentPath(path) : path);
