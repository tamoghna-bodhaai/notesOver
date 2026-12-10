import { withUser } from "@/lib/server/auth";
import { rateLimit } from "@/lib/server/queue";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { chatJSON, errorResponse, OpenRouterError, MODELS, type Part } from "@/lib/server/openrouter";
import { normalizeProblemText } from "@/lib/problem-text";
import { figureSourceKind, MAX_PROBLEM_FIGURES, MAX_SOURCE_BYTES, problemFigureSchema } from "@/lib/problem-figures";

/** Plain text from a .docx (it's a zip; the body is word/document.xml). Rich documents require a visual source so mathematical layout is preserved. */
async function docxText(buf: Buffer): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "xplain-"));
  try {
    const f = path.join(dir, "in.docx");
    await writeFile(f, buf);
    const { stdout } = await promisify(execFile)("unzip", ["-p", f, "word/document.xml"], { maxBuffer: 64 << 20 });
    if (/<(?:m:oMath|w:(?:drawing|object|pict|tbl)|mc:AlternateContent|w:vertAlign)\b/.test(stdout)) {
      throw new OpenRouterError("This Word file contains equations, tables, or drawings. Export it as PDF and upload that copy so the layout is preserved.", 422);
    }
    return stdout
      .replace(/<w:tab\/>/g, "\t").replace(/<w:br\/>/g, "\n").replace(/<\/w:p>/g, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&")
      .replace(/\n{3,}/g, "\n\n").trim();
  } finally { await rm(dir, { recursive: true, force: true }); }
}

export const runtime = "nodejs";
export const maxDuration = 120;

const SYSTEM = `You extract study problems from a student's notes, worksheets or textbook pages.
Return JSON: {"hasMore":boolean,"problems":[{"text":string,"answer":string|null,"solution":string|null,"tags":string[],"figures":[{"page":number,"box":[number,number,number,number]}]}]}
Rules:
- One entry per distinct question/exercise. Keep sub-parts together in one entry.
- "text": the full question in Markdown, with ALL math as LaTeX in $...$ (inline) or $$...$$ (display). Use \\dfrac, \\text{} etc. Escape backslashes properly for JSON.
- Leave a blank line before multiple-choice answers and put each choice on its own line.
- Encode line breaks in JSON strings as \\n escape sequences, one per line break. After parsing, the fields should contain actual line breaks.
- "answer": the given final answer if the material states one, else null. Never invent answers.
- "solution": the worked solution or steps if the material includes them for this question (Markdown, LaTeX math, steps in their original order), else null. Transcribe it; never write one yourself.
- "tags": 1-4 lowercase topics, e.g. "calculus","derivatives","physics","linear algebra","probability","geometry","graph".
- If the material is notes with no explicit questions, turn each key idea into a question a student would ask ("Why does ...?").
- Include the information needed from every diagram: axes, labels, dimensions, units, direction, and relationships. Explicitly identify illegible or missing information. Never guess a label.
- For an image or PDF, list up to ${MAX_PROBLEM_FIGURES} source figures that belong to the question. Each box is [left,top,right,bottom] on a 0–1000 scale across the full displayed page, with the origin at the top left. Use 1-based PDF pages or page 1 for an image. Include all figure labels and avoid surrounding question text, worked answers, and unrelated graphics. Group adjacent panels when they are one figure. Use [] when no figure is present or you cannot locate it.
- Return at most 20 problems. Set hasMore to true if the source contains additional problems. Transcribe handwriting faithfully.`;

type Out = { hasMore: boolean; problems: { text: string; answer?: string | null; solution?: string | null; tags?: string[]; figures?: unknown }[] };

function textContent(text: string): Part[] {
  if (text.length > 60_000) throw new OpenRouterError("These notes exceed 60,000 characters. Split them into smaller sections and upload each section.", 413);
  return [{ type: "text", text: `Extract the problems from these notes:\n\n${text}` }];
}

/** POST /api/extract — multipart `file` (pdf/image/text) or JSON `{text}` → problems. */
export const POST = withUser(async (req, user) => {
  if (!(await rateLimit(user.id, "extract", 60, 3600))) return Response.json({ error: "Too many requests this hour. Try again later." }, { status: 429 });
  try {
    let content: Part[];
    let sourceKind: ReturnType<typeof figureSourceKind>;
    const ct = req.headers.get("content-type") ?? "";
    if (ct.includes("multipart/form-data")) {
      const file = (await req.formData()).get("file");
      if (!(file instanceof File)) return Response.json({ error: "Missing file" }, { status: 400 });
      if (file.size > MAX_SOURCE_BYTES) return Response.json({ error: "File is larger than 15 MB" }, { status: 413 });
      sourceKind = figureSourceKind(file);
      const name = file.name.toLowerCase();
      const type = file.type || "";
      const b64 = () => file.arrayBuffer().then((b) => Buffer.from(b).toString("base64"));
      if (type.startsWith("image/") || /\.(png|jpe?g|webp|gif)$/.test(name)) {
        const mime = type.startsWith("image/") ? type : `image/${name.split(".").pop()!.replace("jpg", "jpeg")}`;
        content = [{ type: "text", text: "Extract the problems from this image." }, { type: "image_url", image_url: { url: `data:${mime};base64,${await b64()}` } }];
      } else if (type === "application/pdf" || name.endsWith(".pdf")) {
        content = [{ type: "text", text: "Extract the problems from this PDF." }, { type: "file", file: { filename: file.name, file_data: `data:application/pdf;base64,${await b64()}` } }];
      } else if (name.endsWith(".docx")) {
        let text = "";
        try { text = await docxText(Buffer.from(await file.arrayBuffer())); } catch (error) { if (error instanceof OpenRouterError) throw error; }
        if (!text) return Response.json({ error: "We couldn't read that Word file. Try exporting it as PDF." }, { status: 422 });
        content = textContent(text);
      } else if (/\.(txt|md)$/i.test(name) || type.startsWith("text/")) {
        content = textContent(await file.text());
      } else {
        return Response.json({ error: "Use a PDF, Word document, image, or plain-text file." }, { status: 415 });
      }
    } else {
      const { text } = await req.json();
      if (typeof text !== "string" || !text.trim()) return Response.json({ error: "Missing text" }, { status: 400 });
      content = textContent(text);
    }

    const out = await chatJSON<Out>(MODELS.parse, [{ role: "system", content: SYSTEM }, { role: "user", content }], { maxTokens: 8000 });
    if (out.hasMore || out.problems?.length > 20 || (out.problems?.length === 20 && out.hasMore !== false)) {
      return Response.json({ error: "This source may contain more than 20 problems. Split it into smaller sections so every problem can be reviewed." }, { status: 422 });
    }
    const problems = (out.problems ?? [])
      .filter((p) => typeof p?.text === "string")
      .map((p) => ({
        text: normalizeProblemText(p.text).trim(),
        answer: typeof p.answer === "string" ? normalizeProblemText(p.answer).trim() || undefined : undefined,
        solution: typeof p.solution === "string" ? normalizeProblemText(p.solution).trim() || undefined : undefined,
        tags: (p.tags ?? []).slice(0, 4).map(String),
        figures: sourceKind && Array.isArray(p.figures) ? p.figures.flatMap((figure) => {
          const parsed = problemFigureSchema.safeParse(figure);
          return parsed.success && (sourceKind === "pdf" || parsed.data.page === 1) ? [parsed.data] : [];
        }).slice(0, MAX_PROBLEM_FIGURES) : undefined,
      }))
      .filter((p) => p.text);
    return Response.json({ problems });
  } catch (e) {
    return errorResponse(e);
  }
});
