import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { VideoProposalCard } from "./VideoProposalCard";
import type { VideoProposal } from "../lib/types";

const proposal: VideoProposal = {
  title: "Ohm's law, slowly", summary: "I'd slow it down.", problemId: "p", baseVideoId: "v", instructions: "", length: "deep", style: "rigorous", narrator: "hindi-f", status: "open",
  suggestions: [{ id: "s1", label: "One idea per scene", instruction: "a", on: true }, { id: "s2", label: "Add a worked check", instruction: "b", on: false }],
};
const render = (p: Partial<VideoProposal>) => renderToStaticMarkup(<VideoProposalCard threadId="t" messageId="m" proposal={{ ...proposal, ...p }} />);

test("an open proposal shows its choices and asks before creating", () => {
  const html = render({});
  assert.match(html, /New version/);
  assert.match(html, /aria-pressed="true"[^>]*>.*?One idea per scene/);
  assert.match(html, /aria-pressed="false"[^>]*>.*?Add a worked check/);
  assert.match(html, /Meera/);
  assert.match(html, /Deep dive/);
  assert.match(html, /Create video/);
});

test("checking the script is offered, and off until asked for", () => {
  const html = render({});
  assert.match(html, /role="switch" aria-checked="false"[^>]*>.*?Let me check the script first/);
  assert.doesNotMatch(html, /storyboard/i);
});

test("a settled proposal can't be created again", () => {
  assert.doesNotMatch(render({ status: "created" }), /Create video/);
  assert.match(render({ status: "created" }), /Made with: One idea per scene/);
  assert.match(render({ status: "dismissed" }), /wasn(&#x27;|')t created/);
});
