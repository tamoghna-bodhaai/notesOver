/** Token the student APIs (/api/share/[token]/...) accept for a signed-in student's own lesson. */
export const accountLessonToken = (lessonId: string) => `s-${lessonId}`;
export const ACCOUNT_LESSON_TOKEN = /^s-([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i;
export const STUDENT_HOME = "/s";
