import { Type, type Tool } from "@google/genai";

/** Lets the tutor hand control back to the video once the learner is satisfied. Shared by the server token (lib/server/tutor.ts) and the client connect (lib/useLiveTutor.ts). */
export const TUTOR_TOOLS: Tool[] = [{ functionDeclarations: [
  { name: "resume_video", description: "Call when the learner understands this part or wants to continue. Closes the chat and resumes the video." },
  {
    name: "show_math",
    description: "Show an equation or a short derivation on the learner's screen, rendered with KaTeX, while you explain it aloud. Call it right before you speak about the math.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        latex: { type: Type.STRING, description: "KaTeX-compatible LaTeX without $ delimiters. For several steps use \\begin{aligned} ... \\end{aligned} with & alignment and \\\\ line breaks." },
        caption: { type: Type.STRING, description: "Optional 2-8 word label, e.g. 'Tangent subtraction identity'." },
      },
      required: ["latex"],
    },
  },
] }];

/** Close the chat and resume the video if the learner stays quiet this long after the tutor finishes speaking. */
export const TUTOR_IDLE_MS = 20_000;
