"use client";
import { inStudentApp } from "@/lib/workspace";
import { isImageName, useImageUrl } from "@/components/AttachmentThumb";
import { CameraDialog } from "@/components/CameraDialog";
import { useEffect, useId, useRef, useState } from "react";
import { Menu } from "@/components/Menu";
import { completionFor } from "@/lib/chatSuggestions";
import { VideoOptions } from "@/components/VideoOptions";
import { ArrowUp, FileText, FileType, Image as ImageIcon, Paperclip, Camera, RefreshCw, X } from "lucide-react";
import { ThinkingSprout } from "@/components/ThinkingSprout";
import { canRender, refreshCaps, resolveNarrator, useCanClone, useStore } from "@/lib/store";
import type { ExplainMode, SendOpts, Video } from "@/lib/types";

const ACCEPT_IMAGES = "image/*,.heic";
const ACCEPT_DOCUMENTS = ".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown";
const MAX = 15 * 1024 * 1024;

function kindIcon(name: string) {
  const n = name.toLowerCase();
  if (n.endsWith(".pdf")) return FileType;
  if (/\.(png|jpe?g|heic|webp|gif)$/.test(n)) return ImageIcon;
  return FileText;
}

function AttachmentAction({ icon: Icon, title, hint, onClick }: { icon: typeof Paperclip; title: string; hint?: string; onClick: () => void }) {
  return (
    <button type="button" role="menuitem" tabIndex={-1} onClick={onClick}
      className="flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-left hover:bg-raised focus-visible:bg-raised">
      <Icon size={18} strokeWidth={1.75} className="shrink-0 text-blue" aria-hidden />
      <span>
        <span className="block t-small font-medium text-fg">{title}</span>
        {hint && <span className="block t-caption text-fg3">{hint}</span>}
      </span>
    </button>
  );
}

const MODES: { v: ExplainMode; label: string; hint: string }[] = [
  { v: "chat", label: "Chat", hint: "Replies in text. Ask for a video any time." },
  { v: "video", label: "Video", hint: "Makes explainer videos. Ask questions any time." },
];

/** Chat / Video switch: what happens when a message doesn't say which it wants. Arrow keys move between the two. */
export function ModeSwitch({ mode, onChange }: { mode: ExplainMode; onChange: (m: ExplainMode) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div ref={ref} role="radiogroup" aria-label="Reply with" className="flex shrink-0 rounded-full bg-raised p-1"
      onKeyDown={(e) => {
        if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
        e.preventDefault();
        const next = mode === "chat" ? "video" : "chat";
        onChange(next);
        ref.current?.querySelector<HTMLElement>(`[data-mode="${next}"]`)?.focus();
      }}>
      {MODES.map(({ v, label, hint }) => (
        <button key={v} type="button" role="radio" data-mode={v} aria-checked={mode === v} tabIndex={mode === v ? 0 : -1} title={hint} onClick={() => onChange(v)}
          className={`h-9 md:h-7 px-1.5 @min-[19rem]:px-2.5 rounded-full t-small font-medium transition-colors ${mode === v ? "bg-surface text-fg" : "text-fg2 hover:text-fg"}`}>{label}</button>
      ))}
    </div>
  );
}

const NO_SUGGESTIONS: string[] = [];

export function Composer({ mode, onModeChange, onSend, busy = false, autoFocus = false, placeholder, seed, suggestions = NO_SUGGESTIONS }: {
  mode: ExplainMode;
  onModeChange: (m: ExplainMode) => void;
  onSend: (text: string, files: File[], opts: SendOpts) => void;
  busy?: boolean;
  autoFocus?: boolean;
  placeholder?: string;
  /** Changing this replaces the text (used by "Try asking" chips). */
  seed?: { text: string; n: number };
  /** Messages that fit the chat. One shows as grey text in the box; Tab completes it and the arrow keys show the others. */
  suggestions?: string[];
}) {
  const settings = useStore((s) => s.settings);
  const caps = useStore((s) => s.caps);
  const cloneReady = useStore((s) => s.voice.status === "ready");
  const canClone = useCanClone();
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [drag, setDrag] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [narrator, setNarrator] = useState<string | null>(null);
  const [length, setLength] = useState<Video["length"] | null>(null);
  const [style, setStyle] = useState<Video["style"] | null>(null);
  const [examples, setExamples] = useState<boolean | null>(null);
  const [suggested, setSuggested] = useState(0);
  // Escape hides the suggestions until the next reply brings new ones, so Tab moves on as usual.
  const [hidden, setHidden] = useState<string[] | null>(null);
  const hintId = useId();
  const [cameraOpen, setCameraOpen] = useState(false);
  const ta = useRef<HTMLTextAreaElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const documentInput = useRef<HTMLInputElement>(null);

  // The narrator defaults to the one chosen on the Narrators page; depth and style to the last request. Any of them can be changed here per video.
  const defNarr = resolveNarrator(settings.narrator, canClone && cloneReady);
  const n = narrator ?? defNarr;
  const len = length ?? settings.length ?? "medium";
  const sty = style ?? settings.style ?? "intuitive";
  const ex = examples ?? settings.examples ?? false;

  useEffect(() => { if (seed) { setText(seed.text); ta.current?.focus(); } }, [seed]);
  useEffect(() => setSuggested(0), [suggestions]);
  useEffect(() => {
    const el = ta.current; if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  }, [text]);

  function add(list: FileList | File[] | null) {
    if (!list) return;
    const arr = Array.from(list);
    const big = arr.filter((f) => f.size > MAX);
    const fits = arr.filter((f) => f.size <= MAX);
    const room = Math.max(0, 5 - files.length);
    const dropped = fits.slice(room);
    const msgs = [
      big.length ? `${big.map((f) => f.name).join(", ")} ${big.length === 1 ? "is" : "are"} over the 15 MB limit. Try splitting ${big.length === 1 ? "it" : "them"}.` : "",
      dropped.length ? `Up to five files per message: left out ${dropped.map((f) => f.name).join(", ")}.` : "",
    ].filter(Boolean);
    setError(msgs.length ? msgs.join(" ") : null);
    setFiles((prev) => [...prev, ...fits.slice(0, room)]);
  }

  const ghost = busy || files.length || hidden === suggestions ? null : completionFor(text, suggestions, suggested);
  const several = !text && suggestions.length > 1;
  const turn = (by: number) => setSuggested((i) => (i + by + suggestions.length) % suggestions.length);
  const accept = () => { if (ghost) { setText(ghost); ta.current?.focus(); } };

  const unavailable = mode === "video" && !canRender(caps, n);
  const [checking, setChecking] = useState(false);
  const previewOnly = unavailable && !!caps && !inStudentApp();
  const canSend = (!unavailable || previewOnly) && !busy && (text.trim().length > 0 || files.length > 0);
  function send() {
    if (!canSend) return;
    onSend(text.trim(), files, { narrator: n, length: len, style: sty, examples: ex || undefined, mode });
    setText(""); setFiles([]); setError(null);
  }

  return (
    <div className="w-full">
      {unavailable && (
        <div className="mb-2 flex flex-wrap items-center gap-x-3 rounded-xl border border-subtle bg-surface px-3 py-1 t-small">
          <p role="status">{!caps ? "Checking video rendering…" : previewOnly ? "Video rendering unavailable. Send creates a preview only." : "Video rendering unavailable. Your draft is here."}</p>
          <button type="button" className="min-h-11 text-blue underline" onClick={() => { onModeChange("chat"); ta.current?.focus(); }}>Switch to Chat</button>
          <button type="button" disabled={checking} className="min-h-11 text-blue underline" onClick={async () => {
            setChecking(true);
            try { await refreshCaps(); } finally { setChecking(false); }
          }}>{checking ? "Checking…" : "Check again"}</button>
        </div>
      )}
      <div
        data-menu-bounds
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false); }}
        onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}
        className={`composer relative rounded-[20px] border bg-surface transition-[border-color,box-shadow] duration-[200ms] ${drag ? "border-blue border-dashed glow-blue" : "border-subtle focus-within:border-blue/50"}`}
      >
        {drag && <div className="absolute inset-0 z-20 grid place-items-center rounded-[20px] bg-canvas/80 text-blue font-medium pointer-events-none">Drop to attach</div>}

        {files.length > 0 && (
          <div className="flex flex-wrap gap-2 px-4 pt-4">
            {files.map((f, i) => {
              const Icon = kindIcon(f.name);
              if (f.type.startsWith("image/") || isImageName(f.name)) return <ImageChip key={i} file={f} onRemove={() => setFiles((p) => p.filter((_, j) => j !== i))} />;
              return (
                <span key={i} className="flex items-center gap-2 h-10 pl-2 pr-1 rounded-[10px] bg-raised border border-subtle max-w-[260px] fade-up">
                  <span className="grid place-items-center size-7 rounded-[6px] bg-blue/15 text-blue shrink-0"><Icon size={15} /></span>
                  <span className="t-small truncate">{f.name}</span>
                  <button type="button" onClick={() => setFiles((p) => p.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`} className="size-7 grid place-items-center rounded-full text-fg3 hover:text-fg hover:bg-subtle shrink-0"><X size={14} /></button>
                </span>
              );
            })}
          </div>
        )}

        <div className="grid">
        <textarea
          ref={ta}
          value={text}
          autoFocus={autoFocus}
          rows={2}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); return; }
            if (!ghost || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
            if (e.key === "Tab" && e.currentTarget.selectionStart === text.length) { e.preventDefault(); accept(); }
            else if (e.key === "Escape") { e.preventDefault(); setHidden(suggestions); }
            else if (several && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); turn(e.key === "ArrowDown" ? 1 : -1); }
          }}
          onPaste={(e) => { const f = Array.from(e.clipboardData.files); if (f.length) { e.preventDefault(); add(f); } }}
          placeholder={ghost ? undefined : placeholder ?? (mode === "chat" ? "Ask anything, or share notes, a photo or a PDF to talk about…" : "Upload a worksheet or type a question, then tell us what you need…")}
          aria-label="Message"
          aria-describedby={ghost ? hintId : undefined}
          className="[grid-area:1/1] block w-full resize-none bg-transparent px-5 pt-4 pb-2 text-[16px] leading-6 placeholder:text-fg3 focus:outline-none focus-visible:outline-none"
        />
        {ghost && (
          // Sits exactly over the text field: what's typed is repeated invisibly so the rest lines up after it.
          <div className="pointer-events-none [grid-area:1/1] min-w-0 whitespace-pre-wrap wrap-anywhere px-5 pt-4 pb-2 text-[16px] leading-6 text-fg3">
            <span id={hintId} className="sr-only">{`Suggestion: ${ghost}. Press Tab to use it${several ? ", the down arrow for another" : ""}, or Escape to hide it.`}</span>
            <span aria-hidden><span className="invisible">{text}</span>{ghost.slice(text.length)}</span>
            {" "}
            <span className="inline-flex items-center gap-1 whitespace-nowrap align-top">
              <button type="button" tabIndex={-1} onClick={accept} aria-label={`Use suggestion: ${ghost}`}
                className="pointer-events-auto relative h-6 rounded-[6px] bg-raised px-1.5 font-mono text-[12px] text-fg2 hover:text-fg pointer-coarse:px-3 pointer-coarse:after:absolute pointer-coarse:after:-inset-y-2.5 pointer-coarse:after:inset-x-0"><span className="pointer-coarse:hidden">Tab</span><span className="hidden pointer-coarse:inline">Use</span></button>
              {several && <button type="button" tabIndex={-1} onClick={() => { turn(1); ta.current?.focus(); }} aria-label="Another suggestion" title="Another suggestion"
                className="pointer-events-auto relative grid size-6 place-items-center rounded-[6px] hover:bg-raised hover:text-fg pointer-coarse:w-11 pointer-coarse:after:absolute pointer-coarse:after:-inset-y-2.5 pointer-coarse:after:inset-x-0"><RefreshCw size={13} aria-hidden /></button>}
            </span>
          </div>
        )}
        </div>

        {/* One row at every width: the settings summary shortens before anything wraps. */}
        <div className="@container relative z-10 px-2 pb-2 pt-1">
          <div className="flex items-center @min-[19rem]:gap-1">
          <input ref={imageInput} type="file" multiple accept={ACCEPT_IMAGES} hidden onChange={(e) => { if (e.currentTarget.files?.length) add(e.currentTarget.files); e.currentTarget.value = ""; }} />
          <input ref={documentInput} type="file" multiple accept={ACCEPT_DOCUMENTS} hidden onChange={(e) => { if (e.currentTarget.files?.length) add(e.currentTarget.files); e.currentTarget.value = ""; }} />
          <Menu label="Attach files" variant="icon" trigger={<Paperclip size={19} strokeWidth={1.75} aria-hidden />}>
            {(close) => (
              <>
                <AttachmentAction icon={ImageIcon} title="Upload images" onClick={() => { close(); imageInput.current?.click(); }} />
                <AttachmentAction icon={FileText} title="Upload documents" hint="PDF, DOCX, TXT, Markdown" onClick={() => { close(); documentInput.current?.click(); }} />
                <div role="separator" className="mx-2 my-1 border-t border-subtle" />
                <AttachmentAction icon={Camera} title="Take a photo" onClick={() => { close(); setCameraOpen(true); }} />
              </>
            )}
          </Menu>
          <ModeSwitch mode={mode} onChange={onModeChange} />
          {mode === "video" && <VideoOptions quiet narrator={n} length={len} style={sty} examples={ex} onChange={(o) => { if (o.narrator) setNarrator(o.narrator); if (o.length) setLength(o.length); if (o.style) setStyle(o.style); if (o.examples !== undefined) setExamples(o.examples); }} />}
          <button type="button" onClick={send} disabled={!canSend} aria-label={busy ? "Working on your last request" : mode === "chat" ? "Send chat message" : previewOnly ? "Send for preview only" : "Send video request"}
            className="ml-auto size-10 shrink-0 grid place-items-center rounded-full bg-blue text-on-accent transition-[filter,transform,opacity] hover:brightness-110 active:scale-95 disabled:bg-raised disabled:text-fg3 disabled:hover:brightness-100 disabled:active:scale-100">
            {busy ? <ThinkingSprout size={22} /> : <ArrowUp size={19} strokeWidth={2.25} aria-hidden />}
          </button>
          </div>
        </div>
      </div>
      {error && <p role="alert" className="mt-2 px-2 t-small text-red">{error}</p>}
      {cameraOpen && (
        <CameraDialog
          onClose={() => setCameraOpen(false)}
          onAttach={(photo) => { add([photo]); setCameraOpen(false); ta.current?.focus(); }}
          onChooseImage={() => { setCameraOpen(false); imageInput.current?.click(); }}
        />
      )}
    </div>
  );
}

function ImageChip({ file, onRemove }: { file: File; onRemove: () => void }) {
  const url = useImageUrl(file);
  return (
    <span className="relative flex flex-col w-[120px] rounded-[10px] bg-raised border border-subtle overflow-hidden fade-up" title={file.name}>
      <span className="h-[80px] bg-subtle">{url && <img src={url} alt="" className="size-full object-cover" />}</span>
      <span className="t-caption truncate px-2 py-1">{file.name}</span>
      <button type="button" onClick={onRemove} aria-label={`Remove ${file.name}`} className="absolute top-1 right-1 size-6 grid place-items-center rounded-full bg-canvas/90 text-fg3 hover:text-fg shadow"><X size={12} /></button>
    </span>
  );
}
