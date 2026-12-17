"use client";
import { inStudentApp } from "@/lib/workspace";
import { isImageName, useImageUrl } from "@/components/AttachmentThumb";
import { CameraDialog } from "@/components/CameraDialog";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUp, Check, ChevronDown, FileText, FileType, Gauge, Clapperboard, Image as ImageIcon, Loader2, MessageCircle, Mic2, Paperclip, Camera, X } from "lucide-react";
import { PRESETS, SCRIPT_LANGUAGES, presetById } from "@/lib/presets";
import { canRender, refreshCaps, resolveNarrator, useCanClone, useStore } from "@/lib/store";
import type { ExplainMode, SendOpts, Video } from "@/lib/types";

const ACCEPT_IMAGES = "image/*,.heic";
const ACCEPT_DOCUMENTS = ".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown";
const MAX = 15 * 1024 * 1024;

export const DEPTHS: { v: Video["length"]; label: string; hint: string }[] = [
  { v: "short", label: "Quick", hint: "Up to ~2 min, just the key idea" },
  { v: "medium", label: "Standard", hint: "Up to ~4 min, built from first principles" },
  { v: "deep", label: "Deep dive", hint: "Up to ~7 min, every step" },
];
const STYLES: { v: Video["style"]; label: string; hint: string }[] = [
  { v: "intuitive", label: "Intuitive", hint: "Pictures first" },
  { v: "rigorous", label: "Rigorous", hint: "Every algebra step" },
  { v: "eli5", label: "ELI5", hint: "Simple words and pictures, for a first-timer" },
];

function kindIcon(name: string) {
  const n = name.toLowerCase();
  if (n.endsWith(".pdf")) return FileType;
  if (/\.(png|jpe?g|heic|webp|gif)$/.test(n)) return ImageIcon;
  return FileText;
}

/** Small popover anchored above/below a pill trigger. Arrow keys move through options; Escape, Tab or an outside click closes it. */
function Menu({ trigger, label, children, align = "left", iconOnly = false }: { trigger: ReactNode; label: string; children: (close: () => void) => ReactNode; align?: "left" | "right"; iconOnly?: boolean }) {
  const [open, setOpen] = useState(false);
  // Opens towards the side of the button with more room, and never taller than that room.
  const [room, setRoom] = useState({ up: true, max: 0 });
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const toggle = () => {
    const box = btn.current!.getBoundingClientRect();
    const above = box.top, below = window.innerHeight - box.bottom;
    setRoom({ up: above > below, max: Math.min(window.innerHeight * 0.6, Math.max(above, below) - 16) });
    setOpen((o) => !o);
  };
  const options = () => [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemradio"]') ?? [])];
  const close = () => { setOpen(false); btn.current?.focus(); };
  useEffect(() => {
    if (!open) return;
    const list = options();
    (list.find((el) => el.getAttribute("aria-checked") === "true") ?? list[0])?.focus();
    const down = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", down);
    return () => document.removeEventListener("mousedown", down);
  }, [open]);
  const onKey = (e: React.KeyboardEvent) => {
    const list = options();
    const i = list.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") { e.preventDefault(); list[(i + 1) % list.length]?.focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); list[(i - 1 + list.length) % list.length]?.focus(); }
    else if (e.key === "Home") { e.preventDefault(); list[0]?.focus(); }
    else if (e.key === "End") { e.preventDefault(); list[list.length - 1]?.focus(); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === "Tab") setOpen(false);
  };
  return (
    <div ref={ref} className="relative min-w-0" onKeyDown={open ? onKey : undefined}>
      <button ref={btn} type="button" aria-haspopup="menu" aria-expanded={open} aria-label={label} title={label} onClick={toggle}
        className={iconOnly
          ? `size-10 grid place-items-center rounded-full transition-colors ${open ? "bg-blue/10 text-blue" : "text-fg2 hover:text-fg hover:bg-raised"}`
          : `h-9 max-w-full pl-3 pr-2.5 rounded-full border t-small font-medium flex items-center gap-1.5 transition-colors ${open ? "border-blue/60 bg-blue/10 text-fg" : "border-subtle bg-canvas/40 text-fg2 hover:text-fg hover:border-fg3"}`}>
        {trigger}
        {!iconOnly && <ChevronDown size={14} className={`shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />}
      </button>
      {open && (
        <div role="menu" aria-label={label} style={{ maxHeight: room.max }} className={`absolute z-50 ${room.up ? "bottom-full mb-2" : "top-full mt-2"} ${align === "right" ? "right-0" : "left-0"} ${iconOnly ? "w-56 rounded-2xl" : "w-72 rounded-[10px]"} max-w-[calc(100vw-2rem)] overflow-y-auto border border-subtle bg-surface elev-2 p-1.5 fade-up`}>
          {children(close)}
        </div>
      )}
    </div>
  );
}

function Item({ selected, onClick, title, hint, role = "menuitemradio", disabled = false }: { selected: boolean; onClick: () => void; title: ReactNode; hint?: ReactNode; role?: "menuitemradio" | "menuitemcheckbox"; disabled?: boolean }) {
  return (
    <button type="button" role={role} aria-checked={selected} aria-disabled={disabled || undefined} onClick={disabled ? undefined : onClick} tabIndex={-1}
      className={`w-full text-left flex items-start gap-2.5 rounded-[8px] px-2.5 py-2 transition-colors ${disabled ? "cursor-default" : ""} ${selected ? "bg-raised" : disabled ? "" : "hover:bg-raised"}`}>
      <span className="size-4 mt-0.5 shrink-0 text-blue">{selected && <Check size={16} />}</span>
      <span className="min-w-0">
        <span className="block t-small font-medium text-fg">{title}</span>
        {hint && <span className="block t-caption text-fg3 font-normal mt-0.5">{hint}</span>}
      </span>
    </button>
  );
}

const Section = ({ children }: { children: ReactNode }) => <p role="presentation" className="px-2.5 pt-2 pb-1 t-caption text-fg2">{children}</p>;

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

/** Narrator + depth/style pickers, shared by the chat composer and the lesson page. */
export function VideoOptions({ narrator: n, length: len, style: sty, examples = false, styleFrom, onChange }: {
  narrator: string; length: Video["length"]; style: Video["style"]; examples?: boolean;
  /** Set when something else decides the style, e.g. "Style from material": the style choice is hidden. */ styleFrom?: string;
  onChange: (o: Partial<{ narrator: string; length: Video["length"]; style: Video["style"]; examples: boolean }>) => void;
}) {
  const cloneReady = useStore((s) => s.voice.status === "ready");
  const canClone = useCanClone();
  const preset = presetById(n);
  const depth = DEPTHS.find((d) => d.v === len) ?? DEPTHS[1];
  const styleName = (STYLES.find((s) => s.v === sty) ?? STYLES[0]).label;
  // ELI5 always weaves in examples, unless the material decides the style.
  const eli5 = sty === "eli5" && !styleFrom;
  const withExamples = examples || eli5;
  return (
    <>
          <Menu label="Narrator" trigger={<><Mic2 size={15} className="text-purple shrink-0" aria-hidden /><span className="max-w-[9rem] truncate">{preset ? `${preset.label} · ${preset.languageLabel === "English (Indian)" ? "English" : preset.languageLabel}` : "My voice"}</span></>}>
            {(close) => (
              <>
                {canClone && <>
                  <Section>Your voice</Section>
                  <Item selected={n === "clone"} onClick={() => { onChange({ narrator: "clone" }); close(); }} title="My voice" hint={cloneReady ? "Your cloned narrator" : "Not set up yet: you'll get a preview only"} />
                </>}
                {SCRIPT_LANGUAGES.map((lang) => {
                  const group = PRESETS.filter((p) => p.language === lang);
                  return (
                    <div key={lang}>
                      <Section>{group[0].languageLabel}</Section>
                      {group.map((p) => <Item key={p.id} selected={n === p.id} onClick={() => { onChange({ narrator: p.id }); close(); }} title={<>{p.label} <span className="text-fg3 font-normal">· {p.gender}</span></>} hint={p.blurb} />)}
                    </div>
                  );
                })}
              </>
            )}
          </Menu>

          <Menu label="Depth and style" trigger={<><Gauge size={15} className="text-teal shrink-0" aria-hidden /><span>{depth.label}</span><span className="hidden sm:inline text-fg3 font-normal">· {styleFrom ?? styleName}{withExamples && sty !== "eli5" ? " · Examples" : ""}</span></>}>
            {(close) => (
              <>
                <Section>Depth</Section>
                {DEPTHS.map((d) => <Item key={d.v} selected={len === d.v} onClick={() => { onChange({ length: d.v }); close(); }} title={d.label} hint={d.hint} />)}
                <Section>Style</Section>
                {styleFrom && <p role="presentation" className="px-2.5 pb-2 t-caption font-normal text-fg3">{styleFrom}. Switch the script source to AI generated to choose one here.</p>}
                {!styleFrom && STYLES.map((s) => <Item key={s.v} selected={sty === s.v} onClick={() => { onChange({ style: s.v }); close(); }} title={s.label} hint={s.hint} />)}
                <Section>Examples</Section>
                {/* A toggle, so the menu stays open to show its new state. */}
                <Item role="menuitemcheckbox" selected={withExamples} disabled={eli5} onClick={() => onChange({ examples: !examples })}
                  title="With examples" hint={eli5 ? "ELI5 always includes examples" : "Explain, show an example, move on. A little longer"} />
              </>
            )}
          </Menu>

    </>
  );
}

const MODES: { v: ExplainMode; label: string; hint: string; icon: typeof FileText }[] = [
  { v: "chat", label: "Chat", hint: "Replies in text. Ask for a video any time.", icon: MessageCircle },
  { v: "video", label: "Video", hint: "Makes explainer videos. Ask questions any time.", icon: Clapperboard },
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
      {MODES.map(({ v, label, hint, icon: Icon }) => (
        <button key={v} type="button" role="radio" data-mode={v} aria-checked={mode === v} tabIndex={mode === v ? 0 : -1} title={hint} onClick={() => onChange(v)}
          className={`h-9 md:h-7 px-3 rounded-full t-small font-medium inline-flex items-center gap-1.5 transition-colors ${mode === v ? "bg-surface text-fg" : "text-fg2 hover:text-fg"}`}>
          <Icon size={15} strokeWidth={1.75} className={mode === v ? "text-blue" : ""} aria-hidden />{label}
        </button>
      ))}
    </div>
  );
}

export function Composer({ mode, onModeChange, onSend, busy = false, autoFocus = false, placeholder, seed }: {
  mode: ExplainMode;
  onModeChange: (m: ExplainMode) => void;
  onSend: (text: string, files: File[], opts: SendOpts) => void;
  busy?: boolean;
  autoFocus?: boolean;
  placeholder?: string;
  /** Changing this replaces the text (used by "Try asking" chips). */
  seed?: { text: string; n: number };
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
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false); }}
        onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}
        className={`composer relative rounded-[20px] border bg-surface transition-[border-color,box-shadow] duration-[200ms] ${drag ? "border-blue border-dashed glow-blue" : "border-subtle focus-within:border-blue/50"}`}
      >
        {drag && <div className="absolute inset-0 z-10 grid place-items-center rounded-[20px] bg-canvas/80 text-blue font-medium pointer-events-none">Drop to attach</div>}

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

        <textarea
          ref={ta}
          value={text}
          autoFocus={autoFocus}
          rows={2}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }}
          onPaste={(e) => { const f = Array.from(e.clipboardData.files); if (f.length) { e.preventDefault(); add(f); } }}
          placeholder={placeholder ?? (mode === "chat" ? "Ask anything, or share notes, a photo or a PDF to talk about…" : "Upload a worksheet or type a question, then tell us what you need…")}
          aria-label="Message"
          className="block w-full resize-none bg-transparent px-5 pt-4 pb-2 text-[16px] leading-6 placeholder:text-fg3 focus:outline-none focus-visible:outline-none"
        />

        {/* Wraps on narrow phones so Attach and Send never fall off-screen. */}
        <div className="flex flex-wrap items-center gap-2 px-3 pb-3 pt-1">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <ModeSwitch mode={mode} onChange={onModeChange} />
            {mode === "video" && <VideoOptions narrator={n} length={len} style={sty} examples={ex} onChange={(o) => { if (o.narrator) setNarrator(o.narrator); if (o.length) setLength(o.length); if (o.style) setStyle(o.style); if (o.examples !== undefined) setExamples(o.examples); }} />}
          </div>
          <div className="ml-auto flex items-center gap-1 shrink-0">
          <input ref={imageInput} type="file" multiple accept={ACCEPT_IMAGES} hidden onChange={(e) => { if (e.currentTarget.files?.length) add(e.currentTarget.files); e.currentTarget.value = ""; }} />
          <input ref={documentInput} type="file" multiple accept={ACCEPT_DOCUMENTS} hidden onChange={(e) => { if (e.currentTarget.files?.length) add(e.currentTarget.files); e.currentTarget.value = ""; }} />
          <Menu label="Attach files" align="right" iconOnly trigger={<Paperclip size={19} strokeWidth={1.75} aria-hidden />}>
            {(close) => (
              <>
                <AttachmentAction icon={ImageIcon} title="Upload images" onClick={() => { close(); imageInput.current?.click(); }} />
                <AttachmentAction icon={FileText} title="Upload documents" hint="PDF, DOCX, TXT, Markdown" onClick={() => { close(); documentInput.current?.click(); }} />
                <div role="separator" className="mx-2 my-1 border-t border-subtle" />
                <AttachmentAction icon={Camera} title="Take a photo" onClick={() => { close(); setCameraOpen(true); }} />
              </>
            )}
          </Menu>
          <button type="button" onClick={send} disabled={!canSend} aria-label={busy ? "Working on your last request" : mode === "chat" ? "Send chat message" : previewOnly ? "Send for preview only" : "Send video request"}
            className="size-10 grid place-items-center rounded-full bg-blue text-on-accent transition-[filter,transform,opacity] hover:brightness-110 active:scale-95 disabled:bg-raised disabled:text-fg3 disabled:hover:brightness-100 disabled:active:scale-100">
            {busy ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <ArrowUp size={19} strokeWidth={2.25} aria-hidden />}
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
