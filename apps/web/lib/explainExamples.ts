import { BookOpenCheck, FileText, Footprints, Lightbulb, ListOrdered, MessageCircleQuestion, Scale, Timer, type LucideIcon } from "lucide-react";
import type { ExplainMode } from "./types";

/** Example requests under the quick explanation composer, for each mode. */
export const EXPLAIN_EXAMPLES: Record<ExplainMode, { icon: LucideIcon; text: string }[]> = {
  video: [
    { icon: ListOrdered, text: "Only solve question 3 from this sheet" },
    { icon: Timer, text: "Keep it short, just the key idea" },
    { icon: Footprints, text: "Show every algebra step for students who get lost" },
    { icon: BookOpenCheck, text: "Start from the basics for students new to this topic" },
  ],
  chat: [
    { icon: FileText, text: "Summarise the key ideas in these notes" },
    { icon: MessageCircleQuestion, text: "What mistakes do students usually make here?" },
    { icon: Lightbulb, text: "Give me an everyday analogy for electric current" },
    { icon: Scale, text: "What is the difference between speed and velocity?" },
  ],
};
