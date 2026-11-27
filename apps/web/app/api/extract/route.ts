import { chatJSON, errorResponse, MODELS, type Part } from "@/lib/server/openrouter";

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_BYTES = 15 * 1024 * 1024;

const SYSTEM = `You extract study problems from a student's notes, worksheets or textbook pages.
Return JSON: {"problems":[{"text":string,"answer":string|null,"tags":string[]}]}
Rules:
- One entry per distinct question/exercise. Keep sub-parts together in one entry.
- "text": the full question in Markdown, with ALL math as LaTeX in $...$ (inline) or $$...$$ (display). Use \\dfrac, \\text{} etc. Escape backslashes properly for JSON.
- "answer": the given final answer if the material states one, else null. Never invent answers.
- "tags": 1-4 lowercase topics, e.g. "calculus","derivatives","physics","linear algebra","probability","geometry","graph".
- If the material is notes with no explicit questions, turn each key idea into a question a student would ask ("Why does ...?").
- At most 20 problems. Transcribe handwriting faithfully.`;

type Out = { problems: { text: string; answer?: string | null; tags?: string[] }[] };

/** POST /api/extract — multipart `file` (pdf/image/text) or JSON `{text}` → problems. */
export async function POST(req: Request) {
  try {
    let content: Part[];
    const ct = req.headers.get("content-type") ?? "";
    if (ct.includes("multipart/form-data")) {
      const file = (await req.formData()).get("file");
      if (!(file instanceof File)) return Response.json({ error: "Missing file" }, { status: 400 });
      if (file.size > MAX_BYTES) return Response.json({ error: "File is larger than 15 MB" }, { status: 413 });
      const name = file.name.toLowerCase();
      const type = file.type || "";
      const b64 = () => file.arrayBuffer().then((b) => Buffer.from(b).toString("base64"));
      if (type.startsWith("image/") || /\.(png|jpe?g|webp|gif)$/.test(name)) {
        const mime = type.startsWith("image/") ? type : `image/${name.split(".").pop()!.replace("jpg", "jpeg")}`;
        content = [{ type: "text", text: "Extract the problems from this image." }, { type: "image_url", image_url: { url: `data:${mime};base64,${await b64()}` } }];
      } else if (type === "application/pdf" || name.endsWith(".pdf")) {
        content = [{ type: "text", text: "Extract the problems from this PDF." }, { type: "file", file: { filename: file.name, file_data: `data:application/pdf;base64,${await b64()}` } }];
      } else if (name.endsWith(".docx")) {
        return Response.json({ error: "Word files aren't supported yet. Export it as PDF and upload that." }, { status: 415 });
      } else {
        content = [{ type: "text", text: `Extract the problems from these notes:\n\n${(await file.text()).slice(0, 60_000)}` }];
      }
    } else {
      const { text } = await req.json();
      if (typeof text !== "string" || !text.trim()) return Response.json({ error: "Missing text" }, { status: 400 });
      content = [{ type: "text", text: `Extract the problems from these notes:\n\n${text.slice(0, 60_000)}` }];
    }

    const out = await chatJSON<Out>(MODELS.parse, [{ role: "system", content: SYSTEM }, { role: "user", content }], { maxTokens: 8000 });
    const problems = (out.problems ?? [])
      .filter((p) => typeof p?.text === "string" && p.text.trim())
      .slice(0, 20)
      .map((p) => ({ text: p.text.trim(), answer: p.answer || undefined, tags: (p.tags ?? []).slice(0, 4).map(String) }));
    return Response.json({ problems });
  } catch (e) {
    return errorResponse(e);
  }
}
