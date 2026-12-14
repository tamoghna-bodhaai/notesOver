import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { OpenRouterError, type Part } from "./openrouter";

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

export type FileContent = { kind: "image" | "PDF"; part: Part } | { kind: "text"; text: string };

/** An upload as something a model can read: images and PDFs as they are, Word and text files as plain text. */
export async function readFileContent(file: File): Promise<FileContent> {
  const name = file.name.toLowerCase();
  const type = file.type || "";
  const b64 = async () => Buffer.from(await file.arrayBuffer()).toString("base64");
  if (type.startsWith("image/") || /\.(png|jpe?g|webp|gif)$/.test(name)) {
    const mime = type.startsWith("image/") ? type : `image/${name.split(".").pop()!.replace("jpg", "jpeg")}`;
    return { kind: "image", part: { type: "image_url", image_url: { url: `data:${mime};base64,${await b64()}` } } };
  }
  if (type === "application/pdf" || name.endsWith(".pdf")) {
    return { kind: "PDF", part: { type: "file", file: { filename: file.name, file_data: `data:application/pdf;base64,${await b64()}` } } };
  }
  if (name.endsWith(".docx")) {
    let text = "";
    try { text = await docxText(Buffer.from(await file.arrayBuffer())); } catch (error) { if (error instanceof OpenRouterError) throw error; }
    if (!text) throw new OpenRouterError("We couldn't read that Word file. Try exporting it as PDF.", 422);
    return { kind: "text", text };
  }
  if (/\.(txt|md)$/i.test(name) || type.startsWith("text/")) return { kind: "text", text: await file.text() };
  throw new OpenRouterError("Use a PDF, Word document, image, or plain-text file.", 415);
}
