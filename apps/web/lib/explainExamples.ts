import type { ExplainMode } from "./types";

/** Example requests under the quick explanation composer, for each mode. */
export const EXPLAIN_EXAMPLES: Record<ExplainMode, string[]> = {
  video: [
    "Only solve question 3 from this sheet",
    "Keep it short, just the key idea",
    "Show every algebra step for students who get lost",
    "Start from the basics for students new to this topic",
  ],
  chat: [
    "Summarise the key ideas in these notes",
    "What mistakes do students usually make here?",
    "Give me an everyday analogy for electric current",
    "What is the difference between speed and velocity?",
  ],
};
