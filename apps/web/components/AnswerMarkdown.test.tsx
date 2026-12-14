import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AnswerMarkdown } from "./AnswerMarkdown";

test("a chat answer formats a list and its math together", () => {
  const text = String.raw`The core concepts in this problem are:

- **Restoring torque:** Gravity brings the system back to its lowest position.
- **Small-angle approximation:** For small $\theta$, $\sin \theta \approx \theta$.

The period is $$T = 2\pi\sqrt{\frac{I}{mgd}}$$`;
  const html = renderToStaticMarkup(<AnswerMarkdown text={text} />);

  assert.match(html, /<p>The core concepts in this problem are:<\/p>/);
  assert.match(html, /<ul>\s*<li><strong>Restoring torque:<\/strong>/);
  assert.match(html, /<li><strong>Small-angle approximation:<\/strong> For small <span role="math"/);
  assert.match(html, /The period is <span role="math".*?class="katex-display"/s);
});

test("multiline math and Markdown tables render while code stays literal", () => {
  const text = [
    "$$",
    String.raw`\frac{1}{2}`,
    "$$",
    "",
    "| Symbol | Meaning |",
    "| --- | --- |",
    "| $I$ | Moment of inertia |",
    "",
    "`$literal$`",
  ].join("\n");
  const html = renderToStaticMarkup(<AnswerMarkdown text={text} />);

  assert.match(html, /class="katex-display"/);
  assert.doesNotMatch(html, /<pre>/);
  assert.match(html, /<table>[\s\S]*<td><span role="math"[\s\S]*<td>Moment of inertia<\/td>/);
  assert.match(html, /<code>\$literal\$<\/code>/);
});

test("an equation spread over lines doesn't swallow the text after it", () => {
  const text = "Then\n$$\\frac{4}{6}=\\frac{2}{3}\n\\quad\\text{and}\\quad\n\\frac{6}{9}=\\frac{2}{3}.$$\n\nSo $D$ is **level** with $E$.";
  const html = renderToStaticMarkup(<AnswerMarkdown text={text} />);

  assert.match(html, /class="katex-display"/);
  assert.doesNotMatch(html, /katex-error/);
  assert.match(html, /<strong>level<\/strong>/);
});
