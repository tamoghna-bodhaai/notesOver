import Markdown from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { MathFormula } from "@/components/ui";

/**
 * remark-math reads "$$" with maths on the same line as a fence that only closes on a line of its own, so an equation
 * spread over several lines would swallow the rest of the answer. Put those on one line; the length doesn't change.
 */
const oneLineMath = (text: string) => text.replace(/\$\$[^\S\n]*[^\s$][^$]*\$\$/g, (m) => m.replace(/\n/g, " "));

export function AnswerMarkdown({ text: raw }: { text: string }) {
  const text = oneLineMath(raw);
  return (
    <div className="answer-markdown">
      <Markdown
        skipHtml
        disallowedElements={["img"]}
        remarkPlugins={[remarkGfm, remarkMath, remarkBreaks]}
        components={{
          code({ node, className, children, ...props }) {
            const classes = className?.split(" ") ?? [];
            const blockMath = classes.includes("math-display");
            if (typeof children === "string" && (blockMath || classes.includes("math-inline"))) {
              // A single-line $$...$$ expression is parsed as inline math by remark-math.
              const offset = node?.position?.start.offset;
              const display = blockMath || (offset !== undefined && text.startsWith("$$", offset));
              return <MathFormula tex={children} display={display} />;
            }
            return <code className={className} {...props}>{children}</code>;
          },
          pre({ node, children, ...props }) {
            const code = node?.children[0];
            const classes = code?.type === "element" ? code.properties.className : undefined;
            return Array.isArray(classes) && classes.includes("math-display") ? children : <pre {...props}>{children}</pre>;
          },
          table({ node: _node, ...props }) {
            return (
              <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="Answer table">
                <table {...props} />
              </div>
            );
          },
        }}
      >
        {text}
      </Markdown>
    </div>
  );
}
